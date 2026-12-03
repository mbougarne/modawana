import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { basename, dirname, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';

const execute = promisify(execFile);

async function startUpgradeRuntime(work) {
  const key = resolve(work, 'key.pem');
  const cert = resolve(work, 'cert.pem');
  const authKey = resolve(work, 'auth-key');
  await writeFile(authKey, randomBytes(32), { mode: 0o600 });
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-keyout',
      key,
      '-out',
      cert,
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  );

  const portProbe = http.createServer();
  await new Promise((done) => portProbe.listen(0, '127.0.0.1', done));
  const port = portProbe.address().port;
  await new Promise((done) => portProbe.close(done));
  const proxy = https.createServer(
    { key: await readFile(key), cert: await readFile(cert) },
    (req, res) => {
      const outgoing = http.request(
        {
          host: '127.0.0.1',
          port,
          path: req.url,
          method: req.method,
          headers: req.headers,
        },
        (incoming) => {
          res.writeHead(incoming.statusCode, incoming.headers);
          incoming.pipe(res);
        },
      );
      outgoing.on('error', () => {
        res.statusCode = 502;
        res.end();
      });
      req.pipe(outgoing);
    },
  );
  await new Promise((done) => proxy.listen(0, '127.0.0.1', done));
  const origin = 'https://localhost:' + proxy.address().port;
  const name = 'modawana-upgrade-' + process.pid;
  const localEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('BLOG_')),
  );
  let running;

  function command(release, data, args) {
    const env = {
      BLOG_ENV: 'production',
      BLOG_BASE_URL: origin,
      BLOG_RP_ID: 'localhost',
      BLOG_WEBAUTHN_ORIGINS: origin,
      BLOG_DATA_ROOT: data,
      BLOG_FRONTEND_DIST: resolve(release.source, 'frontend'),
      BLOG_LISTEN_ADDR: '127.0.0.1:' + port,
      BLOG_AUTH_KEY_FILE: authKey,
      BLOG_TRUSTED_PROXIES: '',
    };
    if (!release.image) {
      return [resolve(release.source, 'blog'), args, { env: { ...localEnv, ...env } }];
    }
    const containerEnv = {
      ...env,
      BLOG_DATA_ROOT: '/sites/' + basename(data),
      BLOG_FRONTEND_DIST: '/app/frontend',
      BLOG_LISTEN_ADDR: '0.0.0.0:8080',
      BLOG_AUTH_KEY_FILE: '/run/auth-key',
      TMPDIR: '/tmp',
    };
    const dockerArgs = [
      'run',
      '--rm',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--tmpfs',
      '/tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777',
      '--user',
      process.getuid() + ':' + process.getgid(),
      '--mount',
      'type=bind,source=' + dirname(data) + ',target=/sites',
      '--mount',
      'type=bind,source=' + authKey + ',target=/run/auth-key,readonly',
      '--mount',
      'type=bind,source=' + work + '/backups,target=/backups',
    ];
    if (!args.length) {
      dockerArgs.push('--name', name, '-p', '127.0.0.1:' + port + ':8080');
    }
    for (const [key, value] of Object.entries(containerEnv)) {
      dockerArgs.push('-e', key + '=' + value);
    }
    return ['docker', [...dockerArgs, release.image, ...args], { env: localEnv }];
  }

  async function start(release, data, readyStatus = 200) {
    assert.equal(running, undefined);
    const [bin, args, options] = command(release, data, []);
    const child = spawn(bin, args, { ...options, stdio: ['ignore', 'ignore', 'inherit'] });
    const exited = new Promise((done) => {
      child.once('error', () => done(1));
      child.once('exit', (code) => done(code));
    });
    running = { child, exited, container: !!release.image };
    // Check both probes. A proxy failure and a healthy server in maintenance
    // have different meanings during rollback.
    for (let attempt = 0; attempt < 150 && child.exitCode === null; attempt++) {
      try {
        const base = 'http://127.0.0.1:' + port;
        const health = await fetch(base + '/healthz', { signal: AbortSignal.timeout(800) });
        const ready = await fetch(base + '/readyz', { signal: AbortSignal.timeout(800) });
        if (health.status === 200 && ready.status === readyStatus) {
          return;
        }
      } catch {
        // The release may still be opening the data root.
      }
      await setTimeout(100);
    }
    throw new Error('Release did not start with readiness ' + readyStatus);
  }

  async function stop({ check = true } = {}) {
    if (!running) {
      return;
    }
    const { child, exited, container } = running;
    running = undefined;
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      if (container) {
        try {
          await execute('docker', ['stop', '--time', '10', name], { timeout: 15000 });
        } catch (err) {
          child.kill('SIGTERM');
          if (check) {
            throw err;
          }
        }
      } else {
        child.kill('SIGTERM');
      }
    }
    const code = await exited;
    if (check) {
      assert.equal(code, 0, 'release stopped cleanly before switching writers');
    }
  }

  async function operation(release, data, args, expected = 0) {
    const [bin, runtimeArgs, options] = command(release, data, args);
    const result = await execute(bin, runtimeArgs, { ...options, timeout: 45000 }).then(
      ({ stdout }) => ({ code: 0, stdout }),
      ({ code }) => ({ code, stdout: '' }),
    );
    // Bootstrap and recovery output can contain a grant. Only report status.
    assert.equal(result.code, expected, args[0] + ' exit status in isolated rehearsal');
    return result.stdout.trim();
  }

  async function close() {
    try {
      await stop({ check: false });
    } finally {
      proxy.closeAllConnections();
      await new Promise((done) => proxy.close(done));
    }
  }

  return { origin, start, stop, operation, close };
}

export { startUpgradeRuntime };

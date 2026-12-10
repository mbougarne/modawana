import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

export async function buildBuilderSampler(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await copyFile(
    resolve(root, 'examples/plugins/builder-sampler/manifest.json'),
    resolve(directory, 'manifest.json'),
  );
  // A valid empty Wasm module. Modawana owns all editing and rendering.
  await writeFile(resolve(directory, 'plugin.wasm'), Buffer.from('0061736d01000000', 'hex'), {
    mode: 0o600,
  });
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const directory = resolve(root, process.argv[2] || 'build/plugins/builder-sampler');
  await buildBuilderSampler(directory);
  console.log('Built ' + directory);
}

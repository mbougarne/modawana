import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

export async function buildBookingPlugin(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await copyFile(
    resolve(root, 'examples/plugins/booking-requests/manifest.json'),
    resolve(directory, 'manifest.json'),
  );
  // An empty WebAssembly v1 module. Go renders the workspace and performs its actions.
  await writeFile(resolve(directory, 'plugin.wasm'), Buffer.from('0061736d01000000', 'hex'), {
    mode: 0o600,
  });
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const directory = resolve(root, process.argv[2] || 'build/plugins/booking-requests');
  await buildBookingPlugin(directory);
  console.log('Built ' + directory);
}

import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const directory = '.catalyst-local';
const path = directory + '/demo.env';
await mkdir(directory, { recursive: true, mode: 0o700 });
try {
  await writeFile(path, 'CATALYST_LOCAL_DEMO=1\nCATALYST_DEMO_SECRET=' + randomBytes(32).toString('hex') + '\n', {
    flag: 'wx', mode: 0o600,
  });
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
console.log('Local demo configuration is ready in ' + path);

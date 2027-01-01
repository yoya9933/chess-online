import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const packageJson = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const version = packageJson.version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Invalid package version: ${version}`);

async function replaceOnce(path, pattern, replacement) {
  const url = new URL(path, root);
  const source = await readFile(url, 'utf8');
  if (!pattern.test(source)) throw new Error(`Version marker not found in ${path}`);
  await writeFile(url, source.replace(pattern, replacement));
}

await writeFile(new URL('VERSION', root), `${version}\n`);
await replaceOnce('public/sw.js', /chuhe-shell-v\d+\.\d+\.\d+/, `chuhe-shell-v${version}`);
await replaceOnce('README.md', /version-v\d+\.\d+\.\d+/, `version-v${version}`);
console.log(`Synchronized version metadata: v${version}`);

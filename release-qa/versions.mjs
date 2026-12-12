import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const fingerprint = files => sha256(JSON.stringify(Object.entries(files).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));

export async function buildVersions(root, revision) {
  root = resolve(root);
  const read = path => readFile(join(root, path));
  const packageInfo = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  const entries = [];
  const relativeSource = new Set(['index.html', 'package.json', 'package-lock.json', 'vite.config.js']);
  const dependencyPaths = new Set();
  async function visit(path) {
    if (relativeSource.has(path)) return;
    relativeSource.add(path);
    if (!path.endsWith('.js')) return;
    const src = String(await read(path));
    for (const match of src.matchAll(/^import\s+(?:.*?\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
      if (match[1].startsWith('./')) await visit(`src/${match[1].slice(2)}`);
      else dependencyPaths.add(match[1]);
    }
  }
  await visit('src/main.js');
  for (const folder of ['source', 'docs', 'dist']) {
    const entry = folder === 'source' ? 'index.html' : `${folder}/index.html`;
    const html = String(await read(entry));
    const assets = [...html.matchAll(/(?:src|href)="\.\/((?:assets|src)\/[^"?#]+)"/g)].map(match => match[1]);
    if (!assets.length) throw Error(`入口未找到相依檔 ${entry}`);
    const paths = folder === 'source' ? [...relativeSource] : [entry, ...assets.map(path => `${folder}/${path}`)];
    if (folder === 'docs') paths.push('docs/.nojekyll');
    const files = {};
    for (const path of paths.sort()) files[path] = sha256(await read(path));
    entries.push({ id: folder, entry, fingerprint: fingerprint(files), files });
  }
  return {
    schema: 1, project: 'G204', root, revision, packageVersion: packageInfo.version,
    dependencyImports: [...dependencyPaths].sort(),
    lockedPackages: Object.fromEntries(['three', 'cannon-es', 'vite'].map(name => [name, lock.packages[`node_modules/${name}`].version])),
    entries,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , root, revision] = process.argv;
  if (!root || !revision) throw Error('用法：node versions.mjs <網頁根目錄> <唯讀查得的 Git HEAD>');
  console.log(JSON.stringify(await buildVersions(root, revision), null, 2));
}

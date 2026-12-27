// Carimba o sw.js com a lista de arquivos do app e uma versão tirada do conteúdo deles.
// Qualquer mudança em app/ muda o sw.js, e é isso que faz os aparelhos perceberem a versão nova.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2] || fileURLToPath(new URL('../app', import.meta.url));
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile() && !f.name.startsWith('_') && !f.name.startsWith('.'))
  .map((f) => join(f.parentPath, f.name).slice(root.replace(/[\\/]$/, '').length + 1).split(sep).join('/'))
  .filter((f) => f !== 'sw.js' && !f.startsWith('sf/')).sort(); // a soundfont tem cópia própria (js/soundfont.js)

const path = join(root, 'sw.js');
const old = await readFile(path, 'utf8');
const list = `const FILES = ${JSON.stringify(files.map((f) => (f === 'index.html' ? './' : f)))};`;
const body = old.replace(/^const FILES = .*$/m, () => list);
const hash = createHash('sha256').update(body.replace(/^const VERSION = .*$/m, ''));
for (const f of files) hash.update(`\0${f}\0`).update(await readFile(join(root, f)));
const version = hash.digest('hex').slice(0, 10);
const text = body.replace(/^const VERSION = .*$/m, `const VERSION = '${version}';`);
if (!text.includes(list) || !text.includes(version)) throw new Error('sw.js sem as linhas VERSION e FILES');
if (text !== old) await writeFile(path, text);
console.log(`Versão ${version}, ${files.length} arquivos`);

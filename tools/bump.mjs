// バージョンを上げる: node tools/bump.mjs 2026.11.30a
// data.js の VERSION と、index.html の import map（キャッシュ対策の ?v=）をそろえて書き換える
import fs from 'fs';
const v = process.argv[2];
if (!v) { console.error('usage: node tools/bump.mjs <version>'); process.exit(1); }
const root = new URL('..', import.meta.url);
const dataP = new URL('src/data.js', root);
let d = fs.readFileSync(dataP, 'utf8');
d = d.replace(/export const VERSION = '[^']*';/, `export const VERSION = '${v}';`);
fs.writeFileSync(dataP, d);
const mods = fs.readdirSync(new URL('src/', root)).filter(f => f.endsWith('.js'));
const map = { imports: Object.fromEntries(mods.map(f => [`./src/${f}`, `./src/${f}?v=${v}`])) };
const htmlP = new URL('index.html', root);
let h = fs.readFileSync(htmlP, 'utf8');
const block = `<script type="importmap">${JSON.stringify(map)}</script>`;
h = h.replace(/<script type="importmap">[\s\S]*?<\/script>\n?/, '');
h = h.replace('<script type="module"', `${block}\n<script type="module"`);
h = h.replace(/<script type="module" src="(\.\/)?src\/app\.js[^"]*"><\/script>/, `<script type="module" src="./src/app.js?v=${v}"></script>`);
h = h.replace(/href="style\.css[^"]*"/, `href="style.css?v=${v}"`);
h = h.replace(/src="config\.js[^"]*"/, `src="config.js?v=${v}"`);
fs.writeFileSync(htmlP, h);
console.log('version', v, 'modules', mods.length);

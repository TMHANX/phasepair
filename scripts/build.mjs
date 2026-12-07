import {readFile,mkdir,writeFile,cp} from 'node:fs/promises';
const clean=s=>s.replace(/^\uFEFF/,'');
const read=async p=>clean(await readFile(p,'utf8'));
const js="const page="+JSON.stringify(await read('worker/page.html'))+";\n"+await read('worker/polyfill.js')+"\n"+await read('worker/room.mjs')+"\n"+await read('worker/worker.js')+"\n";
await mkdir('dist/server',{recursive:true});
await cp('drizzle','dist/drizzle',{recursive:true});
await writeFile('dist/server/index.js',js);

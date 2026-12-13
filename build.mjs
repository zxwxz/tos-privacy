import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(path.dirname(fileURLToPath(import.meta.url)))
const read=file=>fs.readFileSync('site/'+file,'utf8')
const write=(p,s)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,s)}
const meta='.openai/hosting.json'
const existing=fs.existsSync(meta)?JSON.parse(fs.readFileSync(meta,'utf8')):{}
const pid=process.argv[2]||existing.project_id
if(!pid||pid.includes('<')||pid.includes('>')||(existing.project_id&&existing.project_id!==pid))throw Error('Use the new private project ID, or retain its existing ID.')
const manifest=JSON.stringify({project_id:pid,r2:'BUCKET'},null,2)+'\n'
write(meta,manifest)
const client=read('core.mjs').replaceAll('export function ','function ')+'\n'+read('client.js')
const code='const HTML='+JSON.stringify(read('index.html'))+';\nconst CLIENT='+JSON.stringify(client)+';\nconst CAT='+read('catalog.json')+';\n'+read('prices.mjs')+'\n'+read('handler.mjs')
write('dist/server/index.js',code)
console.log('Built',Buffer.byteLength(code),'bytes with private R2 storage.')

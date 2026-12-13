import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../dist/server/index.js'
const objects=new Map()
const BUCKET={
 async list({prefix}) {return {objects:[...objects.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}},
 async put(k,v){objects.set(k,v)},
 async get(k){return objects.has(k)?{body:objects.get(k),json:async()=>JSON.parse(objects.get(k))}:null}
}
const call=(path,options)=>worker.fetch(new Request('https://test.invalid'+path,options),{BUCKET})
const post={method:'POST',headers:{'X-Radar':'1'}}
test('新站無預置登入與歷史行情',async()=>{
 assert.equal((await call('/')).status,200)
 const info=await (await call('/state?market=TWSE')).json()
 assert.equal(info.last,null)
 assert.ok(info.remaining>0)
 assert.equal((await call('/seed/0')).status,404)
 assert.equal(objects.size,0)
})
test('拒絕跨站寫入與任意查詢',async()=>{
 assert.equal((await call('/seed/1',{method:'POST',headers:{origin:'https://outside.invalid','X-Radar':'1'}})).status,403)
 assert.equal((await call('/update?market=test&date=2026-12-11',post)).status,404)
 assert.equal((await call('/update?market=TWSE&date=2026-12-99',post)).status,400)
})
test('本機模擬行情寫入及重跑去重，不發出外部請求',async()=>{
 const real=global.fetch
 try{
  const market='TWSE',cat=await (await call('/catalog')).json(),meta=cat.markets[market]
  // Use a fixed, simulated clock after the first market day following the base.
  const ActualDate=global.Date
  try{
   global.Date=class extends ActualDate{constructor(...args){super(...(args.length?args:['2026-12-14T10:00:00Z']))}}
   global.fetch=async url=>{
    if(url.includes('openapi.twse'))return Response.json(Object.entries({"2330":"範例"}).map(([公司代號,公司名稱])=>({公司代號,公司名稱})))
    return Response.json({stat:'OK',date:'20261214',tables:[{fields:['證券代號','開盤價','最高價','最低價','收盤價','成交股數'],data:['2330'].map(t=>[t,'10','12','9','11','1000'])}]})
   }
   const path='/update?market=TWSE&date=2026-12-14'
   assert.equal((await (await call(path,post)).json()).stored,true)
   assert.equal((await (await call(path,post)).json()).existing,true)
   assert.deepEqual((await (await call('/state?market=TWSE')).json()).days,['2026-12-14'])
  }finally{global.Date=ActualDate}
 }finally{global.fetch=real}
})
test('手機手動更新從空站收盤開始，重跑只補近七日的未存平日',async()=>{
 const {runInNewContext}=await import('node:vm')
 const dates=[],saved=[],label={},doc={getElementById:()=>label,body:{classList:{remove(){}}}}
 let stop='2026-12-11'
 const route=async path=>{
  if(path==='/catalog')return call(path)
  if(path.startsWith('/state?'))return Response.json({days:saved,last:saved.at(-1),stop})
  assert.ok(path.startsWith('/update?market=TWSE&date='))
  const day=path.split('=').at(-1)
  dates.push(day)
  saved.push(day)
  saved.sort()
  return Response.json({stored:true,count:2})
 }
 const client=runInNewContext((await (await call('/radar.js')).text())+'\nradar',{fetch:route,document:doc})
 assert.equal(await client.init(),true)
 await client.update('TWSE')
 assert.deepEqual(dates,['2026-12-11'])
 saved.push('2026-12-15')
 stop='2026-12-16'
 await client.update('TWSE')
 await client.update('TWSE')
 assert.deepEqual(dates,['2026-12-11','2026-12-14','2026-12-16'])
})

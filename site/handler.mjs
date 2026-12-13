// Private Sites Worker. No sessions, credentials, external proxy or user-supplied queries.
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
const json=(body,status=200)=>Response.json(body,{headers,status})
const asset=(body,type)=>new Response(body,{headers:{...headers,'content-type':type}})
async function listkeys(db,prefix){
 let keys=[],cursor
 do{
  const page=await db.list({prefix,...(cursor?{cursor}:{})})
  keys.push(...page.objects.map(x=>x.key))
  cursor=page.truncated?page.cursor:null
 }while(cursor)
 return keys.sort()
}
const read=async(db,key)=>(await db.get(key))?.json()
async function loadState(db,m){
 const bySource=true
 const base=CAT.markets[m],prefix='quotes/'+m+'/'
 const days=(await listkeys(db,prefix)).map(k=>k.slice(prefix.length)).filter(d=>bySource||d>base.last)
 const names=await read(db,'listed/'+m)
 const saved=new Set(days)
 const remaining=bySource?base.days.filter(d=>!saved.has(d)):[]
 return {bySource, remaining:remaining.length, next:remaining.at(-1), last:days.at(-1)||(bySource?null:base.last),days,names:names?.items,listingDate:names?.at}
}
const iso=d=>d.toISOString().slice(0,10)
function lastSession(m){
 const now=new Date()
 const taiwan=m==='TWSE'||m==='TPEX'
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:taiwan?'Asia/Taipei':'America/New_York',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]))
 const d=new Date([parts.year,parts.month,parts.day].join('-')+'T00:00:00Z')
 if(+parts.hour<(taiwan?14:17))d.setUTCDate(d.getUTCDate()-1)
 while([0,6].includes(d.getUTCDay()))d.setUTCDate(d.getUTCDate()-1)
 return iso(d)
}
async function refresh(db,m,day,probe){
 const state=await loadState(db,m),base=CAT.markets[m],stop=lastSession(m)
 if(!day||!/^\d{4}-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||iso(new Date(day))!==day||day>stop||(day<base.last&&!(state.bySource&&base.days.includes(day))))return json({error:'請指定有效且已收盤的交易日',stop},400)
 if(!probe&&!state.bySource&&day===base.last)return json({day,market:m,existing:true})
 const key='quotes/'+m+'/'+day
 if(!probe&&state.days.includes(day))return json({day,market:m,existing:true})
 const stamp=new Date().toISOString()
 let names=state.names||base.names,warning=''
 if(!probe&&state.listingDate?.slice(0,10)!==stamp.slice(0,10)){
  try{
   const next=await listed(m)
   if(Object.keys(names).length>0&&Object.keys(next).length<Object.keys(names).length*.9)throw Error('名單筆數異常')
   await db.put('listed/'+m,JSON.stringify({items:next,at:stamp}));names=next
  }catch(e){warning='掛牌名單暫沿用上次版本。'+e.message}
 }
 const us=['NYSE','NASDAQ'].includes(m),cacheKey='us-day/'+day
 const savedUS=us&&!probe?await read(db,cacheKey):null
 if(!Object.keys(names).length){if(probe)names=await listed(m);else throw Error(warning||'請先取得掛牌名單')}
 const data=savedUS||await prices(m,day)
 if(us&&!probe&&!savedUS&&Object.keys(data).length)await db.put(cacheKey,JSON.stringify(data))
 const items=Object.fromEntries(Object.entries(data).filter(([ticker])=>Object.hasOwn(names,ticker)))
 const count=Object.keys(items).length
 if(!count)return json({market:m,day,count,warning,stored:false})
 if(count<Object.keys(names).length*.65)throw Error('回傳行情異常稀少，已保留原資料，請核對來源')
 if(probe)return json({market:m,day,count,probe:true,stored:false})
 await db.put(key,JSON.stringify({day,count,items,at:stamp}))
 const saved=await read(db,key)
 if(saved?.day!==day||Object.keys(saved.items).length!==count)throw Error('重新讀取未通過')
 return json({market:m,day,count,warning,stored:true})
}
export default {
 async fetch(req,env){
  try{
   const u=new URL(req.url),p=u.pathname,db=env.BUCKET,post=req.method==='POST'
   if(!db)return json({error:'需要綁定私人 R2 儲存區 BUCKET'},503)
   if(!post&&req.method!=='GET')return json({error:'僅支援 GET 和 POST'},405)
   if(post && ((req.headers.get('Origin')&&req.headers.get('Origin')!==u.origin)||req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.get('X-Radar')!=='1'))return json({error:'請從私人站內操作'},403)
   if(!post){
    if(p==='/favicon.ico')return new Response(null,{status:204})
    if(p==='/')return asset(HTML,'text/html; charset=utf-8')
    if(p==='/radar.js')return asset(CLIENT,'text/javascript; charset=utf-8')
    if(p==='/catalog')return json(CAT)
   }
   const m=u.searchParams.get('market')
   if(!Object.hasOwn(CAT.markets,m))return json({error:'查無此市場'},404)
   if(!post&&p==='/state')return json({...await loadState(db,m),stop:lastSession(m)})
   if(post&&p==='/update')return await refresh(db,m,u.searchParams.get('date'),u.searchParams.has('probe'))
   if(post&&p==='/pull'){
    const state=await loadState(db,m)
    if(!state.bySource)return json({error:'本站使用完整歷史檔'},409)
    if(!state.next)return json({market:m,finished:true})
    return await refresh(db,m,state.next,false)
   }
   if(!post&&p==='/monthly'){
    const month=u.searchParams.get('month')
    if(!/^\d{4}-\d{2}$/.test(month))return json({error:'月份錯誤'},400)
    const state=await loadState(db,m),days=state.days.filter(d=>d.startsWith(month+'-'))
    const cacheKey='monthly/'+m+'/'+month+'/'+days.map(d=>d.slice(-2)).join('-')
    const cached=await db.get(cacheKey)
    if(cached)return asset(cached.body,'application/json')
    const items={}
    let count=0,at=''
    for(const day of days){
     const r=await read(db,'quotes/'+m+'/'+day);count+=r.count;at=at>r.at?at:r.at
     for(const [key,v] of Object.entries(r.items)){
      if(!items[key])items[key]=v.slice()
      else{
       const a=items[key]
       a[1]=Math.max(a[1],v[1]);a[2]=Math.min(a[2],v[2]);a[3]=v[3];a[4]+=v[4]
      }
     }
    }
    const obj=JSON.stringify({items,count,at,latest:days.at(-1)})
    if(count)await db.put(cacheKey,obj)
    return asset(obj,'application/json')
   }
   if(!post&&p==='/daily'){
    const day=u.searchParams.get('date')
    if(!/^\d{4}-\d\d-\d\d$/.test(day))return json({error:'日期格式有誤'},400)
    const item=await db.get('quotes/'+m+'/'+day)
    return item?asset(item.body,'application/json'):json({error:'行情未取得'},404)
   }
   return json({error:'找不到此操作'},404)
  }catch(e){return json({error:'未完成。'+String(e.message||'連線異常').slice(0,180)},502)}
 }
}

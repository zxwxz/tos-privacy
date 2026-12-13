const radar=(()=>{
 let catalog,seedReady=false
 const request=async(path,opt={})=>{
  const reply=await fetch(path,opt)
  if(!reply.ok)throw Error((await reply.json().catch(()=>({}))).error||'連線失敗 '+reply.status)
  return reply
 }
 async function json(path,opt){return (await request(path,opt)).json()}
 const upload=(path,body)=>json(path,{method:'POST',headers:{'X-Radar':'1'},body})
 const $id=id=>document.getElementById(id)
 async function init(){
  try{
   catalog=await json('/catalog')
   seedReady=true
   $id('backfill').hidden=false;$id('mode-note').hidden=false
   $id('gate').hidden=true
   document.body.classList.remove('loading')
   return true
  }catch(e){$id('seed-status').textContent=e.message+' 請重新整理。';return false}
 }
 async function scan(m,tf,opt,detail,signal){
  const meta=catalog.markets[m],state=await json('/state?market='+m,{signal})
  const names=state.names||meta.names,cut=opt.as_of||'9999-12-31',target=detail?opt.symbol:null
  const c=opt.template,need=20+c.base_months+c.breakout_window_months
  const extras=new Map(),known=state.bySource?state.days:meta.days.concat(state.days)
  let total=meta.total,stamp=catalog.created,most=0
  if(state.bySource){total=0;stamp=null}
  const monthly=tf==='M'
  const available=state.days.filter(d=>d.slice(0,monthly?7:10)<=cut)
  const dates=monthly?[...new Set(available.map(d=>d.slice(0,7)))]:detail?available:available.slice(-need)
  for(const date of dates){
   signal?.throwIfAborted()
   const page=await json((monthly?'/monthly?market='+m+'&month=':'/daily?market='+m+'&date=')+date,{signal})
   for(const [k,value] of Object.entries(page.items)){
    if(target && k!==target)continue
    if(!extras.has(k))extras.set(k,[])
    extras.get(k).push([date,...value])
   }
   stamp=page.at;total+=page.count
  }
  const results=[],seen=new Set()
  let covered=0,latest=null
  function add(sym,days=[],months=[]){
   if(!Object.hasOwn(names,sym)||seen.has(sym)||(target&&sym!==target))return
   seen.add(sym)
   const ds=extras.get(sym)||[]
   if(days.length||ds.length)covered++
   if((ds.at(-1)||days.at(-1))?.[0]===state.last?.slice(0,monthly?7:10))most++
   let rows=tf==='D'?days.concat(ds):mergeMonths(months,ds,state.last?.slice(0,7)||'')
   rows=rows.filter(r=>r[0]<=cut&&(c.include_incomplete||!r[6]))
   const capped=!detail&&tf==='D'&&rows.length>need
   if(capped)rows=rows.slice(-need)
   const a=evaluate(rows,c,detail)
   if(a.as_of&&(!latest||a.as_of>latest))latest=a.as_of
   if(detail){
    if(!rows.length)throw Error('指定日期沒有可用行情。')
    const present=new Set(rows.map(r=>r[0]))
    const dates=tf==='D'?known:[...new Set(known.map(d=>d.slice(0,7)))]
    const missing=dates.filter(d=>d>=rows[0][0]&&d<=a.as_of&&!present.has(d))
    a.reasons.unshift({key:'history',title:'資料連續性',passed:!missing.length,value:missing.length,detail:missing.length?'缺少 '+missing.slice(0,5).join('、')+'。均線使用實有資料。':'區間內未見已知交易日或月份缺口。'})
   }
   results.push({...a,name:names[sym],symbol:sym,market:m,timeframe:tf,history_capped:capped,source:m==='TWSE'||m==='TPEX'?m:'DoltHub · stocks'})
  }
  for(const sym of Object.keys(names))add(sym)
  if(detail){
   if(!results.length)throw Error('代碼不在目前名單。')
   return results[0]
  }
  const listed=Object.keys(names).length
  const info=!state.days.length?'尚未載入行情。點「從最近收盤往前補歷史」開始，可暫停後繼續。':state.bySource?'已取得 '+state.days.length+' 個交易日，歷史待補 '+state.remaining+' 天。'+(state.remaining?'部分均線可能缺資料。':''):''
  if(!signal?.aborted&&m===currentMarket)$id('mode-note').textContent=info
  const stats={symbols:covered,bar_records:total,listed_symbols:listed,latest_trade_date:state.last,latest_date:state.last,latest_quote_symbols:most,last_refresh_at:stamp,
   refresh_status:state.days.length?'ok':'seed',freshness:state.last<state.stop?'stale':'fresh',
   refresh_message:info}
  return {market:m,timeframe:tf,coverage:stats,template:c,results,as_of_used:latest,enabled_count:c.enabled_rules.length,
   min_matches:c.min_matches,matches:results.filter(r=>r.match).length,scope_note:'掛牌 '+listed+' 檔，已有行情 '+covered+' 檔。'}
 }
 async function api(path,opt={}){
  if(!seedReady)throw Error('正在載入市場設定，請稍後再試')
  const url=new URL(path,location.href),body=opt.body?JSON.parse(opt.body):{}
  const m=body.market||url.searchParams.get('market'),tf=body.timeframe||url.searchParams.get('timeframe')
  if(url.pathname.endsWith('/template')){
   const key='radar.v1.'+m+'.'+tf
   if(opt.method==='PUT')localStorage.setItem(key,JSON.stringify(body.template))
   return {template:JSON.parse(localStorage.getItem(key)||'null')||catalog.markets[m].templates[tf]}
  }
  return scan(m,tf,body,url.pathname.endsWith('/series'),opt.signal)
 }
 async function update(m){
  const info=await json('/state?market='+m)
  const progress=$id('refresh-text')
  let warning='',n=0
  const day=86400000, stop=Date.parse(info.stop), base=Date.parse(catalog.markets[m].last)
  const saved=new Set(info.days)
  const start=Math.max(base,Math.min(info.last?Date.parse(info.last)+day:base,stop-6*day))
  for(let t=start;t<=stop;t+=day){
   const d=new Date(t),s=d.toISOString().slice(0,10)
   if(saved.has(s)||[0,6].includes(d.getUTCDay()))continue
   progress.textContent='正在核對 '+m+' '+s
   const r=await upload('/update?market='+m+'&date='+s)
   if(r.stored)n+=r.count
   if(r.warning)warning=r.warning
  }
  const current=await json('/state?market='+m)
  progress.textContent=m+(current.last?' 已存行情截至 '+current.last:' 尚無收盤行情')+'，本次新增 '+n+' 筆。'+warning
 }
 let pulling=false
 async function fill(m,first=false){
  if(pulling)return
  pulling=true
  const label=$id('refresh-text'),button=$id('backfill')
  button.disabled=true
  try{
   const state=await json('/state?market='+m)
   if(!state.bySource)return
   const n=first?1:state.remaining
   $id('halt').hidden=false;$id('halt').onclick=()=>{pulling=false}
   for(let i=0;i<n&&pulling&&currentMarket===m;i++){
    label.textContent=m+' 從最近交易日向前抓取，尚需 '+(state.remaining-i)+' 天。可暫停後續抓。'
    const res=await upload('/pull?market='+m)
    if(res.finished)break
    if(!res.stored)throw Error(m+' '+res.day+' 未取得資料，請稍後續抓。')
    if(i===0||i+1===45||i+1===72)await runScan()
   }
   const result=await json('/state?market='+m)
   label.textContent=m+' 已儲存 '+result.days.length+' 個交易日，尚餘 '+result.remaining+' 天。'
  }catch(e){label.textContent=e.message+' 可稍後續抓。'}
  finally{pulling=false;button.disabled=false;$id('halt').hidden=true;if(m===currentMarket)await runScan()}
 }
 return {init,api,update,fill}
})()

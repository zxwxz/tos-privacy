// Fixed data sources. The caller supplies a market and an ISO trading date only.
const LISTS={
 TWSE:"https://openapi.twse.com.tw/v1/opendata/t187ap03_L",
 TPEX:"https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O",
 NASDAQ:"https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt",
 NYSE:"https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt"
}
async function upstream(url,asText=false){
 const reply=await fetch(url,{headers:{accept:asText?'text/plain':'application/json'}})
 if(!reply.ok)throw Error(new URL(url).hostname+' 回傳 HTTP '+reply.status)
 return asText?reply.text():reply.json()
}
async function listed(m){
 const us=m==='NASDAQ'||m==='NYSE',data=await upstream(LISTS[m],us),out={}
 if(us){
  const [cols,...lines]=data.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(s=>s.split('|'))
  if(!lines.at(-1)[0].startsWith('File Creation Time'))throw Error("名單缺尾")
  for(const line of lines){
   const get=k=>(line[cols.indexOf(k)]||'').trim()
   const ticker=get(m==='NYSE'?'ACT Symbol':'Symbol'),name=get("Security Name")
   if(!/^[A-Z0-9][A-Z0-9.$-]{0,18}$/.test(ticker)||!name||get("Test Issue")!=='N'||get("ETF")!=='N'||get('NextShares')==='Y')continue
   if(m==='NYSE'&&get("Exchange")!=='N')continue
   if(/\b(?:warrants?|subscription rights?)\b|^rights?\b|^units?(?:\s+consisting\b|,|$)/i.test(name.split(' - ').at(-1)))continue
   out[ticker]=name
  }
 }else{
  for(const rec of data){
   const code=String(rec[m==='TWSE'?'公司代號':'SecuritiesCompanyCode']).trim(),name=rec[m==='TWSE'?'公司名稱':'CompanyName']
   if(/^\d{4,6}$/.test(code)&&name)out[code]=String(name).trim()
  }
 }
 if(!Object.keys(out).length)throw Error('名單無資料')
 return out
}
function validValues(values){
 if(values.length!==5||!values.every(n=>Number.isFinite(n)&&n>0))return false
 return values[1]>=Math.max(values[0],values[3],values[2]) && values[2]<=Math.min(values[0],values[3])
}
async function prices(m,date){
 const out={}
 if(m==='TWSE'||m==='TPEX'){
  const tw=m==='TWSE',stamp=date.replaceAll('-','')
  const url=tw?'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date='+stamp+'&type=ALLBUT0999&response=json':
    'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+encodeURIComponent(date.replaceAll('-','/'))+'&id=&response=json'
  const payload=await upstream(url)
  if(/沒有符合條件|查無資料/.test(payload.stat))return {}
  if(payload.stat?.toLowerCase()!=='ok'||String(payload.date)!==stamp)throw Error(m+' 回傳日期或狀態不符')
  const required=tw?['證券代號','開盤價','最高價','最低價','收盤價','成交股數']:['代號','開盤','最高','最低','收盤','成交股數']
  for(const t of payload.tables||[]){
   const index=required.map(k=>t.fields?.indexOf(k)??-1)
   if(index.includes(-1))continue
   for(const row of t.data){
    const [code,...v]=index.map(i=>String(row[i]).trim().replaceAll(',',''))
    const values=v.map(Number)
    if(/^\d{4,6}$/.test(code)&&validValues(values))out[code]=values
   }
  }
  if(!Object.keys(out).length)throw Error(m+' 查無完整價量表')
 }else{
  for(let offset=0;;offset+=1000){
   const q="SELECT date, act_symbol, open, high, low, close, volume FROM ohlcv WHERE date='"+date+"' ORDER BY act_symbol LIMIT 1000 OFFSET "+offset
   const d=await upstream('https://www.dolthub.com/api/v1alpha1/post-no-preference/stocks/master?'+new URLSearchParams({q}))
   if(d.query_execution_status!=='Success'||!Array.isArray(d.rows))throw Error("美股來源未完成查詢")
   for(const r of d.rows){
    if(String(r.date).slice(0,10)!==date)throw Error("美股來源日期不符")
    const vals=[r.open,r.high,r.low,r.close,r.volume].map(Number)
    if(/^[A-Z0-9][A-Z0-9.$-]{0,18}$/.test(r.act_symbol)&&validValues(vals))out[r.act_symbol]=vals
   }
   if(d.rows.length<1000)break
  }
 }
 return out
}

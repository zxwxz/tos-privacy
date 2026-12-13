// 日、月共用的六條件計算。保留未捨入的值到門檻比較完成為止。
export function evaluate(rows,c,detail=false) {
 const mean=(i,n,col=4)=>{
   if(i+1<n)return null
   // Neumaier summation matches the original Python 3.14 float sum.
   let sum=0,err=0
   for(let j=i-n+1;j<=i;j++){
     const x=rows[j][col],total=sum+x
     err+=Math.abs(sum)>=Math.abs(x)?(sum-total)+x:(x-total)+sum
     sum=total
   }
   return (sum+err)/n
 }
 const latest=rows.length-1,B=c.base_months,W=c.breakout_window_months
 const ma=rows.map((_,i)=>[mean(i,5),mean(i,10),mean(i,20)])
 const spread=ma.map(m=>m[2]?(Math.max(...m)-Math.min(...m))/m[2]*100:Infinity)
 const enabled=new Set(c.enabled_rules)
 let best=null
 for(let i=Math.max(1,rows.length-W);i<=latest;i++){
   const prev=ma[i-1][2],cur=ma[i][2]
   const crossed=prev!=null && cur!=null && rows[i-1][4]<=prev && rows[i][4]>cur
   const start=i-B,first=ma[start]?.[2],s=first&&prev?(prev/first-1)*100:null
   const max=start>=0?Math.max(...spread.slice(start,i)):Infinity
   const avg=mean(i-1,5,5),ratio=avg>0?rows[i][5]/avg:null
   const compression=Number.isFinite(max)&&max<=c.max_ma_spread_pct
   const slope=s!=null&&s>=c.min_ma20_slope_pct
   const volume=crossed&&ratio!=null&&ratio>=c.min_breakout_volume_ratio
   const count=Object.entries({compression,slope,volume}).filter(([k,val])=>enabled.has(k)&&val).length
   if(!best?.crossed || (crossed&&count>=best.count))
     best={crossed,count,period:crossed?rows[i][0]:null,max,s,ratio,compression,slope,volume}
 }
 const gap=ma[latest]?.[2]?(rows[latest][4]/ma[latest][2]-1)*100:null
 const reason=(key,ok,val,rule)=>({key,passed:!!ok,enabled:enabled.has(key),countable:true,
    value:typeof val==='number'?(Number.isFinite(val)?Number(val.toFixed(key==='latest_above'?4:2)):null):(val??null),
    rule,detail:val==null||val===Infinity?'資料不足或未出現突破。':rule})
 const reasons=[
  reason('compression',best?.compression,best?.max,'整理期三線最大差 ≤ '+c.max_ma_spread_pct+'%'),
  reason('slope',best?.slope,best?.s,'整理期 20MA 變化 ≥ '+c.min_ma20_slope_pct+'%'),
  reason('breakout',best?.crossed,best?.period,'近 '+W+' 根收盤上穿 20MA'),
  reason('volume',best?.volume,best?.ratio,'上穿且量比 ≥ '+c.min_breakout_volume_ratio),
  reason('distance',gap!=null&&Math.abs(gap)<=c.max_distance_20ma_pct,gap,'距 20MA 的絕對值 ≤ '+c.max_distance_20ma_pct+'%'),
  reason('latest_above',gap!=null&&gap>c.min_above_ma_pct,gap,'高於 20MA 超過 '+c.min_above_ma_pct+'%')]
 const match_count=reasons.filter(r=>r.passed&&r.enabled).length
 const ret={match:!!(rows.length&&enabled.size&&match_count>=c.min_matches),match_count,
   enabled_count:enabled.size,min_matches:c.min_matches,as_of:rows[latest]?.[0]||null,history_bars:rows.length,
   breakout_period:best?.period||null,latest_distance_pct:reasons[4].value,last_bar_incomplete:!!rows[latest]?.[6],reasons}
 if(detail)ret.bars=rows.map(([period,open,high,low,close,volume,incomplete],i)=>({period,open,high,low,close,volume,
   incomplete:!!incomplete,ma5:ma[i][0],ma10:ma[i][1],ma20:ma[i][2]}))
 return ret
}
export function mergeMonths(base,extra,asOfMonth){
 // 遞增行情只延伸種子最後一個月，不覆寫已結算的歷史月份。
 const list=base.map(r=>r.slice())
 for(const [date,o,h,l,c,v] of extra){
   const mon=date.slice(0,7),r=list.at(-1)
   if(!r||r[0]<mon)list.push([mon,o,h,l,c,v,1])
   else if(r[0]===mon){r[2]=Math.max(r[2],h);r[3]=Math.min(r[3],l);r[4]=c;r[5]+=v}
 }
 if(extra.length)for(const row of list) if(row[0]<asOfMonth&&row[0]>=(base.at(-1)?.[0]||''))row[6]=0
 return list
}

import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate,mergeMonths} from '../site/core.mjs'
import fs from 'node:fs'
const c=JSON.parse(fs.readFileSync(new URL('../site/catalog.json',import.meta.url))).markets.TWSE.templates.D
test('長度不足',()=>{
 assert.equal(evaluate([],c).match,false)
})
test('突破與成交量按同一根計算',()=>{
 const rows=Array.from({length:50},(_,i)=>[String(i),10,10,10,10,100])
 rows.push(['50',10,11,10,11,220])
 const out=evaluate(rows,c)
 assert.equal(out.breakout_period,'50')
 assert.equal(out.match_count,6)
 assert.equal(out.reasons.find(x=>x.key==='volume').value,2.2)
 assert.equal(evaluate(rows,{...c,enabled_rules:[],min_matches:0}).match,false)
})
test('當收盤等於 20MA 時，嚴格大於條件不通過',()=>{
 const rows=Array.from({length:25},(_,i)=>[String(i),24.96,24.96,24.96,24.96,100])
 assert.equal(evaluate(rows,c).reasons.at(-1).passed,false)
})
test('跨年及未完成的月線',()=>{
 const base=[['2026-12',10,16,8,11,300,1]]
 const out=mergeMonths(base,[['2026-12-30',11,19,10,17,50],['2027-01-04',17,20,16,17,400]],'2027-01')
 assert.deepEqual(out,[['2026-12',10,19,8,17,350,0],['2027-01',17,20,16,17,400,1]])
 assert.equal(base[0][5],300)
})

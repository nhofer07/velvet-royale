import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {symbols,cabinetGames,cabinetGrid,cabinetWins,classicMultiplier,vaultAward,cabinetDisplaySymbol,expandCabinetSymbol} from '../public/effects.mjs'
import {newState,gameAction,collectSlot} from '../src/games.mjs'
let total=0,hits=0
for(const a of symbols)for(const b of symbols)for(const c of symbols){
  const payout=classicMultiplier([a,b,c]);total+=payout;hits+=Number(payout>0)
}
assert.equal(total,205);assert.equal(hits,66)
assert.equal(classicMultiplier(['7','◇','7']),0)
assert.equal(classicMultiplier(['7','7','◇']),2)
assert.equal(classicMultiplier(['7','7','7']),25)
const scatters=n=>[Array.from({length:5},(_,i)=>i<n?'✧':'☾'),
  Array.from({length:5},()=> '☾'),Array.from({length:5},()=> '☾')]
for(let n=0;n<=5;n++)assert.equal(vaultAward(scatters(n)),n>=3?10:0)
assert.equal(vaultAward([['✧','✧','✧','☾','☾'],Array(5).fill('☾'),Array(5).fill('☾')]),10)
const expansion=expandCabinetSymbol([['☾','✷','☾'],['△','✷','✦'],['✦','◈','☾']],'✷')
assert.deepEqual(expansion.expanded,[1])
assert.deepEqual(expansion.grid,[['☾','✷','☾'],['△','✷','✦'],['✦','✷','☾']])
assert.equal(cabinetDisplaySymbol('citadel',0,0,1,[[],['historic-grid'],[]]),'historic-grid')
for(const variant of Object.keys(cabinetGames)){
  const s=newState();let starting=s.chips
  assert.equal(gameAction(s,{action:'slots',bet:25,variant}),undefined)
  const {payout,grid,stops}=s.last
  assert.deepEqual(grid,cabinetGrid(variant,stops))
  assert.equal(payout,Math.round(cabinetWins(variant,grid).reduce((sum,w)=>sum+w.multiplier,0)*25*2)/2)
  assert.equal(s.chips,starting-25)
  assert.equal(collectSlot(s,Infinity),true)
  assert.equal(s.chips,starting-25+payout)
  assert.equal(collectSlot(s,Infinity),false)
}
const s=newState();s.freeVault={remaining:1,bet:25}
assert.equal(gameAction(s,{action:'slots',bet:100,variant:'vault'}),undefined)
assert.equal(s.last.free,true);assert.equal(s.chips,1000);assert.equal(s.last.net,s.last.payout)
assert.equal(collectSlot(s,Infinity),true);assert.equal(s.chips,1000+s.last.payout)
assert.equal(collectSlot(s,Infinity),false)
const exact=JSON.parse(await readFile(new URL('../docs/slot-exact-balanced.json',import.meta.url)))
const sim=JSON.parse(await readFile(new URL('../docs/slot-audit-balanced.json',import.meta.url)))
for(const row of sim){
  const e=exact[row.variant]
  assert.ok(e.rtp>=.94&&e.rtp<=.97,row.variant+' exact target RTP')
  assert.ok(Math.abs(row.rtp-e.rtp)<4*row.sd/Math.sqrt(row.paidRounds),row.variant+' simulation disagrees with exact RTP by >4 SE')
  assert.ok(Math.abs(row.paidHit-e.paidHit)<.01,row.variant+' hit frequency')
  assert.ok(Math.abs(row.paidNetWin-e.paidNetWin)<.01,row.variant+' net-win frequency')
  assert.ok(Math.abs(row.bonusTrigger-e.bonusTrigger)<.002,row.variant+' bonus frequency')
}
console.log('PASS: slot payouts, free-spin trigger/honored wager, persisted display, idempotent collection, exact RTP targets and simulation agreement')

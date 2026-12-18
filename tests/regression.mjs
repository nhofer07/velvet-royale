import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readdir,readFile} from 'node:fs/promises'
import {api} from '../src/api.mjs'
import {newState,gameAction,collectSlot} from '../src/games.mjs'
import {cabinetGames,loungeOffers,reelMs} from '../public/effects.mjs'

const sqlite=new DatabaseSync(':memory:')
for(const name of (await readdir(new URL('../drizzle/',import.meta.url))).sort().filter(n=>n.endsWith('.sql'))) {
  sqlite.exec(await readFile(new URL('../drizzle/'+name,import.meta.url),'utf8'))
}
const db={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...args){return {
  first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)}),
  execute:()=>/^\s*SELECT\b/i.test(sql)?{results:stmt.all(...args)}:{meta:stmt.run(...args)}
}}}},async batch(statements){sqlite.exec('BEGIN');try{const result=statements.map(s=>s.execute());sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}}
async function call(route,data,cookie){
  const res=await api(new Request('http://localhost/api/'+route,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)}),db)
  const packet=await res.json()
  assert.equal(res.status,200,JSON.stringify(packet))
  return {packet,cookie:res.headers.get('set-cookie')?.split(';')[0]}
}
const guest=async name=>call('guest',{name})
const a=await guest('Test Eins')
const b=await guest('Test Zwei')

// Delayed credit, idempotent collection, and every cabinet outcome.
for(const variant of [undefined,...Object.keys(cabinetGames)]){
  const s=newState()
  assert.equal(gameAction(s,{action:'slots',bet:25,variant}),undefined)
  assert.equal(s.chips,975)
  assert.equal(s.pendingSlot.until-s.last.at,reelMs)
  assert.equal(collectSlot(s,s.pendingSlot.until-1),false)
  assert.match(gameAction(s,{action:'slots',bet:25,variant}),/Walzen/)
  const payout=s.last.payout
  assert.equal(collectSlot(s,s.pendingSlot.until),true)
  assert.equal(s.chips,975+payout)
  assert.equal(collectSlot(s),false)
}
const slot=(await call('game',{action:'slots',bet:25},a.cookie)).packet.state
assert.equal(slot.chips,975)
const raw=sqlite.prepare('SELECT state FROM profiles WHERE id=?').get(a.packet.profile.id)
const changed=JSON.parse(raw.state);changed.pendingSlot.until=Date.now()-1
sqlite.prepare('UPDATE profiles SET state=? WHERE id=?').run(JSON.stringify(changed),a.packet.profile.id)
const credited=(await call('me',undefined,a.cookie)).packet.state
assert.equal(credited.chips,975+slot.last.payout)
assert.equal(credited.pendingSlot,null)
assert.equal((await call('me',undefined,a.cookie)).packet.state.chips,credited.chips)

// New cabaret reservation is charged once; playback is started once.
const visit=newState()
assert.equal(gameAction(visit,{action:'lounge',choice:'company',dancer:2}),undefined)
assert.equal(visit.chips,1000-loungeOffers.company.price)
assert.equal(gameAction(visit,{action:'lounge-start'}),undefined)
assert.equal(visit.lounge.until-visit.lounge.started,loungeOffers.company.duration)

// Two players share a 2-second roulette deadline after both place a bet.
const code=(await call('create',{},a.cookie)).packet.room
await call('join',{code},b.cookie)
await call('sit',{seat:'roulette-0'},a.cookie)
await call('sit',{seat:'roulette-1'},b.cookie)
const first=(await call('roulette',{action:'view'},a.cookie)).packet.rouletteWindow
const w1=(await call('roulette',{action:'wager',rouletteRound:first.round,moves:[{choice:'red',bet:25}]},a.cookie)).packet.rouletteWindow
assert.equal(w1.closes,first.closes)
const w2=(await call('roulette',{action:'wager',rouletteRound:first.round,moves:[{choice:'black',bet:25}]},b.cookie)).packet.rouletteWindow
assert.ok(w2.closes-Date.now()<=2000 && w2.closes-Date.now()>1500)
assert.equal((await call('roulette',{action:'view'},a.cookie)).packet.rouletteWindow.closes,w2.closes)
sqlite.prepare('UPDATE roulette_tables SET closes=? WHERE room=?').run(Date.now()-10,code)
const ra=(await call('roulette',{action:'view'},a.cookie)).packet
const rb=(await call('roulette',{action:'view'},b.cookie)).packet
assert.equal(ra.table.starts,rb.table.starts)
assert.equal(ra.table.number,rb.table.number)

// Deterministic two-hand split and double including server-side balance and settlement.
const c=await guest('Test Drei')
const cid=c.packet.profile.id
const solo='solo:'+cid
let packet=(await call('blackjack-table',{action:'bet',chair:'blackjack-0',bets:[25]},c.cookie)).packet
const round=JSON.parse(sqlite.prepare('SELECT state FROM blackjack_tables WHERE room=?').get(solo).state)
round.phase='turn';round.turn=cid;round.endsAt=Date.now()+30000
round.players[0].cards=[7,20] // pair of eights
round.dealer=[9,6] // 17
round.shoe=[8,9,2,1] // split to 10 and 11; double first hand to 20
sqlite.prepare('UPDATE blackjack_tables SET state=? WHERE room=?').run(JSON.stringify(round),solo)
packet=(await call('blackjack-table',{action:'view'},c.cookie)).packet
let table=packet.blackjackTable
assert.equal(table.players[0].canSplit,true)
packet=(await call('blackjack-table',{action:'split',chair:'blackjack-0',roundId:table.id,version:table.version},c.cookie)).packet
table=packet.blackjackTable
assert.equal(table.players[0].hands.length,2)
assert.equal(packet.state.chips,950)
packet=(await call('blackjack-table',{action:'double',chair:'blackjack-0',roundId:table.id,version:table.version},c.cookie)).packet
table=packet.blackjackTable
assert.equal(table.players[0].activeHand,1)
assert.equal(packet.state.chips,925)
packet=(await call('blackjack-table',{action:'hold',chair:'blackjack-0',roundId:table.id,version:table.version},c.cookie)).packet
const final=JSON.parse(sqlite.prepare('SELECT state FROM blackjack_tables WHERE room=?').get(solo).state)
final.endsAt=Date.now()-1
sqlite.prepare('UPDATE blackjack_tables SET state=? WHERE room=?').run(JSON.stringify(final),solo)
packet=(await call('blackjack-table',{action:'view'},c.cookie)).packet
assert.equal(packet.blackjackTable.phase,'settled')
assert.equal(packet.state.chips,1025)
console.log('PASS: slot credit and every cabinet; lounge booking; synchronized two-player roulette; split, double and settlement.')

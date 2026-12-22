import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readdir,readFile} from 'node:fs/promises'
import {api} from '../src/api.mjs'
import {newState,gameAction,collectSlot} from '../src/games.mjs'
import {cabinetGames,loungeOffers,reelMs,cabinetDelay,nutritionAt} from '../public/effects.mjs'

const sqlite=new DatabaseSync(':memory:')
for(const name of (await readdir(new URL('../drizzle/',import.meta.url))).sort().filter(n=>n.endsWith('.sql'))) {
  sqlite.exec(await readFile(new URL('../drizzle/'+name,import.meta.url),'utf8'))
}
const db={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...args){return {
  first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)}),
  execute:()=>/^\s*SELECT\b/i.test(sql)?{results:stmt.all(...args)}:{meta:stmt.run(...args)}
}}}},async batch(statements){sqlite.exec('BEGIN');try{const result=statements.map(s=>s.execute());sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}}
async function call(route,data,cookie,status=200){
  const res=await api(new Request('http://localhost/api/'+route,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)}),db)
  const packet=await res.json()
  assert.equal(res.status,status,JSON.stringify(packet))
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
  assert.equal(s.pendingSlot.until-s.last.at,reelMs+cabinetDelay(4,s.last.anticipation))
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
assert.equal((await call('sit',{seat:'slots-3'},a.cookie)).packet.seat,'slots-3')
await call('stand',{},a.cookie)
for(const chair of ['slots-4','slots-5','slots-6','slots-7']){
  assert.equal((await call('sit',{seat:chair},a.cookie)).packet.seat,chair)
  await call('sit',{seat:chair},b.cookie,409)
  await call('game',{action:'slots',chair,variant:chair==='slots-4'||chair==='slots-6'?'clover':'vault',bet:25},a.cookie,400)
  await call('stand',{},a.cookie)
}
await call('sit',{seat:'slots-8'},a.cookie,400)
await call('sit',{seat:'roulette-0'},a.cookie)
await call('sit',{seat:'roulette-1'},b.cookie)
const preRoulette=[credited.chips,b.packet.state.chips]
const first=(await call('roulette',{action:'view'},a.cookie)).packet.rouletteWindow
const w1=(await call('roulette',{action:'wager',rouletteRound:first.round,moves:[{choice:'red',bet:25}]},a.cookie)).packet.rouletteWindow
assert.equal(w1.closes,first.closes)
const w2=(await call('roulette',{action:'wager',rouletteRound:first.round,moves:[{choice:'black',bet:25}]},b.cookie)).packet.rouletteWindow
assert.ok(w2.closes-Date.now()<=2000 && w2.closes-Date.now()>1500)
assert.equal((await call('roulette',{action:'view'},a.cookie)).packet.rouletteWindow.closes,w2.closes)
// Simulate a later chip without waiting on the wall clock.
sqlite.prepare('UPDATE roulette_tables SET closes=? WHERE room=?').run(Date.now()+650,code)
const w3=(await call('roulette',{action:'wager',rouletteRound:first.round,moves:[{choice:'red',bet:10}]},a.cookie)).packet.rouletteWindow
assert.ok(w3.closes>Date.now()+1700,'A later chip restarts the quiet period')
assert.equal((await call('roulette',{action:'view'},b.cookie)).packet.rouletteWindow.closes,w3.closes)
const undone=(await call('roulette',{action:'wager',rouletteRound:first.round,moves:[null]},b.cookie)).packet.rouletteWindow
assert.equal(undone.closes,first.closes,'An unready occupied chair restores the full window')
await call('roulette',{action:'wager',rouletteRound:first.round,moves:[{choice:'black',bet:25}]},b.cookie)

// Simulate absence beyond seat lifetime, then a browser reload with the same session.
sqlite.prepare('UPDATE room_seats SET at=? WHERE profile=?').run(Date.now()-20000,b.packet.profile.id)
assert.equal((await call('me',undefined,b.cookie)).packet.state.chips,preRoulette[1]-25)
await call('sit',{seat:'roulette-1'},b.cookie)
sqlite.prepare('UPDATE roulette_tables SET closes=? WHERE room=?').run(Date.now()-10,code)
const lateRoulette=await call('roulette',{action:'wager',rouletteRound:first.round,moves:[{choice:'red',bet:10}]},a.cookie,400)
assert.match(lateRoulette.packet.error,/Setzschluss/)
const [ra,rb]=await Promise.all([a,b].map(async player=>(await call('roulette',{action:'view'},player.cookie)).packet))
assert.equal(ra.table.starts,rb.table.starts)
assert.equal(ra.table.number,rb.table.number)
assert.deepEqual(ra.state.last.bets,[{choice:"red",bet:25},{choice:"red",bet:10}])
assert.deepEqual(rb.state.last.bets,[{choice:"black",bet:25}])
for(const [i,player,result] of [[0,a,ra],[1,b,rb]]){
  assert.equal(result.state.chips,preRoulette[i]+result.state.last.net)
  const repeats=await Promise.all(Array.from({length:6},()=>call('me',undefined,player.cookie)))
  for(const repeat of repeats){
    assert.equal(repeat.packet.state.chips,result.state.chips)
    assert.equal(repeat.packet.state.rounds,result.state.rounds)
  }
}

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
assert.equal(table.players[0].canSplit,false)
assert.equal(table.players[0].canDouble,true)
assert.equal(packet.state.chips,950)
const doubleCommand={action:'double',chair:'blackjack-0',roundId:table.id,version:table.version}
const doubles=await Promise.all([call('blackjack-table',doubleCommand,c.cookie),call('blackjack-table',doubleCommand,c.cookie)])
assert.equal(doubles.filter(r=>!r.packet.error).length,1)
packet=doubles.find(r=>!r.packet.error).packet
table=packet.blackjackTable
assert.equal(table.players[0].activeHand,1)
assert.equal(packet.state.chips,925)
packet=(await call('blackjack-table',{action:'hold',chair:'blackjack-0',roundId:table.id,version:table.version},c.cookie)).packet
const final=JSON.parse(sqlite.prepare('SELECT state FROM blackjack_tables WHERE room=?').get(solo).state)
final.endsAt=Date.now()-1
sqlite.prepare('UPDATE blackjack_tables SET state=? WHERE room=?').run(JSON.stringify(final),solo)
const parallelSettlement=await Promise.all(Array.from({length:6},()=>call('blackjack-table',{action:'view'},c.cookie)))
for(const settled of parallelSettlement){
  assert.equal(settled.packet.blackjackTable.phase,'settled')
  assert.equal(settled.packet.state.chips,1025)
  assert.equal(settled.packet.state.rounds,1)
}
// Join, motion, and a complete shared blackjack round with both real test profiles.
await call('stand',{},a.cookie)
await call('stand',{},b.cookie)
await call('presence',{x:1.15,z:2.4,heading:1.2,moving:true,jump:.3},a.cookie)
const presence=(await call('presence',{x:0,z:0,heading:0,moving:false},b.cookie)).packet
const peer=presence.players.find(p=>p.id===a.packet.profile.id)
assert.equal(peer.x,1.15)
assert.equal(peer.jump,.3)
assert.equal(peer.moving,1)
await call('sit',{seat:'blackjack-0'},a.cookie)
await call('sit',{seat:'blackjack-1'},b.cookie)
let shared=(await call('blackjack-table',{action:'bet',chair:'blackjack-0',bets:[10,25]},a.cookie)).packet.blackjackTable
assert.equal(shared.phase,'betting')
const sharedId=shared.id, before=shared.endsAt
shared=(await call('blackjack-table',{action:'bet',chair:'blackjack-1',roundId:sharedId,bets:[10]},b.cookie)).packet.blackjackTable
assert.ok(shared.endsAt<before)
const stateRow=JSON.parse(sqlite.prepare('SELECT state FROM blackjack_tables WHERE room=?').get(code).state)
stateRow.readyAt=Date.now()-1
// Dealer 17, both players 18. Cards are popped from the end of the shoe.
stateRow.shoe=[6,8,8,9,9,9]
sqlite.prepare('UPDATE blackjack_tables SET state=? WHERE room=?').run(JSON.stringify(stateRow),code)
shared=(await call('blackjack-table',{action:'view'},a.cookie)).packet.blackjackTable
assert.equal(shared.phase,'turn')
assert.equal(shared.dealer[1],null)
sqlite.prepare('UPDATE room_seats SET at=? WHERE profile=?').run(Date.now()-20000,a.packet.profile.id)
const returning=(await call('me',undefined,a.cookie)).packet
assert.equal(returning.room,code)
assert.equal(returning.state.blackjackRoom,code)
assert.equal(returning.state.chips,ra.state.chips-35)
await call('sit',{seat:'blackjack-0'},a.cookie)
const tooLate=(await call('blackjack-table',{action:'bet',chair:'blackjack-0',roundId:sharedId,bets:[10]},a.cookie)).packet
assert.match(tooLate.error,/Setzschluss/)
assert.equal(tooLate.state.chips,returning.state.chips)
for(const [player,chair] of [[a,'blackjack-0'],[b,'blackjack-1']]){
  assert.equal(shared.turn,player.packet.profile.id)
  shared=(await call('blackjack-table',{action:'hold',chair,roundId:sharedId,version:shared.version},player.cookie)).packet.blackjackTable
}
let after=JSON.parse(sqlite.prepare('SELECT state FROM blackjack_tables WHERE room=?').get(code).state)
after.endsAt=Date.now()-1
sqlite.prepare('UPDATE blackjack_tables SET state=? WHERE room=?').run(JSON.stringify(after),code)
const lateBet=(await call('blackjack-table',{action:'bet',chair:'blackjack-0',bets:[10]},a.cookie)).packet
assert.match(lateBet.error,/Auszahlung/)
const [sa,sb]=await Promise.all([a,b].map(async player=>(await call('blackjack-table',{action:'view'},player.cookie)).packet))
assert.equal(sa.blackjackTable.phase,'settled')
assert.equal(sb.blackjackTable.phase,'settled')
assert.equal(sa.state.blackjackRoom,null)
assert.equal(sb.state.blackjackRoom,null)
assert.deepEqual(sa.blackjackTable,lateBet.blackjackTable)
assert.equal(sa.state.chips,ra.state.chips+35)
assert.equal(sb.state.chips,rb.state.chips+10)
for(const [player,result,previous] of [[a,sa,ra],[b,sb,rb]]){
  assert.equal(result.state.rounds,previous.state.rounds+1)
  const repeats=await Promise.all(Array.from({length:6},()=>call('me',undefined,player.cookie)))
  for(const repeat of repeats){
    assert.equal(repeat.packet.state.chips,result.state.chips)
    assert.equal(repeat.packet.state.rounds,result.state.rounds)
    assert.deepEqual(repeat.packet.state.last,result.state.last)
  }
}
await call('stand',{},b.cookie)
const rejected=(await call('blackjack-table',{action:'bet',chair:'blackjack-0',bets:[1]},a.cookie)).packet
assert.match(rejected.error,/gültigen Einsatz/)
assert.deepEqual(rejected.blackjackTable,sa.blackjackTable)
const newRound=(await call('blackjack-table',{action:'bet',chair:'blackjack-0',bets:[10]},a.cookie)).packet.blackjackTable
assert.notEqual(newRound.id,sharedId)
assert.equal(newRound.phase,'betting')
assert.deepEqual(newRound.dealer,[])
assert.deepEqual(newRound.players.map(p=>[p.bet,p.cards]),[[10,[]]])

// Registered profile retains chips and last result across a new login session.
await call('upgrade',{name:'Test Drei',password:'test-account-123'},c.cookie)
await call('logout',{},c.cookie)
const login=await call('login',{name:'Test Drei',password:'test-account-123'})
assert.equal(login.packet.profile.id,cid)
assert.equal(login.packet.state.chips,1025)
assert.equal(login.packet.state.last.game,'blackjack')

const thirsty=newState()
thirsty.nutrition={food:50,body:0,at:Date.now()-3*60000,hydration:30}
assert.ok(nutritionAt(thirsty).hydration<25)
assert.equal(gameAction(thirsty,{action:'buffet',choice:'salad'}),undefined)
assert.ok(nutritionAt(thirsty).hydration<25)
thirsty.buzz={level:3,until:Date.now()+15000}
assert.equal(gameAction(thirsty,{action:'drink',choice:'water'}),undefined)
assert.ok(nutritionAt(thirsty).hydration>65)
assert.equal(thirsty.buzz.level,3)

const depleted=newState()
depleted.chips=0
depleted.freeVault={remaining:1,bet:25}
assert.match(gameAction(depleted,{action:'reset'}),/Neustart/)
depleted.freeVault=null
depleted.pendingSlot={payout:0,until:Date.now()+1000}
assert.match(gameAction(depleted,{action:'reset'}),/Walzen/)
depleted.pendingSlot.until=Date.now()-1
assert.equal(gameAction(depleted,{action:'reset'}),undefined)
assert.equal(depleted.chips,1000)
console.log('PASS: shared blackjack and roulette, late wagers, duplicate double, parallel settlement, seat expiry/reconnect, profile logout/login and reset guards.')
console.log('PASS: slot credit and every cabinet; lounge booking; synchronized two-player roulette; split, double and settlement.')

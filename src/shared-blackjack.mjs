import {blackjackDenominations} from '../public/effects.mjs'
import {blackjackPayout,blackjackValue,shuffledDeck,token} from './games.mjs'

const bettingMs=14000
const turnMs=29000
const finishBettingMs=3000
const dealerMs=720

const nextTurn=(round,previous,when)=>{
  const next=round.players.findIndex((player,index)=>index>previous&&!player.status)
  if(next<0){
    round.phase='dealer'
    round.turn=null
    round.endsAt=when+dealerMs
  }else{
    round.turn=round.players[next].id
    round.endsAt=when+turnMs
  }
}
function beginBlackjack(round,when){
  round.players.sort((a,b)=>a.seat.localeCompare(b.seat))
  for(let pass=0;pass<2;pass++){
    for(const player of round.players) player.cards.push(round.shoe.pop())
    round.dealer.push(round.shoe.pop())
  }
  round.phase='turn'
  const natural=blackjackValue(round.dealer)===21
  for(const player of round.players){
    if(blackjackValue(player.cards)===21) player.status='blackjack'
    else if(natural) player.status='held'
  }
  nextTurn(round,-1,when)
}
function resolveBlackjack(round,when){
  round.phase='settled'
  round.endsAt=when
  for(const p of round.players){
    p.payout=blackjackPayout(p.bet,p.cards,round.dealer)
    p.net=p.payout-p.bet
  }
}
function tickBlackjack(round,now){
  let changed=false
  while(round&&round.phase!=='settled'&&round.endsAt<=now){
    const when=round.endsAt
    if(round.phase==='betting') beginBlackjack(round,when)
    else if(round.phase==='turn'){
      const index=round.players.findIndex(p=>p.id===round.turn)
      round.players[index].status='timeout'
      nextTurn(round,index,when)
    }else if(blackjackValue(round.dealer)<17 && round.players.some(p=>blackjackValue(p.cards)<=21&&p.status!=='blackjack')){
      round.dealer.push(round.shoe.pop())
      round.endsAt=when+dealerMs
    }else resolveBlackjack(round,now)
    changed=true
  }
  return changed
}
const readRound=(round,version)=>round?{
  id:round.id,version,phase:round.phase,endsAt:round.phase==='betting'?Math.min(round.endsAt,round.readyAt??Infinity):round.endsAt,turn:round.turn,
  dealer:round.phase==='turn'?[round.dealer[0],null]:round.dealer,
  dealerTotal:['dealer','settled'].includes(round.phase)?blackjackValue(round.dealer):null,
  players:round.players.map(({id,seat,name,bet,cards,status,net})=>({
    id,seat,name,bet,cards,status,net,total:cards.length?blackjackValue(cards):null
  }))
}:null

export async function sharedBlackjack(db,room,actor=null,action=null,input={}){
  const stmt=(sql,...args)=>db.prepare(sql).bind(...args)
  const read=(sql,...args)=>stmt(sql,...args).first()
  for(let attempt=0;attempt<6;attempt++){
    const now=Date.now()
    const row=await read('SELECT * FROM blackjack_tables WHERE room=?',room)
    if(!row){
      if(action!=='bet') return {table:null,error:action?'Es läuft keine Blackjack-Runde.':null}
      await stmt("INSERT INTO blackjack_tables(room,state) VALUES(?,'null') ON CONFLICT(room) DO NOTHING",room).run()
      continue
    }
    const round=JSON.parse(row.state), oldPhase=round?.phase
    let next=round
    let changed=false, wager=null, error=null
    const solo=room.startsWith('solo:')
    const seats=solo||!(next?.phase==='betting'||action==='bet')?[]:(await stmt("SELECT profile FROM room_seats WHERE room=? AND seat LIKE 'blackjack-%' AND at>?",
      room,now-12000).all()).results
    const allReady=()=>solo||seats.length>0&&seats.every(seat=>next.players.some(player=>player.id===seat.profile))
    if(next?.phase==='betting'){
      if(!allReady()&&next.readyAt!=null){next.readyAt=null;changed=true}
      if(allReady()&&next.readyAt==null){next.readyAt=now+finishBettingMs;changed=true}
      if(next.readyAt!=null&&next.readyAt<=now&&next.readyAt<next.endsAt){
        beginBlackjack(next,next.readyAt);changed=true
      }
    }
    changed=tickBlackjack(next,now)||changed
    if(action==='bet'){
      const chips=Array.isArray(input.bets)?input.bets:[input.bet]
      if(!chips.length||chips.length>32||chips.some(chip=>!blackjackDenominations.includes(chip))) error='Wähle einen gültigen Einsatz.'
      else if(next&&next.phase!=='settled'&&next.phase!=='betting') error='Setzschluss. Warte auf die nächste Runde.'
      else if(input.roundId&&(input.roundId!==next?.id||next.phase!=='betting')) error='Eine neue Runde hat begonnen.'
      else{
        const chair=input.chair
        const current=next?.phase==='betting'?next.players.find(p=>p.id===actor.id):null
        if(!chair||current&&current.seat!==chair) error='Setz dich auf deinen Blackjack-Platz.'
        else if(!current&&next?.phase==='betting'&&next.players.some(p=>p.seat===chair)) error='Dieser Platz spielt bereits in der Runde.'
        else{
          if(!next||next.phase==='settled') next={id:token(10),phase:'betting',endsAt:now+bettingMs,readyAt:null,turn:null,players:[],dealer:[],shoe:shuffledDeck()}
          const amount=chips.reduce((total,value)=>total+value,0)
          const player=current??{id:actor.id,name:actor.name,seat:chair,bet:0,cards:[],status:null}
          player.bet+=amount
          if(!current) next.players.push(player)
          wager={id:actor.id,seat:chair,amount,existing:Boolean(current)}
          next.readyAt=allReady()?Math.min(next.endsAt,now+finishBettingMs):null
          changed=true
        }
      }
    }else if(action==='hit'||action==='hold'){
      if(next?.phase!=='turn'||next.turn!==actor.id||input.roundId!==next.id) error='Du bist gerade nicht an der Reihe.'
      else if(input.version!==row.version) error='Der Tisch wurde gerade aktualisiert. Prüfe deinen Spielzug.'
      else if(next.players.find(p=>p.id===actor.id)?.seat!==input.chair) error='Setz dich wieder auf deinen Platz am Blackjack-Tisch.'
      else{
        const index=next.players.findIndex(p=>p.id===actor.id)
        const player=next.players[index]
        if(action==='hit'){
          player.cards.push(next.shoe.pop())
          const total=blackjackValue(player.cards)
          if(total>=21) player.status=total>21?'bust':'held'
        }else player.status='held'
        if(player.status) nextTurn(next,index,now)
        changed=true
      }
    }
    if(!changed) return {table:readRound(next,row.version),error}
    const revision=token(12)
    const guard=wager?` AND EXISTS (
      SELECT 1 FROM profiles p WHERE p.id=? AND p.room IS ?
        AND (? IS NULL OR EXISTS (SELECT 1 FROM room_seats s WHERE s.profile=p.id AND s.room=p.room AND s.seat=? AND s.at>?))
        AND json_extract(p.state,'$.chips')>=?
        AND json_extract(p.state,'$.hand') IS NULL
        AND json_extract(p.state,'$.pending') IS NULL
        AND json_extract(p.state,'$.blackjackRoom') IS ?)`:''
    const args=wager?[wager.id,actor.room,actor.room,wager.seat,now-12000,wager.amount,wager.existing?room:null]:[]
    const commands=[stmt(`UPDATE blackjack_tables SET state=?,version=version+1,mutation=? WHERE room=? AND version=?${guard}`,JSON.stringify(next),revision,room,row.version,...args)]
    const committed='EXISTS (SELECT 1 FROM blackjack_tables WHERE room=? AND mutation=?)'
    if(wager) commands.push(stmt(`UPDATE profiles SET version=version+1,state=json_set(state,
      '$.chips',json_extract(state,'$.chips')-?,'$.blackjackRoom',?)
      WHERE id=? AND ${committed}`,wager.amount,room,wager.id,room,revision))
    if(next.phase==='settled'&&oldPhase!=='settled'){
      for(const player of next.players){
        const result=JSON.stringify({game:'blackjack',tableRound:next.id,net:player.net,player:player.cards,dealer:next.dealer,
          p:blackjackValue(player.cards),d:blackjackValue(next.dealer),payout:player.payout,bet:player.bet,at:now})
        commands.push(stmt(`UPDATE profiles SET version=version+1,state=json_set(state,
          '$.chips',json_extract(state,'$.chips')+?,
          '$.rounds',coalesce(json_extract(state,'$.rounds'),0)+1,
          '$.wins',coalesce(json_extract(state,'$.wins'),0)+?,
          '$.blackjackRoom',NULL,'$.last',json(?))
          WHERE id=? AND json_extract(state,'$.blackjackRoom')=? AND ${committed}`,
        player.payout,Number(player.net>0),result,player.id,room,room,revision))
      }
    }
    const [commit]=await db.batch(commands)
    if(commit.meta.changes){
      return {table:readRound(next,row.version+1),error}
    }
    if(wager){
      const current=await read('SELECT version FROM blackjack_tables WHERE room=?',room)
      if(current?.version===row.version) return {table:readRound(JSON.parse(row.state),row.version),
        error:'Der Einsatz ist nicht verfügbar. Prüfe deinen Platz, dein Guthaben und offene Runden.'}
    }
  }
  const row=await read('SELECT * FROM blackjack_tables WHERE room=?',room)
  return {table:row?readRound(JSON.parse(row.state),row.version):null,error:action?'Der Tisch wurde gerade aktualisiert. Versuche es erneut.':null}
}

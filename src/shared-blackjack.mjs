import {blackjackDenominations} from '../public/effects.mjs'
import {blackjackPayout,blackjackValue,shuffledDeck,token} from './games.mjs'

const bettingMs=14000
const turnMs=29000
const finishBettingMs=2000
const dealerMs=720

const bjHands=player=>player.hands??[player]
const bjActive=player=>bjHands(player)[player.activeHand??0]
const bjPair=hand=>hand.cards.length===2&&hand.cards[0]%13===hand.cards[1]%13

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
function finishBlackjackHand(round,player,index,when){
  if(player.hands){
    const following=player.hands.findIndex((hand,n)=>n>player.activeHand&&!hand.status)
    if(following!==-1){
      player.activeHand=following
      round.endsAt=when+turnMs
      return
    }
    player.status='held'
  }
  nextTurn(round,index,when)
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
    p.payout=bjHands(p).reduce((total,hand)=>total+blackjackPayout(hand.bet,hand.cards,round.dealer,!p.hands),0)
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
      const player=round.players[index]
      bjActive(player).status='timeout'
      finishBlackjackHand(round,player,index,when)
    }else if(blackjackValue(round.dealer)<17 && round.players.some(p=>bjHands(p).some(hand=>blackjackValue(hand.cards)<=21&&hand.status!=='blackjack'))){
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
  players:round.players.map(player=>{
    const {id,seat,name,bet,status,net,activeHand,payout}=player
    const hand=bjActive(player)
    return {id,seat,name,bet,status,net,payout,activeHand,cards:hand.cards,
      total:hand.cards.length?blackjackValue(hand.cards):null,
      hands:player.hands?.map(({cards,bet,status})=>({cards,bet,status,total:blackjackValue(cards)})),
      canDouble:!hand.status&&hand.cards.length===2,
      canSplit:!player.hands&&!hand.status&&bjPair(hand),
      extraStake:hand.bet}
  })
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
      if(allReady()&&next.readyAt==null){
        const latest=Math.max(...next.players.filter(p=>solo||seats.some(s=>s.profile===p.id)).map(p=>p.betAt??now))
        next.readyAt=latest+finishBettingMs;changed=true
      }
      if(next.readyAt!=null&&next.readyAt<=now&&next.readyAt<next.endsAt){
        beginBlackjack(next,next.readyAt);changed=true
      }
    }
    changed=tickBlackjack(next,now)||changed
    if(action==='bet'&&oldPhase!=='settled'&&next?.phase==='settled'){
      error='Die Auszahlung ist abgeschlossen. Lege deinen Einsatz für die nächste Runde.'
    }else if(action==='bet'){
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
          player.betAt=now
          if(!current) next.players.push(player)
          wager={id:actor.id,seat:chair,amount,existing:Boolean(current)}
          next.readyAt=allReady()?Math.min(next.endsAt,now+finishBettingMs):null
          changed=true
        }
      }
    }else if(['hit','hold','double','split'].includes(action)){
      if(next?.phase!=='turn'||next.turn!==actor.id||input.roundId!==next.id) error='Du bist gerade nicht an der Reihe.'
      else if(input.version!==row.version) error='Der Tisch wurde gerade aktualisiert. Prüfe deinen Spielzug.'
      else if(next.players.find(p=>p.id===actor.id)?.seat!==input.chair) error='Setz dich wieder auf deinen Platz am Blackjack-Tisch.'
      else{
        const index=next.players.findIndex(p=>p.id===actor.id)
        const player=next.players[index]
        const hand=bjActive(player)
        const extra=action==='double'||action==='split'
        if(extra&&hand.cards.length!==2) error='Diese Aktion ist nur mit den ersten zwei Karten möglich.'
        else if(action==='split'&&(player.hands||!bjPair(hand))) error='Split ist einmal mit zwei Karten desselben Rangs möglich.'
        else{
          if(extra) wager={id:actor.id,seat:player.seat,amount:hand.bet,existing:true}
          if(action==='split'){
            const aces=hand.cards[0]%13===0
            player.hands=hand.cards.map(card=>({bet:hand.bet,cards:[card,next.shoe.pop()],status:null}))
            for(const part of player.hands){
              if(aces||blackjackValue(part.cards)===21) part.status='held'
            }
            player.bet+=wager.amount
            const first=player.hands.findIndex(part=>!part.status)
            player.activeHand=Math.max(0,first)
            if(first===-1) finishBlackjackHand(next,player,index,now)
            else next.endsAt=now+turnMs
          }else{
            if(action==='double'){
              hand.bet+=wager.amount
              if(player.hands) player.bet+=wager.amount
            }
            if(action==='hit'||action==='double'){
              hand.cards.push(next.shoe.pop())
              const total=blackjackValue(hand.cards)
              if(total>=21||action==='double') hand.status=total>21?'bust':'held'
            }else hand.status='held'
            if(hand.status) finishBlackjackHand(next,player,index,now)
          }
          changed=true
        }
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
        AND json_extract(p.state,'$.pendingSlot') IS NULL
        AND json_extract(p.state,'$.blackjackRoom') IS ?)`:''
    const args=wager?[wager.id,actor.room,actor.room,wager.seat,now-12000,wager.amount,wager.existing?room:null]:[]
    const commands=[stmt(`UPDATE blackjack_tables SET state=?,version=version+1,mutation=? WHERE room=? AND version=?${guard}`,JSON.stringify(next),revision,room,row.version,...args)]
    const committed='EXISTS (SELECT 1 FROM blackjack_tables WHERE room=? AND mutation=?)'
    if(wager) commands.push(stmt(`UPDATE profiles SET version=version+1,state=json_set(state,
      '$.chips',json_extract(state,'$.chips')-?,'$.blackjackRoom',?)
      WHERE id=? AND ${committed}`,wager.amount,room,wager.id,room,revision))
    if(next.phase==='settled'&&oldPhase!=='settled'){
      for(const player of next.players){
        const hand=bjActive(player)
        const result=JSON.stringify({game:'blackjack',tableRound:next.id,net:player.net,player:hand.cards,dealer:next.dealer,
          split:Boolean(player.hands),p:blackjackValue(hand.cards),d:blackjackValue(next.dealer),payout:player.payout,bet:player.bet,at:now})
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

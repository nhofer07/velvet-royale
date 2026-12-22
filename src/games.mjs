import {drinks,buffetMenu,nutritionAt,loungeOffers,revueDancers,barCutoff,barServiceStopped,barRefusal,roundMs,denominations,slotDenominations,blackjackDenominations,tableDenominations,feltFields,rouletteMultiplier,cabinetGames,cabinetGrid,cabinetWins,cabinetWinPayout,cloverFeaturePayout,cloverJackpotOdds,cloverPrizeKind,cloverPrizeValue,lockCloverGrid,cloverValueMultipliers,classicMultiplier,vaultAward,expandCabinetSymbol,wheelMs,reelMs,cabinetAnticipation,cabinetDelay} from '../public/effects.mjs'

export const newState = () => ({chips:1000, rounds:0, wins:0, resets:0, hand:null, pending:null, pendingSlot:null, freeVault:null, freeFairy:null, cloverFeature:null, last:null, nutrition:nutritionAt({})})
export const reds = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36])
export { roundMs }
export const roundNumber = () => Math.floor(Date.now()/roundMs)
const random = max => {
  const values = new Uint32Array(1)
  const limit = 2 ** 32 - (2 ** 32 % max)
  do { crypto.getRandomValues(values) } while (values[0] >= limit)
  return values[0] % max
}
export const token = (length = 32) => Array.from(crypto.getRandomValues(new Uint8Array(length)), b => b.toString(16).padStart(2,'0')).join('')
export const invite = () => Array.from({length:6}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[random(32)]).join('')
// Reject the incomplete final interval rather than favoring low numbers.
// A digest's words are consumed in order, preserving the prior result for
// every round whose first word was already inside the unbiased interval.
export function rouletteNumberFromDigest(bytes){
  const view=new DataView(bytes)
  const limit=2**32-(2**32%37)
  for(let offset=0;offset+4<=view.byteLength;offset+=4){
    const word=view.getUint32(offset)
    if(word<limit) return word%37
  }
  return null
}
export const wheel = async (secret, round) => {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign'])
  for(let retry=0;;retry++){
    const message=retry===0?String(round):`roulette-retry:${round}:${retry}`
    const bytes=await crypto.subtle.sign('HMAC',key,enc.encode(message))
    const number=rouletteNumberFromDigest(bytes)
    if(number!==null) return number
  }
}
const slots = ['◇','7','♛','♠','★','●']
export const shuffledDeck = () => {
  const cards = Array.from({length:52}, (_,i) => i)
  for (let i=51;i>0;i--) { const j=random(i+1); [cards[i],cards[j]]=[cards[j],cards[i]] }
  return cards
}
export const blackjackValue = cards => {
  let total=0, aces=0
  for (const card of cards) {
    const rank = card % 13 + 1
    total += rank === 1 ? 11 : Math.min(rank,10)
    if(rank === 1) aces++
  }
  while(total>21 && aces>0) { total-=10; aces-- }
  return total
}
const finish = (s, game, bet, payout, detail) => {
  s.chips+=payout
  s.rounds++
  if(payout>bet) s.wins++
  s.last = {game, net:payout-bet, payout, ...detail, at:Date.now()}
}
// The outcome is returned for the reel animation, but credit is persisted only after it stops.
function finishSlots(s,bet,payout,detail,credit=payout){
  const at=Date.now()
  const anticipation=cabinetAnticipation(detail.variant,detail.stops,detail.featureSpin||detail.variant==='fairy'&&detail.free)
  const reelsDuration=reelMs+cabinetDelay(4,anticipation)
  const expansionAt=detail.baseGrid?reelsDuration+560:null
  const duration=expansionAt==null?reelsDuration:expansionAt+680
  s.pendingSlot={payout:credit,until:at+duration}
  s.rounds++
  if(payout>bet) s.wins++
  s.last={game:'slots',net:payout-bet,payout,...detail,at,anticipation,duration,reelsDuration,expansionAt}
}
export function collectSlot(s,now=Date.now()){
  if(!s.pendingSlot||now<s.pendingSlot.until) return false
  s.chips+=s.pendingSlot.payout
  s.pendingSlot=null
  return true
}
const roulette = (s, bets, number) => {
  const color = number===0 ? 'zero' : reds.has(number) ? 'red' : 'black'
  const bet=bets.reduce((total,row)=>total+row.bet,0)
  const payout=bets.reduce((total,row)=>total+row.bet*rouletteMultiplier(row.choice,number),0)
  finish(s,'roulette',bet,payout,{number,color,bets})
}
export async function collect(s,resolved=false) {
  if(!s.pending || (s.pending.room?!resolved:s.pending.round>=roundNumber())) return false
  const {bet,choice,bets,round,secret} = s.pending
  roulette(s, bets??[{bet,choice}], await wheel(secret,round))
  if(s.pending.room) Object.assign(s.last,{tableRound:round,room:s.pending.room})
  s.pending=null
  return true
}
export function blackjackPayout(bet,player,dealer,allowNatural=true){
  const p=blackjackValue(player), d=blackjackValue(dealer)
  const natural=allowNatural&&p===21&&player.length===2
  const houseNatural=d===21&&dealer.length===2
  if(p>21 || houseNatural&&!natural) return 0
  if(natural&&!houseNatural) return bet*2.5
  if(d>21||p>d) return bet*2
  return p===d?bet:0
}
const settleHand = (s, stood) => {
  const h=s.hand
  if(stood && blackjackValue(h.player)<=21) while(blackjackValue(h.dealer)<17) h.dealer.push(h.deck.pop())
  const payout=blackjackPayout(h.bet,h.player,h.dealer)
  finish(s,'blackjack',h.bet,payout,{
    player:h.player,dealer:h.dealer,p:blackjackValue(h.player),d:blackjackValue(h.dealer),payout
  })
  s.hand=null
}
function serveDrink(state,drink,choice){
  const now=Date.now()
  const active=state.buzz?.until>now?state.buzz:null
  if(!drink||state.chips<drink.price) return 'Für dieses Getränk reichen die Chips nicht.'
  if(drink.strength&&barServiceStopped(active,now)) return barRefusal
  state.chips-=drink.price
  state.nutrition=nutritionAt(state,now)
  state.nutrition.hydration=Math.min(100,state.nutrition.hydration+(drink.hydration??22))
  if(drink.strength) state.buzz={level:Math.min(barCutoff,(active?.level??0)+drink.strength),
    until:now+Math.min(30000,(active?active.until-now:0)+drink.seconds*1000),choice}
}

export function gameAction(s, data, room) {
  const {action,bet,choice}=data
  collectSlot(s)
  if(s.pendingSlot) return 'Warte, bis die Walzen stehen.'
  if(action==='lounge'||action==='lounge-start'){
    const now=Date.now()
    const visit=s.lounge
    if(action==='lounge-start'){
      if(!visit||visit.started==null&&visit.expires<=now||visit.started!=null&&visit.until<=now)
        return 'Sprich eine Tänzerin an der Bühne an, um eine Loge zu buchen.'
      if(visit.started==null){
        visit.started=now
        // Honor older reservations at their original duration.
        visit.until=now+(loungeOffers[visit.offer]?.duration??32000)
      }
      return
    }
    const offer=Object.hasOwn(loungeOffers,choice)?loungeOffers[choice]:null
    if(!offer||!Number.isInteger(data.dancer)||!revueDancers[data.dancer]) return 'Wähle ein Angebot einer Tänzerin.'
    if(visit&&(visit.started==null?visit.expires:visit.until)>now) return 'Deine Loge ist bereits reserviert.'
    if(s.chips<offer.price) return 'Für dieses Angebot reichen die Chips nicht.'
    s.chips-=offer.price
    s.lounge={offer:choice,dancer:data.dancer,expires:now+5*60*1000,started:null,until:null}
    return
  }
  if(action==='buffet'){
    const dish=Object.hasOwn(buffetMenu,choice)?buffetMenu[choice]:null
    if(!dish) return 'Wähle etwas vom Buffet.'
    if(!dish.food) return serveDrink(s,dish,choice)
    if(s.chips<dish.price) return 'Für diese Bestellung reichen die Chips nicht.'
    const vitals=nutritionAt(s)
    const fullness=vitals.food+dish.food
    vitals.body=Math.min(1,vitals.body+Math.max(0,fullness-100)/130)
    vitals.food=Math.min(100,fullness)
    s.chips-=dish.price
    s.nutrition=vitals
    return
  }
  if(action==='drink'){
    return serveDrink(s,Object.hasOwn(drinks,choice)?drinks[choice]:null,choice)
  }
  if(action==='reset') {
    if(s.chips>=10 || s.hand || s.pending || s.blackjackRoom || s.pendingSlot || s.freeVault?.remaining || s.freeFairy?.remaining || s.cloverFeature?.respins || s.cloverFeature?.remaining) return 'Neustart ist möglich, wenn kein Mindesteinsatz mehr verfügbar ist.'
    s.chips=1000
    s.resets++
    s.last=null
    s.buzz=null
    s.nutrition=nutritionAt({})
    return
  }
  if(action==='hit'||action==='stand') {
    if(!s.hand) return 'Starte zuerst eine Hand.'
    if(action==='hit') {
      s.hand.player.push(s.hand.deck.pop())
      const p=blackjackValue(s.hand.player)
      if(p>=21) settleHand(s,p===21)
    } else settleHand(s,true)
    return
  }
  if(action==='roulette') {
    const now=Date.now(), opened=roundNumber()*roundMs
    if(room && room.created<opened && now<opened+wheelMs) return 'Setzschluss. Warte, bis die Kugel liegt.'
    const wagers=Array.isArray(data.bets)?data.bets:[{bet,choice}]
    const round=roundNumber()
    const active=s.pending
    if(s.hand || active && (!room || !data.add || active.round!==round || active.secret!==room.secret))
      return 'Schließe zuerst deine aktive Runde ab.'
    const previous=active?(active.bets??[{choice:active.choice,bet:active.bet}]):[]
    if(!wagers.length || previous.length+wagers.length>16 ||
      wagers.some(b=>!b||!tableDenominations.includes(b.bet)||!Object.hasOwn(feltFields,b.choice)))
      return 'Wähle ein freies Wettfeld und einen gültigen Chip.'
    const price=wagers.reduce((total,b)=>total+b.bet,0)
    if(price>s.chips) return 'Dieser Einsatz ist nicht verfügbar.'
    const bets=previous.concat(wagers.map(w=>({choice:w.choice,bet:w.bet})))
    s.chips-=price
    if(room) s.pending={round,bet:(active?.bet??0)+price,choice:bets[0].choice,bets,secret:room.secret}
    else roulette(s,bets,random(37))
    return
  }
  if(!['slots','blackjack'].includes(action)) return 'Unbekanntes Spiel.'
  if(s.hand || s.pending || s.blackjackRoom) return 'Schließe zuerst deine aktive Runde ab.'
  if(action==='slots'&&data.variant!==undefined){
    const variant=data.variant
    if(!Object.hasOwn(cabinetGames,variant)) return 'Dieses Spiel gibt es am Automaten nicht.'
    if(variant==='clover'&&s.cloverFeature&&!Number.isInteger(s.cloverFeature.respins)) s.cloverFeature=null
    const bonus=variant==='vault'?s.freeVault:variant==='fairy'?s.freeFairy:variant==='clover'?s.cloverFeature:null
    const free=variant==='vault'||variant==='fairy'?Boolean(bonus?.remaining>0):
      variant==='clover'?Boolean((s.cloverFeature?.respins??s.cloverFeature?.remaining)>0):false
    const stake=free?bonus.bet:bet
    if(!slotDenominations.includes(stake)||!free&&stake>s.chips) return 'Dieser Einsatz ist nicht verfügbar.'
    if(!free) s.chips-=stake
    const stops=Array.from({length:5},()=>random(cabinetGames[variant].symbols.length))
    const baseGrid=cabinetGrid(variant,stops)
    let grid=baseGrid
    const clovers=variant==='clover'?grid.flat().filter(symbol=>symbol==='☘').length:0
    const awarded=variant==='vault'?vaultAward(grid):0
    let freeSymbol,expanded=[]
    if(free&&variant==='vault'){
      const options=[...new Set(cabinetGames.vault.symbols.filter(symbol=>symbol!=='✧'))]
      freeSymbol=bonus.symbol??options[random(options.length)]
      bonus.symbol=freeSymbol
      const expandedGrid=expandCabinetSymbol(grid,freeSymbol,cabinetGames.vault.topSymbols.includes(freeSymbol)?2:3)
      grid=expandedGrid.grid
      expanded=expandedGrid.expanded
    }
    if(variant==='fairy'){
      const spec=cabinetGames.fairy
      const previousWilds=free?bonus.columns??[]:[]
      if(free){
        expanded=grid[0].flatMap((_,column)=>previousWilds.includes(column)||grid.some(row=>row[column]===spec.wild)?[column]:[])
        grid=grid.map(row=>row.map((symbol,column)=>expanded.includes(column)?spec.wild:symbol))
      }
      const wins=cabinetWins(variant,grid)
      const payout=cabinetWinPayout(variant,stake,wins)
      const awarded=!free&&baseGrid.flat().filter(symbol=>symbol===spec.scatter).length>=3?spec.freeGames:0
      let freeTotal=null,credit=payout
      if(free){
        bonus.columns=expanded
        bonus.won=(bonus.won??0)+payout
        bonus.deferred=(bonus.deferred??0)+payout
        credit=0
        if(--bonus.remaining===0){
          freeTotal=bonus.won
          credit=bonus.deferred
          s.freeFairy=null
        }
      }else if(awarded){
        s.freeFairy={bet:stake,remaining:awarded,columns:[],won:0}
      }
      finishSlots(s,free?0:stake,payout,{variant,stops,grid,reels:grid[1],wins,bet:stake,free,awarded,
        expanded,previousWilds,freeSpinsRemaining:s.freeFairy?.remaining??0,freeTotal},credit)
      return
    }
    if(variant==='clover'&&free&&Number.isInteger(bonus.respins)){
      const previousValues=bonus.values??{}
      const previousKinds=bonus.kinds??{}
      const newCount=grid.flat().filter((symbol,index)=>symbol==='☘'&&!Object.hasOwn(previousValues,index)).length
      const prizes=Array.from({length:newCount},()=>{
        const kind=cloverPrizeKind(random(cloverJackpotOdds.scale))
        return {kind,value:cloverPrizeValue(kind,stake,cloverValueMultipliers[random(cloverValueMultipliers.length)])}
      })
      const locked=lockCloverGrid(grid,previousValues,prizes,previousKinds)
      bonus.values=locked.values
      bonus.kinds=locked.kinds
      bonus.spinsPlayed++
      bonus.respins=locked.newLocks.length?cabinetGames.clover.lockRespins:bonus.respins-1
      const lockedCount=Object.keys(locked.values).length
      const fullBoard=lockedCount===15
      const featureComplete=bonus.respins===0||fullBoard
      const redCount=Object.values(locked.kinds).filter(kind=>kind==='red').length
      const grandAwarded=Boolean(bonus.grandAwarded||redCount>=3)
      const grandWon=featureComplete&&grandAwarded&&!bonus.grandPaid
      const featureTotal=cloverFeaturePayout(locked.values,fullBoard,grandAwarded)
      bonus.grandAwarded=grandAwarded
      bonus.grandPaid=grandAwarded
      if(featureComplete) s.cloverFeature=null
      else s.cloverFeature=bonus
      finishSlots(s,0,featureComplete?featureTotal:0,{variant,stops,grid:locked.grid,reels:locked.grid[1],wins:[],bet:stake,featureSpin:true,
        cloverValues:locked.values,cloverKinds:locked.kinds,cloverLockedBefore:previousValues,cloverKindsBefore:previousKinds,cloverNewLocks:locked.newLocks,
        lockedCount,respinsRemaining:featureComplete?0:bonus.respins,featureTotal,featureValueSum:Object.values(locked.values).reduce((sum,value)=>sum+value,0),
        fullBoard,grandAwarded,grandWon,featureBet:stake,featureComplete})
      return
    }
    const wins=cabinetWins(variant,grid,free&&variant==='vault'?freeSymbol:undefined,baseGrid)
    const linePayout=cabinetWinPayout(variant,stake,wins)
    if(variant==='vault'){
      let freeTotal=null,credit=linePayout
      if(free){
        bonus.remaining--
        bonus.won=(bonus.won??0)+linePayout
        // Pre-update bonuses already credited their previous wins.
        bonus.deferred=(bonus.deferred??0)+linePayout
        credit=0
        if(awarded) bonus.remaining=Math.min(12,bonus.remaining+awarded)
        if(bonus.remaining===0){
          freeTotal=bonus.won
          credit=bonus.deferred
          s.freeVault=null
        }else s.freeVault=bonus
      }else if(awarded){
        const options=[...new Set(cabinetGames.vault.symbols.filter(symbol=>symbol!=='✧'))]
        s.freeVault={bet:stake,remaining:awarded,symbol:options[random(options.length)],won:0}
      }
      finishSlots(s,free?0:stake,linePayout,{variant,stops,grid,reels:grid[1],wins,bet:stake,awarded,free,freeSymbol,
        expanded,...(expanded.length?{baseGrid}:{}),freeSpinsRemaining:s.freeVault?.remaining??0,freeTotal},credit)
    }else if(variant==='clover'){
      const featureStarted=clovers>=cabinetGames.clover.lockTrigger
      let cloverValues={},cloverKinds={},grandAwarded=false,grandWon=false
      if(featureStarted){
        const prizes=Array.from({length:clovers},()=>{
          const kind=cloverPrizeKind(random(cloverJackpotOdds.scale))
          return {kind,value:cloverPrizeValue(kind,stake,cloverValueMultipliers[random(cloverValueMultipliers.length)])}
        })
        const locked=lockCloverGrid(grid,{},prizes)
        grid=locked.grid;cloverValues=locked.values;cloverKinds=locked.kinds
        grandAwarded=Object.values(cloverKinds).filter(kind=>kind==='red').length>=3
        s.cloverFeature={bet:stake,values:cloverValues,kinds:cloverKinds,grandAwarded,respins:cabinetGames.clover.lockRespins,spinsPlayed:0}
      }
      finishSlots(s,stake,linePayout,{variant,stops,grid,reels:grid[1],wins,bet:stake,featureBet:stake,featureStarted,clovers,
        cloverValues,cloverKinds,grandAwarded,grandWon,featureTotal:featureStarted?undefined:0,
        lockedCount:Object.keys(cloverValues).length,respinsRemaining:featureStarted?cabinetGames.clover.lockRespins:0})
    }else finishSlots(s,stake,linePayout,{variant,stops,grid,reels:grid[1],wins,free:false})
    return
  }
  if(!(action==='blackjack'?blackjackDenominations:action==='slots'?slotDenominations:denominations).includes(bet) || bet>s.chips) return 'Dieser Einsatz ist nicht verfügbar.'
  s.chips-=bet
  if(action==='slots') {
    const reels=[slots[random(6)],slots[random(6)],slots[random(6)]]
    const multiplier=classicMultiplier(reels)
    finishSlots(s,bet,bet*multiplier,{reels})
  } else {
    const cards=shuffledDeck()
    s.hand={bet, deck:cards, player:[cards.pop(),cards.pop()],dealer:[cards.pop(),cards.pop()]}
    if(blackjackValue(s.hand.player)===21 || blackjackValue(s.hand.dealer)===21) settleHand(s,false)
  }
}
export const visibleState = s => ({
  ...s,
  hand:s.hand && {bet:s.hand.bet,player:s.hand.player,p:blackjackValue(s.hand.player),dealer:[s.hand.dealer[0]]},
  pending:s.pending && {room:s.pending.room,round:s.pending.round,bet:s.pending.bet,choice:s.pending.choice,bets:s.pending.bets}
})

import {drinks,buffetMenu,nutritionAt,loungeOffers,revueDancers,barCutoff,barServiceStopped,barRefusal,roundMs,denominations,blackjackDenominations,tableDenominations,feltFields,rouletteMultiplier,cabinetGames,cabinetGrid,cabinetWins,classicMultiplier,vaultAward,expandCabinetSymbol,wheelMs,reelMs} from '../public/effects.mjs'

export const newState = () => ({chips:1000, rounds:0, wins:0, resets:0, hand:null, pending:null, pendingSlot:null, freeVault:null, cloverFeature:null, last:null, nutrition:nutritionAt({})})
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
function finishSlots(s,bet,payout,detail){
  const at=Date.now()
  s.pendingSlot={payout,until:at+reelMs}
  s.rounds++
  if(payout>bet) s.wins++
  s.last={game:'slots',net:payout-bet,payout,...detail,at}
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
    if(s.chips>=10 || s.hand || s.pending || s.blackjackRoom || s.pendingSlot || s.freeVault?.remaining || s.cloverFeature?.remaining) return 'Neustart ist möglich, wenn kein Mindesteinsatz mehr verfügbar ist.'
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
    const bonus=variant==='vault'?s.freeVault:variant==='clover'?s.cloverFeature:null
    const free=Boolean(bonus?.remaining>0)
    const stake=free?bonus.bet:bet
    if(!denominations.includes(stake)||!free&&stake>s.chips) return 'Dieser Einsatz ist nicht verfügbar.'
    if(!free) s.chips-=stake
    const stops=Array.from({length:5},()=>random(cabinetGames[variant].symbols.length))
    let grid=cabinetGrid(variant,stops)
    const clovers=variant==='clover'?grid.flat().filter(symbol=>symbol==='☘').length:0
    const awarded=variant==='vault'?vaultAward(grid):0
    let freeSymbol,expanded=[]
    if(free&&variant==='vault'){
      const options=[...new Set(cabinetGames.vault.symbols.filter(symbol=>symbol!=='✧'))]
      freeSymbol=bonus.symbol??options[random(options.length)]
      bonus.symbol=freeSymbol
      const expandedGrid=expandCabinetSymbol(grid,freeSymbol)
      grid=expandedGrid.grid
      expanded=expandedGrid.expanded
    }
    const wins=cabinetWins(variant,grid)
    const multiplier=wins.reduce((total,win)=>total+win.multiplier,0)
    const linePayout=Math.round(stake*multiplier*2)/2
    if(variant==='vault'){
      let freeTotal=null
      if(free){
        bonus.remaining--
        bonus.won=(bonus.won??0)+linePayout
        if(awarded) bonus.remaining=Math.min(12,bonus.remaining+awarded)
        if(bonus.remaining===0){
          freeTotal=bonus.won
          s.freeVault=null
        }else s.freeVault=bonus
      }else if(awarded){
        const options=[...new Set(cabinetGames.vault.symbols.filter(symbol=>symbol!=='✧'))]
        s.freeVault={bet:stake,remaining:awarded,symbol:options[random(options.length)],won:0}
      }
      finishSlots(s,free?0:stake,linePayout,{variant,stops,grid,reels:grid[1],wins,awarded,free,freeSymbol,
        expanded,freeSpinsRemaining:s.freeVault?.remaining??0,freeTotal})
    }else if(variant==='clover'){
      if(free){
        const feature=bonus
        const featurePayout=Array.from({length:clovers},()=>stake*(4+random(5))/10).reduce((total,value)=>total+value,0)
        feature.collected+=clovers
        feature.payout+=featurePayout
        feature.linesWon=(feature.linesWon??0)+linePayout
        feature.spinsPlayed++
        feature.remaining=Math.min(12,feature.remaining-1+Math.min(clovers,3))
        const featureComplete=feature.remaining===0||feature.spinsPlayed>=20
        const featureTotal=feature.payout+feature.linesWon
        if(featureComplete) s.cloverFeature=null
        else s.cloverFeature=feature
        finishSlots(s,0,linePayout+(featureComplete?feature.payout:0),{variant,stops,grid,reels:grid[1],wins,free:true,
          featureHits:feature.collected,featureRemaining:s.cloverFeature?.remaining??0,
          featureTotal,featureComplete})
      }else{
        const featureStarted=clovers>=4
        if(featureStarted) s.cloverFeature={bet:stake,remaining:5,collected:0,payout:0,spinsPlayed:0}
        finishSlots(s,stake,linePayout,{variant,stops,grid,reels:grid[1],wins,featureStarted,clovers})
      }
    }else finishSlots(s,stake,linePayout,{variant,stops,grid,reels:grid[1],wins,free:false})
    return
  }
  if(!(action==='blackjack'?blackjackDenominations:denominations).includes(bet) || bet>s.chips) return 'Dieser Einsatz ist nicht verfügbar.'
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

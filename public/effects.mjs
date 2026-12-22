export const symbols=['◇','7','♛','♠','★','●']
export const pockets=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26]
export const redNumbers=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36])
export const roundMs=18000
export const wheelMs=4800
export const reelMs=1880
export const tau=Math.PI*2
export const cardRanks=['A','2','3','4','5','6','7','8','9','10','B','D','K']
export const cardSuits=['♠','♥','♣','♦']
export function cardTotal(cards){
  let total=0, aces=0
  for(const card of cards){
    if(card===null) continue
    const rank=card%13+1
    total+=rank===1?11:Math.min(rank,10)
    if(rank===1) aces++
  }
  while(total>21&&aces>0){total-=10;aces--}
  return total
}
export const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n))
export const mix=(a,b,t)=>a+(b-a)*t
export const mod=(a,b)=>((a%b)+b)%b
const ease=t=>1-(1-t)**3

export function roulettePose(ms,number){
  const progress=clamp((ms-375)/(wheelMs-375))
  const rotorEnd=tau*2.7
  const rotor=rotorEnd*(1-(1-progress)**1.66)
  const pocket=pockets.indexOf(number)/pockets.length*tau
  const landing=clamp((progress-.64)/.36)
  const ballEnd=mod(rotorEnd+pocket,tau)-tau*7
  return {
    rotor,
    ball:mix(0,ballEnd,1-(1-progress)**2.08)+Math.sin(landing*5*Math.PI)*(1-landing)*.12,
    radius:mix(.938,.733,ease(landing)),
    bounce:Math.abs(Math.sin(landing*5*Math.PI))*(1-landing)*.045
  }
}

export function reelStop(lane){
  return 1380+lane*250
}
export function reelStep(ms,lane,from,to,size=symbols.length){
  const start=lane*70
  const progress=clamp((ms-start)/(reelStop(lane)-start))
  const steps=24+lane*6+mod(to-from,size)
  return from+steps*(1-(1-progress)**2)
}

export const barLayout={x:-7.65,z:6.08,yaw:Math.PI}

export const buffetLayout={x:-2.75,z:6.48}
export const buffetMenu={
  salad:{name:'Salat',price:30,food:24},
  sandwich:{name:'Sandwich',price:50,food:34},
  pasta:{name:'Pasta',price:75,food:43},
  cake:{name:'Schokotorte',price:45,food:29},
  beer:{name:'Bier',price:15,strength:1,seconds:10},
  wine:{name:'Rotwein',price:35,strength:1.55,seconds:14}
}
export const bodyShapeOf=state=>clamp(Number(state.nutrition?.body)||0)

export function nutritionAt(state,now=Date.now()){
  const saved=state.nutrition
  const minutes=Math.max(0,now-(saved?.at??now))/60000
  return {
    food:Math.max(0,(saved?.food??55)-minutes*3),
    hydration:Math.max(0,(saved?.hydration??70)-minutes*4),
    body:bodyShapeOf(state),at:now
  }
}

export const loungeLayout={x:9.38,z:5.88,entrance:1.55}
export const revueDancers=[
  {name:'Mila',model:'amber',color:0xc65a8a},
  {name:'Juna',model:'jade',color:0x268b86},
  {name:'Liv',model:'rose',color:0xba8641}
]
export const loungeOffers={
  dance:{label:'Privater Tanz',price:250,duration:26000},
  company:{label:'Spezielle Dienste',price:350,duration:32000}
}

export const slotLayout=[
  {x:-7.87,z:-1.5,offset:-.07,kind:'classic'},
  {x:-6.15,z:-1.5,offset:-.34,kind:'classic'},
  {x:-4.43,z:-1.5,offset:-.07,kind:'select'},
  {x:-9.59,z:-1.5,offset:.20,kind:'clover'},
  {x:-4.43,z:-5.26,offset:0,kind:'select',rear:true},
  {x:-9.59,z:-5.26,offset:0,kind:'clover',rear:true},
  {x:-6.15,z:-5.26,offset:0,kind:'select',rear:true},
  {x:-7.87,z:-5.26,offset:0,kind:'clover',rear:true}
]

export const seats=Object.fromEntries(
  [
    ['slots',slotLayout.map(spot=>spot.x),slotLayout.map(spot=>spot.z)],
    ['roulette',[-1.18,0,1.18],[-2.43,-2.43,-2.43]],
    ['blackjack',[4.80,6.23,7.66],[-.81,-.63,-.81]],
    ['bar',[-1.37,0,1.37].map(x=>barLayout.x+x),Array(3).fill(barLayout.z-1.07)],
    ['lounge',[loungeLayout.x],[loungeLayout.z-1.48]],
    ['buffet',[buffetLayout.x-.95,buffetLayout.x,buffetLayout.x+.95],Array(3).fill(buffetLayout.z-1.11)]
  ].flatMap(([game,xs,zs])=>xs.map((x,index)=>[
    game+'-'+index,{game,x,z:zs[index],approach:zs[index]+(['bar','lounge','buffet'].includes(game)?-.83:game==='slots'&&slotLayout[index].rear?-.72:.83),
      ...(game==='slots'?{cabinet:slotLayout[index].kind,rear:slotLayout[index].rear===true}:{})}
  ]))
)

export const drinks={
  water:{name:'Wasser',price:5,hydration:50},
  beer:{name:'Bier',price:15,strength:1,seconds:10},
  spritz:{name:'Velvet Spritz',price:30,strength:1.55,seconds:16},
  whiskey:{name:'Royal Whiskey',price:45,strength:2.2,seconds:21}
}

export const barCutoff=3
export function alcoholLevel(buzz,now=Date.now()){
  const left=(buzz?.until??0)-now
  return left>0?clamp(buzz.level/barCutoff)*clamp(left/4800):0
}
export const barRefusal='Der Barkeeper sagt: Für dich gibt’s vorerst nichts mehr.'
export const barServiceStopped=(buzz,time)=>Boolean(buzz?.until>time&&buzz.level>=barCutoff)

export const denominations=[10,25,50,100,250]
export const tableDenominations=[...denominations,500,1000,2500,5000,10000]
export const slotDenominations=tableDenominations
export const blackjackDenominations=tableDenominations
export const rouletteBetLimit=128
export const feltFields={
  zero:{label:'0',kind:'zero',multiplier:36},
  red:{label:'ROT',kind:'red',multiplier:2},
  black:{label:'SCHWARZ',kind:'black',multiplier:2},
  low:{label:'1–18',kind:'green',multiplier:2},
  high:{label:'19–36',kind:'green',multiplier:2},
  even:{label:'GERADE',kind:'green',multiplier:2},
  odd:{label:'UNGERADE',kind:'green',multiplier:2}
}
for(let n=1;n<37;n++) feltFields['n:'+n]={label:String(n),kind:redNumbers.has(n)?'red':'black',multiplier:36}
for(let n=1;n<=3;n++){
  feltFields['dozen:'+n]={label:n+'. DUTZEND',kind:'green',multiplier:3}
  feltFields['column:'+n]={label:'2:1',kind:'green',multiplier:3}
}
export function rouletteMultiplier(field,number){
  if(number===0) return field==='zero'?36:0
  if(field==='zero') return 0
  if(field==='red'||field==='black') return redNumbers.has(number)===(field==='red')?2:0
  if(field==='low'||field==='high') return (number<=18)===(field==='low')?2:0
  if(field==='even'||field==='odd') return (number%2===0)===(field==='even')?2:0
  if(field.startsWith('n:')) return +field.slice(2)===number?36:0
  if(field.startsWith('dozen:')) return Math.ceil(number/12)===+field.slice(6)?3:0
  if(field.startsWith('column:')) return ((number-1)%3)+1===+field.slice(7)?3:0
  return 0
}

export function classicMultiplier(reels){
  if(reels[0]===reels[1]&&reels[1]===reels[2]) return reels[0]==='7'?25:12
  return reels[0]===reels[1]||reels[1]===reels[2]?2:0
}
export function vaultAward(grid){return grid.flat().filter(symbol=>symbol==='✧').length>=3?10:0}
export const cloverSymbols=['☘','✦','◈','♥','7','✿','◇','✦','◈','♥','7','✿','◇','✦','◈','♥','☘']
export const cloverValueMultipliers=[.2,.5,1,1.5,3.5]
export const cloverJackpotOdds={scale:1_000_000,major:1,minor:50,mini:1000,red:200}
export const cloverJackpotChips={grand:500000,major:50000,minor:25000,mini:5000}
export const cloverPrizeColors={cash:'#66e58b',mini:'#ffcf69',minor:'#58a7ff',major:'#bd8bff',red:'#ff596b'}
export const defaultCabinetGame='vault'
export const cabinetSelection=['vault','fairy','reef','citadel','midnight','neon']
export const bookPaylines=[
  [1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],
  [0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[0,1,1,1,2]
]
export const cabinetGames={
  vault:{
    details:["Drei ✧ starten zehn Freispiele.","Das gewählte Bonussymbol füllt seine Walzen.","Es kann auch auf nicht benachbarten Walzen auszahlen."],
    title:'Sternengruft', mark:'✷', tone:'#ffd78e', backdrop:'#33233d',
    label:'10 Linien · Freispiele', lines:10, topSymbols:['☾','✷','◈','⌬'],
    twoPayouts:[5,30,100,750], payouts:[5,25,100],
    symbolPayouts:{'⌬':[10,100,1000,5000],'✷':[5,40,400,2000],'✦':[5,40,150],'✶':[5,40,150]},
    references:['⌬ Schatzsucher · ✷ Mumie · ◈ Statue · ☾ Skarabäus','✦ / △ / ✶ / ◇ / ⬠ Kartenränge · ✧ Buch (Wild und Scatter)'],
    wild:'✧', scatter:'✧',scatterPay:[2,20,200],
    symbolColors:{'☾':'#f3d16f','✷':'#ff9369','◈':'#72d6ff','⌬':'#bc91ff','✦':'#ff8fd0','△':'#9af0cb','✶':'#ecd897','◇':'#b1cef0','⬠':'#eea8ad','✧':'#fff3b0'},
    symbols:['☾','✦','△','◇','✷','✶','⬠','✦','◈','△','◇','✶','⌬','⬠','✦','△','◇','✶','⬠','✧'],
    rules:['Hohe Symbole zahlen ab 2 gleichen auf einer Gewinnlinie','Niedrige Symbole zahlen ab 3 gleichen von links','3+ ✧ geben 10 Freispiele mit zufällig gewähltem Bonussymbol','Das Bonussymbol expandiert auf ganze Walzen und zahlt auf gespielten Linien in beliebiger Position']
  },
  fairy:{
    details:["Drei ❁ starten acht Freispiele.","In Freispielen füllen Wilds ihre ganze Walze.","Die Walze bleibt bis zum Ende der Freispiele wild."],
    title:'Fairy House', mark:'❂', tone:'#b9e8ff', backdrop:'#24234e',
    label:'10 Linien · Haftende Wilds', lines:10, wild:'❂', scatter:'❁',
    freeGames:8, payouts:[5,6,19], symbolPayouts:{'♢':[5,12,35],'☾':[5,9,24],'♧':[5,11,30],'❀':[5,10,42]},
    references:['☾ Hufeisen · ♧ Kleeblatt · ♢ Zaubertrank','❂ Fee (Wild) · ❁ Marienkäfer (Freispiele)'],
    symbols:['♢','☾','♧','❂','♢','✿','☾','❁','♧','♢','❀','☾','✿','♧','♢','❀'],
    symbolColors:{'❂':'#fff0ae','❁':'#ffc4e3','♢':'#a7c7ff','☾':'#f8dd9a','♧':'#a8eebc','✿':'#ffc3fb','❀':'#aaeefa'},
    rules:['3+ ❁ starten 8 Freispiele.','❂ ersetzt normale Symbole auf Walze 2–4.','Im Bonus füllt ❂ die ganze Walze und bleibt bis zum Ende haften.','Je Linie zählt die beste Kombination ab drei Symbolen.','3 / 4 / 5 gleiche: 5 / 6 / 19× Linieneinsatz.','♢ zahlt 5 / 12 / 35× Linieneinsatz.','❀ zahlt 5 / 10 / 42× Linieneinsatz.']
  },
  reef:{
    details:["Ab vier gleichen Symbolen zahlt eine Gruppe.","Zeichen müssen waagerecht oder senkrecht verbunden sein."],
    title:'Nebelriff', mark:'❋', tone:'#83efdf', backdrop:'#12444b',
    label:'Gruppen ab 4 Symbolen', clusterPays:[1.9,4,7,12,20],
    symbols:['❋','◉','◉','❖','∿','◬','◆','∿'],
    rules:['4+ gleiche, seitlich verbundene Zeichen','4 / 5 / 6 Zeichen: 1,9× / 4× / 7×','7–8 Zeichen: 12× · ab 9 Zeichen: 20×']
  },
  polar:{
    details:["Blitze ersetzen passende Symbole.","Zwei Blitze in einer Gewinnfolge verdoppeln die Auszahlung."],
    title:'Polarstation', mark:'ϟ', tone:'#a9c7ff', backdrop:'#22395e',
    label:'3 Linien · Blitz-Wild', payouts:[2.2,5,14],
    symbols:['✻','ϟ','◈','◉','⛰','⊕','❅','◇','◌','⌁'],
    rules:['3 / 4 / 5 gleiche ab links: 2,2× / 5× / 14×','ϟ ersetzt andere Zeichen','2+ Blitze in einer Gewinnfolge: doppelt']
  },
  orchard:{
    details:["Die drei waagerechten Reihen sind die Gewinnlinien.","Ein Rubin verdoppelt seinen eigenen Liniengewinn."],
    title:'Rubinernte', mark:'◆', tone:'#ff8a86', backdrop:'#451f32',
    label:'3 Linien · Rubin zahlt doppelt', lines:3, double:'◆', payouts:[2.5,7,22],
    symbols:['♣','●','♥','♣','◆','✿','●','♣','♥'],
    rules:['3 / 4 / 5 gleiche ab links: 2,5× / 7× / 22×','◆ verdoppelt seinen Liniengewinn','Gewinne auf allen drei waagerechten Linien']
  },
  midnight:{
    details:["Ab drei Fahrkarten gibt es einen Scatter-Gewinn.","Die Position der Fahrkarten spielt dabei keine Rolle."],
    title:'Mitternachtsexpress', mark:'◒', tone:'#ffbd7d', backdrop:'#392639',
    label:'5 Linien · Fahrkarten-Scatter', payouts:[2.3,5.7,13.7], scatter:'▣', scatterPay:[4.5,11,27],
    symbols:['♠','◒','♣','◈','◒','▣','♠','♣','✸','◒','♠','◈','♣','✸','◒','♠','♣'],
    rules:['3 / 4 / 5 gleiche ab links: 2,3× / 5,7× / 13,7×','3 / 4 / 5+ ▣ auf dem ganzen Feld: 4,5× / 11× / 27×','Fahrkarten zahlen als Scatter']
  },
  citadel:{
    details:["Es gibt bis zu 243 Gewinnwege.","Jede passende Kombination von links zählt einzeln.","Das Portal ersetzt passende Symbole."],
    title:'Jadezitadelle', mark:'♜', tone:'#8ee8ac', backdrop:'#183a36',
    label:'243 Gewinnwege · Portal-Wild', ways:true, wild:'✥', payouts:[1,3,7],
    symbols:['♜','♣','◈','△','♠','✥','❖','♥','⬢','◇','⊕','◆','✿','⌬','☀','⌁','✦','◒','♢','☾'],
    rules:['Gleiche Zeichen auf 3+ benachbarten Walzen von links','Jede Kombination zählt · 1× / 3× / 7× je Gewinnweg','✥ ersetzt normale Symbole']
  },
  neon:{
    details:["Das Neon-Wild ersetzt passende Symbole.","Zwei Wilds in einer Gewinnfolge verdoppeln die Auszahlung."],
    title:'Neonnacht', mark:'✸', tone:'#f99cdd', backdrop:'#2c2049',
    label:'5 Linien · Neon-Wild', wild:'✸', doubleWild:true, payouts:[1.7,4.1,10.7],
    symbols:['♥','◈','⌁','✦','♠','7','⌁','✸','♠','◈','♥','☾','♠','✦','7','⌁'],
    rules:['3 / 4 / 5 gleiche ab links: 1,7× / 4,1× / 10,7×','✸ ersetzt normale Symbole','2+ Wilds in einer Gewinnfolge: doppelte Auszahlung']
  },
  solar:{
    details:["Drei oder mehr Sonnen zahlen auf dem ganzen Feld.","Fünf Sonnen bringen die höchste Scatter-Auszahlung."],
    title:'Sonnenarchiv', mark:'☀', tone:'#ffcb72', backdrop:'#422b26',
    label:'Sonnen-Scatter · 5 Linien', payouts:[3.4,6.7,18.5], scatter:'☀', scatterPay:[5,13.4,33.6],
    symbols:['◈','⌬','♢','△','✦','☀','⌬','♢','◈','✧','△','♢','⌬','✦','◈','♢','⌬','△'],
    rules:['3 / 4 / 5 gleiche ab links: 3,4× / 6,7× / 18,5×','3 / 4 / 5+ ☀ irgendwo: 5× / 13,4× / 33,6×','Sonnen zahlen als Scatter']
  },
  forge:{
    details:["Ab fünf gleichen Symbolen zahlt eine Gruppe.","Waagerecht oder senkrecht verbunden zählt jedes Feld."],
    title:'Kobaltwerk', mark:'⬢', tone:'#88c8ff', backdrop:'#1d304b',
    label:'Gruppen ab 5 Symbolen', cluster:5, clusterPays:[0,8,13,23,38],
    symbols:['⬢','⬢','⬡','◈','◈','△','◉','⌬','△','⬢','✦','◉','◈','△'],
    rules:['5+ gleiche Symbole, seitlich verbunden','5 / 6 / 7–8 Zeichen: 8× / 13× / 23×','Ab 9 Zeichen: 38×']

  },
  clover:{
    details:["Fünf Kleeblätter starten Lock & Win.","Neue Kleeblätter bleiben liegen und füllen die Respins auf.","Bei einem vollen Feld verdoppelt sich die gesammelte Summe."],
    title:'Kleeblatt-Labor', mark:'☘', tone:'#a5edb5', backdrop:'#173c2c',
    label:'10 Linien · Lock & Win', dedicated:true, scatter:'☘',
    lockTrigger:5, lockRespins:3,
    lines:10, topSymbols:['♥','7'], twoPayouts:[5,20,100,1500], symbolPayouts:{'♥':[2,10,20,36],'◈':[15,50,250],'✿':[15,50,250],'✦':[10,25,100]},
    references:['7 Sieben · ✦ Glocke · ◈ Trauben · ✿ Melone · ◇ Pflaume','☘ Lock-&-Win-Kleeblatt · ♥ eigene Gewinnfigur'],
    symbolColors:{'☘':'#66e58b','✦':'#ffd166','◈':'#58a7ff','♥':'#ff6b81','7':'#f8f6ff','✿':'#e884ff','◇':'#f4bd62'},
    payouts:[10,15,50],
    symbols:cloverSymbols,
    rules:['Hohe Symbole zahlen ab 2 gleichen auf einer Gewinnlinie','Zwei Herzen zahlen 2× Linieneinsatz','Niedrige Symbole zahlen ab 3 gleichen von links','5+ Kleeblätter starten Lock & Win mit 3 Respins; neue Treffer setzen sie zurück','Unter 5 gibt es weder Kleeblattwerte noch eine Jackpot-Auszahlung','Wert-Kleeblätter werden nur im Feature gesammelt; bei 15 verdoppelt sich die Summe']
  }
}

export function expandCabinetSymbol(grid,symbol,minimum=1){
  const expanded=grid[0].flatMap((_,column)=>grid.some(row=>row[column]===symbol)?[column]:[])
  if(expanded.length<minimum) return {grid,expanded:[]}
  return {
    grid:grid.map(row=>row.map((value,column)=>expanded.includes(column)?symbol:value)),
    expanded
  }
}

export function cabinetSymbol(id,lane,stop,row){
  const strip=cabinetGames[id].symbols
  const direction=id==='reef' && lane%2===1 ? -1 : 1
  const symbol=strip[mod(stop+(1-row)*direction,strip.length)]
  return id==='fairy'&&symbol==='❂'&&(lane===0||lane===4)?'❀':symbol
}
// Settled results belong to the paytable/reel layout that produced them.
// A saved result from an earlier version must still display its exact grid.
export function cabinetDisplaySymbol(id,lane,stop,row,settledGrid){
  return settledGrid?.[row]?.[lane]??cabinetSymbol(id,lane,stop,row)
}
export function cabinetGrid(id,stops){
  return [0,1,2].map(row=>stops.map((stop,lane)=>cabinetSymbol(id,lane,stop,row)))
}
export function cabinetAnticipation(id,stops,featureSpin){
  if(!stops||featureSpin||!['vault','fairy','clover'].includes(id)) return null
  const spec=cabinetGames[id], grid=cabinetGrid(id,stops)
  let count=0
  for(let lane=0;lane<stops.length-1;lane++){
    count+=grid.filter(row=>row[lane]===spec.scatter).length
    if(count===(spec.lockTrigger??3)-1) return lane
    if(count>=(spec.lockTrigger??3)) return null
  }
  return null
}
export function cabinetDelay(lane,anticipation){
  return anticipation!=null&&lane>anticipation?(lane-anticipation)*(2000-156):0
}
export function cabinetStop(lane){
  return 1240+lane*156
}
export function cabinetStep(t,lane,from,to,size,anticipation=null){
  const start=lane*55, stop=cabinetStop(lane)
  const delay=cabinetDelay(lane,anticipation)
  const travel=(3+lane)*size+mod(to-from,size)
  const normalStep=t=>travel*(1-(1-clamp((t-start)/(stop-start)))**2)
  if(!delay) return from+normalStep(t)
  const cue=cabinetStop(anticipation)
  if(t<=cue) return from+normalStep(t)
  const cruiseSpeed=size/300
  const brake=420
  const duration=stop+delay-cue
  const cueStep=normalStep(cue)
  const extraTurns=Math.max(0,Math.round((cueStep+cruiseSpeed*(duration-brake/2)-travel)/size))
  const distance=travel+extraTurns*size-cueStep
  const elapsed=clamp((t-cue)/duration)*duration
  const braking=Math.max(0,elapsed-duration+brake)
  return from+cueStep+distance*(elapsed-braking*braking/(2*brake))/(duration-brake/2)
}
export function cabinetPaylines(id) {
  const spec=cabinetGames[id]
  if(spec.ways||spec.clusterPays) return []
  return bookPaylines.slice(0,id==='polar'?3:spec.lines??5)
}
export function cabinetWins(id,grid,bonusSymbol,baseGrid=grid){
  const spec=cabinetGames[id]
  const clusterMin=id==='reef'?4:spec.cluster
  if(clusterMin){
    const checked=new Set(), wins=[]
    for(let n=0;n<15;n++){
      if(checked.has(n)) continue
      const symbol=grid[Math.floor(n/5)][n%5], group=[n]
      checked.add(n)
      for(let index=0;index<group.length;index++){
        const point=group[index], x=point%5, y=Math.floor(point/5)
        for(const [col,row] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
          const next=row*5+col
          if(col<0||col>=5||row<0||row>=3||checked.has(next)||grid[row][col]!==symbol) continue
          checked.add(next);group.push(next)
        }
      }
      const size=group.length
      if(size>=clusterMin){
        const tier=size>=9?4:size>=7?3:size===6?2:size===5?1:0
        wins.push({cells:group,multiplier:spec.clusterPays[tier]})
      }
    }
    return wins
  }
  const payouts=spec.payouts??(id==='vault'?[2,5,16]:[2,5,14])
  if(spec.ways) return cabinetWays(spec,grid,payouts)
  const lines=cabinetPaylines(id)
  const wild=id==='polar'?'ϟ':spec.wild
  const wins=lines.flatMap((line,lineIndex)=>{
    const row=line.map((y,x)=>baseGrid[y][x])
    const symbol=row.find(value=>value!==wild)
    if(id==='fairy'){
      const count=row.findIndex(value=>value!==symbol&&value!==wild)
      const matched=count<0?row.length:count
      if(symbol===spec.scatter||matched<3) return []
      return [{cells:line.slice(0,matched).map((y,x)=>y*5+x),multiplier:(spec.symbolPayouts?.[symbol]??payouts)[matched-3],line:lineIndex}]
    }
    const candidates=[]
    if(symbol&&symbol!==spec.scatter){
      const top=spec.topSymbols?.includes(symbol)??false
      let count=0
      while(count<row.length&&(row[count]===symbol||row[count]===wild)) count++
      const minimum=top?2:3
      if(count>=minimum){
        const double=symbol===spec.double||(id==='polar'||spec.doubleWild)&&
          row.slice(0,count).filter(value=>value===wild).length>=2
        const values=spec.symbolPayouts?.[symbol]??(top?spec.twoPayouts:payouts)
        candidates.push({cells:line.slice(0,count).map((y,x)=>y*5+x),
          multiplier:values[count-minimum]*(double?2:1)*(spec.payoutScale??1)})
      }
    }
    if(id==='vault'&&bonusSymbol){
      const top=spec.topSymbols.includes(bonusSymbol)
      const minimum=top?2:3
      const positions=line.flatMap((y,column)=>grid[y][column]===bonusSymbol?[column]:[])
      if(positions.length>=minimum){
        const values=spec.symbolPayouts?.[bonusSymbol]??(top?spec.twoPayouts:spec.payouts)
        candidates.push({cells:positions.map(column=>line[column]*5+column),
          multiplier:values[positions.length-minimum]*(spec.payoutScale??1),expandedSymbol:true})
      }
    }
    return candidates.map(candidate=>({...candidate,line:lineIndex}))
  })
  if(spec.scatter&&spec.scatterPay){
    const cells=baseGrid.flat().flatMap((symbol,index)=>symbol===spec.scatter?[index]:[])
    if(cells.length>=3) wins.push({cells,multiplier:spec.scatterPay[Math.min(2,cells.length-3)]*(spec.payoutScale??1),kind:'scatter'})
  }
  return wins
}
export function cabinetPayout(id,stake,multiplier){
  return Math.round(stake*multiplier*2)/2
}
export function cabinetWinPayout(id,stake,wins){
  const spec=cabinetGames[id]
  const lineStake=spec.lines===10?stake/10:stake
  const payout=wins.reduce((sum,win)=>sum+win.multiplier*(win.kind?stake:lineStake),0)
  return Math.round(payout*2)/2
}
export function cloverPrize(stake,multiplier){
  return Math.round(stake*multiplier)
}
export function cloverPrizeKind(roll){
  if(!Number.isInteger(roll)||roll<0||roll>=cloverJackpotOdds.scale) throw new RangeError('Invalid clover prize roll.')
  if(roll<cloverJackpotOdds.major) return 'major'
  if(roll<cloverJackpotOdds.major+cloverJackpotOdds.minor) return 'minor'
  if(roll<cloverJackpotOdds.major+cloverJackpotOdds.minor+cloverJackpotOdds.mini) return 'mini'
  if(roll<cloverJackpotOdds.major+cloverJackpotOdds.minor+cloverJackpotOdds.mini+cloverJackpotOdds.red) return 'red'
  return 'cash'
}
export function cloverPrizeValue(kind,stake,multiplier){
  if(kind==='major') return cloverJackpotChips.major
  if(kind==='minor') return cloverJackpotChips.minor
  if(kind==='mini') return cloverJackpotChips.mini
  return cloverPrize(stake,multiplier)
}
export function cloverPrizeAverage(stake){
  const {scale,major,minor,mini}=cloverJackpotOdds
  const cashMean=cloverValueMultipliers.reduce((sum,multiplier)=>sum+cloverPrize(stake,multiplier),0)/cloverValueMultipliers.length
  const ordinary=scale-major-minor-mini
  return (major*cloverPrizeValue('major',stake,0)+minor*cloverPrizeValue('minor',stake,0)+
    mini*cloverPrizeValue('mini',stake,0)+(ordinary)*cashMean)/scale
}
export function cloverFeaturePayout(values,fullBoard=false,grandAwarded=false){
  const total=Object.values(values).reduce((sum,value)=>sum+value,0)
  return Math.round((total+(grandAwarded?cloverJackpotChips.grand:0))*(fullBoard?2:1))
}
export function lockCloverGrid(grid,existingValues,prizes,existingKinds={}){
  const values={...existingValues},kinds={...existingKinds},newLocks=[]
  let prizeIndex=0
  for(let index=0;index<15;index++){
    const row=Math.floor(index/5),column=index%5
    if(grid[row][column]!=='☘'||Object.hasOwn(values,index)) continue
    if(prizeIndex>=prizes.length) throw new RangeError('Missing prize amount for locked clover.')
    const prize=prizes[prizeIndex++]
    const value=typeof prize==='number'?prize:prize?.value
    if(!Number.isFinite(value)||value<0) throw new RangeError('Invalid locked clover prize.')
    values[index]=value
    if(typeof prize==='object'&&typeof prize.kind==='string') kinds[index]=prize.kind
    newLocks.push(index)
  }
  if(prizeIndex!==prizes.length) throw new RangeError('Unused prize amount for locked clover.')
  const lockedGrid=grid.map(row=>row.slice())
  for(const [cell,value] of Object.entries(values)){
    const index=Number(cell)
    if(!Number.isInteger(index)||index<0||index>=15||!Number.isFinite(value)||value<0)
      throw new RangeError('Invalid locked clover prize.')
    lockedGrid[Math.floor(index/5)][index%5]='☘'
  }
  return {grid:lockedGrid,values,kinds,newLocks}
}

function cabinetWays(spec,grid,payouts){
  const wild=spec.wild
  const present=new Set(grid.flat().filter(symbol=>symbol!==wild))
  const wins=[]
  for(const symbol of present){
    const columns=[]
    for(let x=0;x<5;x++){
      const matches=grid.flatMap((row,y)=>row[x]===symbol||row[x]===wild?[y*5+x]:[])
      if(!matches.length) break
      columns.push(matches)
    }
    if(columns.length<3||!columns.flat().some(index=>grid[Math.floor(index/5)][index%5]===symbol)) continue
    const total=columns.reduce((product,cells)=>product*cells.length,1)
    const onlyWild=columns.every(cells=>cells.some(index=>grid[Math.floor(index/5)][index%5]===wild))
    const ways=total-Number(onlyWild)
    wins.push({cells:columns.flat(),multiplier:ways*payouts[columns.length-3],kind:'ways'})
  }
  return wins
}

export const emoteMs=2600
export const emotes={
  wave:{label:'Winken',icon:'👋',feedback:'Du winkst.'},
  cheer:{label:'Jubeln',icon:'🙌',feedback:'Du jubelst.'},
  clap:{label:'Klatschen',icon:'👏',feedback:'Du klatschst.'},
  bow:{label:'Verbeugen',icon:'🙇',feedback:'Du verbeugst dich.'},
  smoke:{label:'Rauchen',icon:'🚬',feedback:''}
}
export const smokePuffs=[2220,4090,5960]
export const gestureDuration=name=>name==='smoke'?7850:emoteMs
export const validEmote=value=>Boolean(value&&Object.hasOwn(emotes,value.name)&&
  typeof value.id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value.id))

export const symbols=['◇','7','♛','♠','★','●']
export const pockets=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26]
export const redNumbers=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36])
export const roundMs=18000
export const wheelMs=4800
export const reelMs=1880
export const tau=Math.PI*2
export const cardRanks=['A','2','3','4','5','6','7','8','9','10','B','D','K']
export const cardSuits=['♠','♥','♣','♦']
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

export function reelStep(ms,lane,from,to){
  const progress=clamp((ms-lane*70)/(1380+lane*180))
  const steps=24+lane*6+mod(to-from,symbols.length)
  return from+steps*(1-(1-progress)**2)
}

export const seats=Object.fromEntries(
  [
    ['slots',[-7.87,-6.15,-4.43],[-1.5,-1.5,-1.5]],
    ['roulette',[-1.18,0,1.18],[-2.43,-2.43,-2.43]],
    ['blackjack',[4.80,6.23,7.66],[-.81,-.63,-.81]],
    ['bar',[-9.02,-7.65,-6.28],[5.87,5.87,5.87]]
  ].flatMap(([game,xs,zs])=>xs.map((x,index)=>[
    game+'-'+index,{game,x,z:zs[index],approach:zs[index]+.83}
  ]))
)

export const drinks={
  beer:{name:'Bier',price:15,strength:1,seconds:10},
  spritz:{name:'Velvet Spritz',price:30,strength:1.55,seconds:16},
  whiskey:{name:'Royal Whiskey',price:45,strength:2.2,seconds:21}
}

export const denominations=[10,25,50,100,250]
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

export const defaultCabinetGame='vault'
const linePatterns=[[0,0,0,0,0],[1,1,1,1,1],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2]]
export const cabinetGames={
  vault:{
    title:'Sternengruft', mark:'✷', tone:'#ffd78e', backdrop:'#33233d',
    label:'5 Linien · Freispiele',
    symbols:['☾','✷','◈','⌬','✦','⊙','△','♢','Ψ','✧'],
    rules:['3 / 4 / 5 gleiche ab links: 2× / 5× / 16×','✷ verdoppelt den Gewinn seiner Linie','3 ✧ in der Mitte geben 3 Freispiele']
  },
  reef:{
    title:'Nebelriff', mark:'❋', tone:'#83efdf', backdrop:'#12444b',
    label:'Gruppen ab 4 Symbolen',
    symbols:['❋','◉','❖','∿','◬','◆','◉','∿'],
    rules:['4+ gleiche, seitlich verbundene Zeichen','4 / 5 / 6 Zeichen: 2× / 4× / 7×','7–8 Zeichen: 12× · ab 9 Zeichen: 20×']
  },
  polar:{
    title:'Polarstation', mark:'ϟ', tone:'#a9c7ff', backdrop:'#22395e',
    label:'3 Linien · Blitz-Wild',
    symbols:['✻','ϟ','◈','◉','⛰','⊕','❅','◇','◌','⌁'],
    rules:['3 / 4 / 5 gleiche ab links: 2× / 5× / 14×','ϟ ersetzt andere Zeichen','2+ Blitze in einer Gewinnfolge: doppelt']
  }
}

export function cabinetSymbol(id,lane,stop,row){
  const strip=cabinetGames[id].symbols
  const direction=id==='reef' && lane%2===1 ? -1 : 1
  return strip[mod(stop+(1-row)*direction,strip.length)]
}
export function cabinetGrid(id,stops){
  return [0,1,2].map(row=>stops.map((stop,lane)=>cabinetSymbol(id,lane,stop,row)))
}
export function cabinetStep(t,lane,from,to,size){
  const progress=clamp((t-lane*55)/(1240+lane*101))
  return from+((3+lane)*size+mod(to-from,size))*(1-(1-progress)**2)
}
export function cabinetWins(id,grid){
  if(id==='reef'){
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
      if(size>=4) wins.push({cells:group,multiplier:size>=9?20:size>=7?12:size===6?7:size===5?4:2})
    }
    return wins
  }
  const lines=id==='polar'?linePatterns.slice(0,3):linePatterns
  return lines.flatMap(line=>{
    const row=line.map((y,x)=>grid[y][x])
    const wild=id==='polar'?'ϟ':null
    const symbol=row.find(v=>v!==wild)
    if(!symbol) return []
    let count=0
    while(count<row.length&&(row[count]===symbol||row[count]===wild)) count++
    if(count<3) return []
    const double=id==='vault'?symbol==='✷':row.slice(0,count).filter(v=>v===wild).length>=2
    const multiplier=(count===3?2:count===4?5:id==='vault'?16:14)*(double?2:1)
    return [{cells:line.slice(0,count).map((y,x)=>y*5+x),multiplier}]
  })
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

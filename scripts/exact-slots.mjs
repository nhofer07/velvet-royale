// Enumerate every equiprobable reel-stop tuple from the production paytables.
// The vault free-spin chain is enumerated as a finite Markov process. Clover
// Lock & Win is sampled deterministically because its held-cell state is large.
import {symbols,cabinetGames,cabinetGrid,cabinetWins,cabinetWinPayout,classicMultiplier,vaultAward,expandCabinetSymbol,cloverPrizeAverage,cloverJackpotOdds,cloverJackpotChips} from '../public/effects.mjs'
function expectedFreeSpins(p){
  let values=Array(13).fill(0)
  for(let i=0;i<1000;i++){
    const next=values.map((_,k)=>k===0?0:1+(1-p)*values[k-1]+p*values[Math.min(12,k-1+10)])
    const err=Math.max(...next.map((x,k)=>Math.abs(x-values[k])))
    values=next
    if(err<1e-13) break
  }
  return values[10]
}
function enumerate(n,reels,evalStops){
  let count=0,payout=0,squares=0,hit=0,net=0,breakEven=0,awards=0
  const total=n**reels, stops=Array(reels).fill(0)
  for(let i=0;i<total;i++){
    const {pay,award,hitProbability}=evalStops(stops)
    // Payout rates are represented to a hundredth of a chip per unit stake.
    const hundredths=Math.round(pay*100)
    count++;payout+=hundredths;squares+=hundredths*hundredths
    hit+=hitProbability??Number(hundredths>0);net+=Number(hundredths>100);breakEven+=Number(hundredths===100);awards+=Number(award>0)
    for(let j=0;j<reels;j++){if(++stops[j]<n)break;stops[j]=0}
  }
  const baseRtp=payout/(100*count),bonusTrigger=awards/count
  return {outcomes:count,paidHit:hit/count,paidNetWin:net/count,paidBreakEven:breakEven/count,bonusTrigger,baseRtp,rtp:baseRtp,baseSd:Math.sqrt(squares/(10000*count)-baseRtp**2)}
}
function cloverFeatureEstimate(spec,triggerRate,samples=200000){
  let state=0x5eed1234
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/0x100000000}
  const meanPrize=cloverPrizeAverage(25)/25
  const {scale,mini,minor,major,red}=cloverJackpotOdds
  const pRed=red/scale
  const jackpotHits={mini:0,minor:0,major:0,grand:0}
  let payout=0,squares=0,spins=0
  for(let sample=0;sample<samples;sample++){
    let grid,cloverCount
    do{
      const stops=Array.from({length:5},()=>Math.floor(random()*spec.symbols.length))
      grid=cabinetGrid('clover',stops)
      cloverCount=grid.flat().filter(symbol=>symbol==='☘').length
    }while(cloverCount<spec.lockTrigger)
    const locked=new Set(grid.flat().flatMap((symbol,index)=>symbol==='☘'?[index]:[]))
    let respins=spec.lockRespins,played=0
    while(respins>0&&locked.size<15){
      const nextStops=Array.from({length:5},()=>Math.floor(random()*spec.symbols.length))
      const nextGrid=cabinetGrid('clover',nextStops)
      let added=0
      nextGrid.flat().forEach((symbol,index)=>{
        if(symbol==='☘'&&!locked.has(index)){locked.add(index);added++}
      })
      respins=added?spec.lockRespins:respins-1
      played++
    }
    const count=locked.size
    for(const [kind,weight] of Object.entries({mini,minor,major})){
      jackpotHits[kind]+=-Math.expm1(count*Math.log1p(-weight/scale))
    }
    let grandChance=0,combinationCount=1
    for(let reds=1;reds<=count;reds++){
      combinationCount*=(count-reds+1)/reds
      if(reds>=3) grandChance+=combinationCount*pRed**reds*(1-pRed)**(count-reds)
    }
    jackpotHits.grand+=grandChance
    const featurePayout=(count*meanPrize+grandChance*cloverJackpotChips.grand/25)*(count===15?2:1)
    payout+=featurePayout;squares+=featurePayout*featurePayout;spins+=played
  }
  const mean=payout/samples
  return {triggerRate,mean,meanSpins:spins/samples,jackpotChancePerBonus:Object.fromEntries(Object.entries(jackpotHits).map(([kind,hits])=>[kind,hits/samples])),se:Math.sqrt((squares/samples-mean**2)/samples)}
}
const result={classic:enumerate(symbols.length,3,stops=>({pay:classicMultiplier(stops.map(i=>symbols[i])),award:0}))}
for(const [id,spec] of Object.entries(cabinetGames)){
  if(id==='fairy') continue // Persistent wild reels are measured by the full-cycle audit.
  result[id]=enumerate(spec.symbols.length,5,stops=>{
    const grid=cabinetGrid(id,stops)
    const clovers=id==='clover'?grid.flat().filter(symbol=>symbol==='☘').length:0
    const spinPayout=cabinetWinPayout(id,25,cabinetWins(id,grid))/25
    return {pay:spinPayout,hitProbability:Number(spinPayout>0),
      award:id==='vault'?vaultAward(grid):Number(clovers>=spec.lockTrigger)}
  })
  if(id==='vault'){
    const options=[...new Set(spec.symbols.filter(symbol=>symbol!=='✧'))]
    const freeRtp=options.reduce((total,symbol)=>total+enumerate(spec.symbols.length,5,stops=>{
      const grid=cabinetGrid(id,stops)
      const expanded=expandCabinetSymbol(grid,symbol,spec.topSymbols.includes(symbol)?2:3).grid
      return {pay:cabinetWinPayout(id,25,cabinetWins(id,expanded,symbol,grid))/25,award:0}
    }).baseRtp,0)/options.length
    const trigger=result[id].bonusTrigger
    if(trigger>=.1) throw new Error('Vault retrigger rate must stay below 10% for a finite bonus')
    const spinsPerTrigger=expectedFreeSpins(trigger)
    result[id].freeSpinsPerPaid=trigger*spinsPerTrigger
    result[id].freeSpinRtp=freeRtp
    result[id].rtp=result[id].baseRtp+trigger*spinsPerTrigger*result[id].freeSpinRtp
  }else if(id==='clover'){
    result[id].featureTrigger=result[id].bonusTrigger
    result[id].paidNetWin=null
    result[id].paidBreakEven=null
    const feature=cloverFeatureEstimate(spec,result[id].featureTrigger)
    result[id].lockWin=feature
    result[id].rtp=result[id].baseRtp+feature.triggerRate*feature.mean
  }
  console.error('Done:',id,result[id].rtp.toFixed(5))
}
console.log(JSON.stringify(result,null,2))

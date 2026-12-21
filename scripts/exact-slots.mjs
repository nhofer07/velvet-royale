// Enumerate every equiprobable reel-stop tuple from the production paytables.
// A vault free-spin chain is a finite Markov process (remaining spins 0..12).
import {symbols,cabinetGames,cabinetGrid,cabinetWins,classicMultiplier,vaultAward,expandCabinetSymbol} from '../public/effects.mjs'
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
    const {pay,award}=evalStops(stops)
    // All supported payout rates are in tenths of a chip per unit stake.
    const tenths=Math.round(pay*10)
    count++;payout+=tenths;squares+=tenths*tenths
    hit+=Number(tenths>0);net+=Number(tenths>10);breakEven+=Number(tenths===10);awards+=Number(award>0)
    for(let j=0;j<reels;j++){if(++stops[j]<n)break;stops[j]=0}
  }
  const baseRtp=payout/(10*count),bonusTrigger=awards/count
  return {outcomes:count,paidHit:hit/count,paidNetWin:net/count,paidBreakEven:breakEven/count,bonusTrigger,baseRtp,rtp:baseRtp,baseSd:Math.sqrt(squares/(100*count)-baseRtp**2)}
}
const result={classic:enumerate(symbols.length,3,stops=>({pay:classicMultiplier(stops.map(i=>symbols[i])),award:0}))}
for(const [id,spec] of Object.entries(cabinetGames)){
  result[id]=enumerate(spec.symbols.length,5,stops=>{
    const grid=cabinetGrid(id,stops)
    return {pay:cabinetWins(id,grid).reduce((sum,w)=>sum+w.multiplier,0),award:id==='vault'?vaultAward(grid):0}
  })
  if(id==='vault'){
    const options=[...new Set(spec.symbols.filter(symbol=>symbol!=='✧'))]
    const freeRtp=options.reduce((total,symbol)=>total+enumerate(spec.symbols.length,5,stops=>{
      const grid=cabinetGrid(id,stops)
      const expanded=expandCabinetSymbol(grid,symbol).grid
      return {pay:cabinetWins(id,expanded).reduce((sum,w)=>sum+w.multiplier,0),award:0}
    }).baseRtp,0)/options.length
    const trigger=result[id].bonusTrigger
    if(trigger>=.1) throw new Error('Vault retrigger rate must stay below 10% for a finite bonus')
    const spinsPerTrigger=expectedFreeSpins(trigger)
    result[id].freeSpinsPerPaid=trigger*spinsPerTrigger
    result[id].freeSpinRtp=freeRtp
    result[id].rtp=result[id].baseRtp+trigger*spinsPerTrigger*freeRtp
  }else if(id==='clover'){
    const byHits=Array(16).fill(null).map(()=>({count:0,linePay:0}))
    const total=spec.symbols.length**5,stops=Array(5).fill(0)
    let triggered=0
    for(let i=0;i<total;i++){
      const grid=cabinetGrid(id,stops)
      const hits=grid.flat().filter(symbol=>symbol==='☘').length
      const linePay=cabinetWins(id,grid).reduce((sum,win)=>sum+win.multiplier,0)
      byHits[hits].count++;byHits[hits].linePay+=linePay
      triggered+=Number(hits>=4)
      for(let j=0;j<5;j++){if(++stops[j]<spec.symbols.length)break;stops[j]=0}
    }
    const memo=new Map()
    const featureValue=(remaining,played)=>{
      if(remaining<=0||played>=20)return {payout:0,spins:0}
      const key=remaining+':'+played
      if(memo.has(key))return memo.get(key)
      let payout=0,spins=0
      for(let hits=0;hits<byHits.length;hits++){
        const bucket=byHits[hits]
        if(!bucket.count)continue
        const next=Math.min(12,remaining-1+Math.min(hits,3))
        const future=next>0&&played+1<20?featureValue(next,played+1):{payout:0,spins:0}
        const probability=bucket.count/total
        payout+=(bucket.linePay/bucket.count+.6*hits+future.payout)*probability
        spins+=(1+future.spins)*probability
      }
      const value={payout,spins}
      memo.set(key,value)
      return value
    }
    result[id].featureTrigger=triggered/total
    result[id].bonusTrigger=result[id].featureTrigger
    const feature=featureValue(5,0)
    result[id].freeSpinRtp=feature.payout
    result[id].freeSpinsPerPaid=triggered/total*feature.spins
    result[id].rtp=result[id].baseRtp+result[id].featureTrigger*result[id].freeSpinRtp
  }
  console.error('Done:',id,result[id].rtp.toFixed(5))
}
console.log(JSON.stringify(result,null,2))

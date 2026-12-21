// Enumerate every equiprobable reel-stop tuple from the production paytables.
// A vault free-spin chain is a finite Markov process (remaining spins 0..12).
import {symbols,cabinetGames,cabinetGrid,cabinetWins,classicMultiplier,vaultAward} from '../public/effects.mjs'
function expectedFreeSpins(p){
  let values=Array(13).fill(0)
  for(let i=0;i<1000;i++){
    const next=values.map((_,k)=>k===0?0:1+(1-p)*values[k-1]+p*values[Math.min(12,k+4)])
    const err=Math.max(...next.map((x,k)=>Math.abs(x-values[k])))
    values=next
    if(err<1e-13) break
  }
  return p*values[5]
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
  const baseRtp=payout/(10*count),bonusTrigger=awards/count,freePerPaid=expectedFreeSpins(bonusTrigger)
  return {outcomes:count,paidHit:hit/count,paidNetWin:net/count,paidBreakEven:breakEven/count,bonusTrigger,freeSpinsPerPaid:freePerPaid,baseRtp,rtp:baseRtp*(1+freePerPaid),baseSd:Math.sqrt(squares/(100*count)-baseRtp**2)}
}
const result={classic:enumerate(symbols.length,3,stops=>({pay:classicMultiplier(stops.map(i=>symbols[i])),award:0}))}
for(const [id,spec] of Object.entries(cabinetGames)){
  result[id]=enumerate(spec.symbols.length,5,stops=>{
    const grid=cabinetGrid(id,stops)
    return {pay:cabinetWins(id,grid).reduce((sum,w)=>sum+w.multiplier,0),award:id==='vault'?vaultAward(grid):0}
  })
  console.error('Done:',id,result[id].rtp.toFixed(5))
}
console.log(JSON.stringify(result,null,2))

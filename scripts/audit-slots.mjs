// Independent paid rounds including any ensuing free-spin chain. Runs the
// actual server gameAction and collectSlot paths, without touching a database.
import assert from 'node:assert/strict'
import {newState,gameAction,collectSlot} from '../src/games.mjs'
import {cabinetGames} from '../public/effects.mjs'
const n=Number(process.argv[2]??200000)
assert.ok(Number.isSafeInteger(n)&&n>=1000,'Pass at least 1,000 paid rounds')
const bet=25, variants=process.argv[3]?[process.argv[3]]:[undefined,...Object.keys(cabinetGames)]
const results=[]
for(const variant of variants){
  const s=newState()
  let paidHits=0, paidNetWins=0, paidBreakEven=0, freeTriggered=0, featureRounds=0
  let sessionWins=0, sessionBreakEven=0, total=0, squares=0, max=0
  for(let i=0;i<n;i++){
    s.chips=10000
    const starting=s.chips
    assert.equal(gameAction(s,{action:'slots',bet,variant}),undefined)
    let payout=s.last.payout
    paidHits+=Number(payout>0)
    paidNetWins+=Number(payout>bet)
    paidBreakEven+=Number(payout===bet)
    freeTriggered+=Number(Boolean((s.last.awarded??0)>0||s.last.featureStarted))
    assert.equal(collectSlot(s,Infinity),true)
    while((variant==='fairy'&&s.freeFairy?.remaining>0)||(variant==='vault'&&s.freeVault?.remaining>0)||(variant==='clover'&&(s.cloverFeature?.respins>0||s.cloverFeature?.remaining>0))){
      assert.equal(gameAction(s,{action:'slots',bet,variant}),undefined)
      if(variant==='vault'||variant==='fairy') assert.equal(s.last.free,true)
      else assert.equal(s.last.featureSpin,true)
      featureRounds++
      payout+=s.last.payout
      assert.equal(collectSlot(s,Infinity),true)
    }
    assert.equal(s.chips,starting-bet+payout)
    const ratio=payout/bet
    sessionWins+=Number(ratio>1)
    sessionBreakEven+=Number(ratio===1)
    total+=ratio
    squares+=ratio*ratio
    max=Math.max(max,ratio)
  }
  const rtp=total/n
  const sd=Math.sqrt((squares-total*total/n)/(n-1))
  const margin=1.96*sd/Math.sqrt(n)
  results.push({variant:variant??'classic',paidRounds:n,paidHit:paidHits/n,paidNetWin:paidNetWins/n,paidBreakEven:paidBreakEven/n,bonusTrigger:freeTriggered/n,featureRounds,cycleNetWin:sessionWins/n,cycleBreakEven:sessionBreakEven/n,rtp,rtpCI95:[rtp-margin,rtp+margin],sd,max})
  console.error('Done:',variant??'classic')
}
console.log(JSON.stringify(results,null,2))

import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {symbols,cabinetGames,cabinetSelection,cabinetGrid,cabinetWins,cabinetPayout,cabinetWinPayout,bookPaylines,cabinetAnticipation,cabinetDelay,cabinetStep,reelMs,cloverFeaturePayout,cloverJackpotChips,cloverJackpotOdds,cloverPrize,cloverPrizeAverage,cloverPrizeKind,cloverPrizeValue,lockCloverGrid,classicMultiplier,vaultAward,cabinetDisplaySymbol,expandCabinetSymbol} from '../public/effects.mjs'
import {newState,gameAction,collectSlot} from '../src/games.mjs'
let total=0,hits=0
for(const a of symbols)for(const b of symbols)for(const c of symbols){
  const payout=classicMultiplier([a,b,c]);total+=payout;hits+=Number(payout>0)
}
assert.equal(total,205);assert.equal(hits,66)
assert.equal(classicMultiplier(['7','◇','7']),0)
assert.equal(classicMultiplier(['7','7','◇']),2)
assert.equal(classicMultiplier(['7','7','7']),25)
const scatters=n=>[Array.from({length:5},(_,i)=>i<n?'✧':'☾'),
  Array.from({length:5},()=> '☾'),Array.from({length:5},()=> '☾')]
for(let n=0;n<=5;n++)assert.equal(vaultAward(scatters(n)),n>=3?10:0)
assert.equal(vaultAward([['✧','✧','✧','☾','☾'],Array(5).fill('☾'),Array(5).fill('☾')]),10)
const moonLine=[Array(5).fill('☾'),['△','◈','△','◈','△'],['◈','△','◈','△','◈']]
const moonWins=cabinetWins('vault',moonLine)
assert.ok(moonWins.some(win=>win.multiplier===750))
assert.deepEqual(cabinetSelection,['vault','fairy','reef','citadel','midnight','neon'])
assert.equal(bookPaylines.length,10)
assert.equal(cabinetGames.vault.lines,10)
assert.equal(cabinetGames.clover.lines,10)
const expandedScreenshotGrid=[
  ['✷','◈','✦','✦','✦'],
  ['△','✷','✦','✦','✦'],
  ['☾','△','✦','✦','✦']
]
const expandedBefore=[
  ['✷','✷','✷','✦','△'],
  ['△','✷','✦','☾','✦'],
  ['☾','△','✷','✧','◈']
]
const expandedAfter=expandCabinetSymbol(expandedBefore,'✦',3)
const expandedScreenshotWins=cabinetWins('vault',expandedAfter.grid,'✦',expandedBefore)
const displayedLine=expandedScreenshotWins.filter(win=>win.line===1)
assert.ok(displayedLine.some(win=>!win.expandedSymbol&&win.multiplier===40))
assert.ok(displayedLine.some(win=>win.expandedSymbol&&win.multiplier===5))
assert.equal(cabinetWinPayout('vault',50,displayedLine),225)
const expandedWinningGrid=expandCabinetSymbol([
  ['✦','7','7','7','7'],
  ['7','✦','7','7','7'],
  ['7','7','✦','7','7']
],'✦').grid
assert.ok(cabinetWinPayout('vault',50,cabinetWins('vault',expandedWinningGrid,'✦'))>0)
assert.deepEqual(expandCabinetSymbol(expandedScreenshotGrid,'☾',2).expanded,[])
const bonusWithScatter=[
  ['✧','☾','✧','◈','✧'],
  ['△','✷','✦','☾','✦'],
  ['△','△','△','✦','◈']
]
const bonusWithScatterExpanded=expandCabinetSymbol(bonusWithScatter,'△',3)
const bonusWithScatterWins=cabinetWins('vault',bonusWithScatterExpanded.grid,'△',bonusWithScatter)
assert.ok(bonusWithScatterWins.some(win=>win.expandedSymbol))
assert.ok(bonusWithScatterWins.some(win=>win.kind==='scatter'))
const moonPair=cabinetWins('vault',[
  ['☾','☾','7','△','✦'],
  ['△','7','◈','7','△'],
  ['✦','◈','△','◈','☾']
])
assert.ok(moonPair.some(win=>win.cells.includes(0)&&win.cells.includes(1)&&win.multiplier===5))
assert.equal(cabinetWinPayout('vault',100,moonWins.filter(win=>win.multiplier===750).slice(0,1)),7500)
for(const [count,expected] of [[2,25],[3,250],[4,2500],[5,12500]]){
  const premiumLine=Array.from({length:5},(_,index)=>index<count?'⌬':'△')
  const wins=cabinetWins('vault',[premiumLine,Array(5).fill('✧'),Array(5).fill('✧')])
  assert.equal(cabinetWinPayout('vault',25,wins.filter(win=>win.line===1)),expected)
}
const bookWild=cabinetWins('vault',[['✧','⌬','⌬','△','✦'],['△','✦','☾','✷','◈'],['✦','△','✷','◈','⌬']])
assert.ok(bookWild.some(win=>win.line===1&&win.cells.length===3&&win.multiplier===100))
const bookScatter=cabinetWins('vault',[
  ['✧','✧','✧','△','✦'],['△','✦','☾','✷','◈'],['✦','△','✷','◈','⌬']
]).find(win=>win.kind==='scatter')
assert.equal(bookScatter?.multiplier,2)
assert.equal(cabinetWinPayout('vault',100,[bookScatter]),200)
assert.equal(cabinetPayout('vault',100,5),500)
assert.equal(cabinetPayout('clover',100,5),500)
assert.equal(cabinetWinPayout('vault',50,[{multiplier:1}]),5)
assert.equal(cabinetWinPayout('vault',100,[{multiplier:1}]),10)
assert.equal(cabinetGames.clover.lockTrigger,5)
assert.equal(cabinetGames.clover.lockRespins,3)
assert.equal(cabinetGames.clover.scatterPay,undefined)
assert.ok(!cabinetWins('clover',[
  ['☘','☘','☘','7','✦'],['7','✦','◈','♥','◇'],['✦','◈','♥','◇','7']
]).some(win=>win.kind==='scatter'))
const heartPair=cabinetWins('clover',[
  ['♥','♥','7','✦','◇'],['7','✦','◈','♥','◇'],['✦','◈','♥','◇','7']
]).filter(win=>win.line===1)
assert.equal(cabinetWinPayout('clover',25,heartPair),5)
for(const symbol of ['♥','◇','✦','◈','✿','7']){
  const grid=[[symbol,symbol,symbol,'-','-'],Array(5).fill('-'),Array(5).fill('-')]
  const line=cabinetWins('clover',grid).filter(win=>win.line===1)
  assert.ok(cabinetWinPayout('clover',50,line)>=50)
}
const cloverSevenPair=cabinetWins('clover',[
  ['7','7','✦','♥','◇'],['✦','◈','♥','◇','7'],['◈','♥','◇','7','✦']
]).filter(win=>win.line===1)
assert.equal(cabinetWinPayout('clover',25,cloverSevenPair),12.5)
assert.equal(cloverPrize(25,.05),1)
assert.equal(cloverPrize(25,.1),3)
assert.equal(cloverPrizeValue('cash',50,.2),10)
assert.equal(cloverPrizeValue('cash',100,.2),20)
assert.equal(cloverPrizeValue('minor',25,0),cloverPrizeValue('minor',50,0))
assert.equal(cloverFeaturePayout({0:1,1:3}),4)
assert.equal(cloverFeaturePayout({0:1,1:3},true),8)
assert.equal(cloverFeaturePayout({0:1,1:3},false,true),cloverJackpotChips.grand+4)
assert.equal(cloverFeaturePayout(Object.fromEntries(Array.from({length:15},(_,i)=>[i,1])),true),30)
assert.equal(cloverPrizeKind(0),'major')
assert.equal(cloverPrizeKind(1),'minor')
assert.equal(cloverPrizeKind(51),'mini')
assert.equal(cloverPrizeKind(1051),'red')
assert.equal(cloverPrizeKind(cloverJackpotOdds.scale-1),'cash')
assert.equal(cloverPrizeValue('mini',50,0),5000)
assert.equal(cloverPrizeValue('minor',50,0),25000)
assert.equal(cloverPrizeValue('major',25,.1),50000)
assert.equal(cloverFeaturePayout({},false,true),500000)
assert.equal(cloverPrizeValue('minor',100000,.1),cloverJackpotChips.minor)
assert.equal(cloverPrizeValue('mini',100000,.1),cloverJackpotChips.mini)
assert.ok(cloverPrizeAverage(25)>cloverPrize(25,.2))
assert.ok(!cabinetGames.clover.symbols.includes('♣'))
const lockGrid=[['☘','☘','7','✦','◈'],['✦','◈','☘','7','♥'],['7','✦','◈','♥','◇']]
const firstLocks=lockCloverGrid(lockGrid,{},[25,50,100])
assert.deepEqual(firstLocks.newLocks,[0,1,7])
assert.deepEqual(firstLocks.values,{0:25,1:50,7:100})
const respinGrid=[['7','✦','☘','◈','♥'],['✦','◈','7','7','♥'],['7','✦','◈','♥','◇']]
const nextLocks=lockCloverGrid(respinGrid,firstLocks.values,[75])
assert.deepEqual(nextLocks.newLocks,[2])
assert.equal(nextLocks.grid[0][0],'☘')
assert.equal(nextLocks.values[2],75)
assert.equal(nextLocks.values[7],100)
const jackpotLock=lockCloverGrid([['☘','☘','☘','7','7'],['7','7','7','7','7'],['7','7','7','7','7']],{},[
  {kind:'red',value:1},{kind:'major',value:cloverJackpotChips.major},{kind:'red',value:2}
])
assert.deepEqual(jackpotLock.kinds,{0:'red',1:'major',2:'red'})
const nearBonus=[19,19,10,10,10]
assert.equal(cabinetAnticipation('vault',nearBonus,false),1)
assert.equal(cabinetAnticipation('vault',[19,10,10,10,10],false),null)
assert.equal(cabinetDelay(1,1),0)
assert.ok(cabinetDelay(4,1)>cabinetDelay(2,1))
const endOfLastReel=reelMs+cabinetDelay(4,1)
assert.ok(cabinetStep(reelMs+200,4,0,10,20,1)>cabinetStep(reelMs,4,0,10,20,1))
assert.ok(cabinetStep(endOfLastReel-100,4,0,10,20,1)<cabinetStep(endOfLastReel,4,0,10,20,1))
assert.equal(cabinetStep(endOfLastReel,4,0,10,20,1)%20,10)
assert.equal(cabinetDelay(3,1)-cabinetDelay(2,1)+156,2000)
const mummyGrid=[['✷','✷','✷','△','✦'],['△','✦','☾','✷','◈'],['✦','△','✷','◈','⌬']]
const mummyLine=cabinetWins('vault',mummyGrid).filter(win=>win.line===1)
assert.equal(cabinetWinPayout('vault',50,mummyLine),200)
assert.equal(cabinetWinPayout('vault',100,mummyLine),400)

const expansion=expandCabinetSymbol([['☾','✷','☾'],['△','✷','✦'],['✦','◈','☾']],'✷')
assert.deepEqual(expansion.expanded,[1])
assert.deepEqual(expansion.grid,[['☾','✷','☾'],['△','✷','✦'],['✦','✷','☾']])
assert.equal(cabinetDisplaySymbol('citadel',0,0,1,[[],['historic-grid'],[]]),'historic-grid')
for(const variant of Object.keys(cabinetGames)){
  const s=newState();let starting=s.chips
  assert.equal(gameAction(s,{action:'slots',bet:25,variant}),undefined)
  const {payout,grid,stops}=s.last
  assert.deepEqual(grid,cabinetGrid(variant,stops))
  const cloverAward=variant==='clover'&&!s.last.featureStarted?s.last.featureTotal??0:0
  assert.equal(payout,cabinetWinPayout(variant,25,cabinetWins(variant,grid))+cloverAward)
  assert.equal(s.chips,starting-25)
  assert.equal(collectSlot(s,Infinity),true)
  assert.equal(s.chips,starting-25+payout)
  assert.equal(collectSlot(s,Infinity),false)
}
for(const variant of [undefined,'vault','fairy','clover']){
  const highStake=newState();highStake.chips=10000
  assert.equal(gameAction(highStake,{action:'slots',bet:10000,variant}),undefined)
  assert.equal(highStake.chips,0)
  if(variant) assert.equal(highStake.last.bet,10000)
}
let testedUntriggeredCloverSpin=false
for(let attempt=0;attempt<100&&!testedUntriggeredCloverSpin;attempt++){
  const s=newState()
  assert.equal(gameAction(s,{action:'slots',bet:25,variant:'clover'}),undefined)
  if(!s.last.featureStarted&&s.last.clovers>0){
    assert.deepEqual(s.last.cloverValues,{})
    assert.deepEqual(s.last.cloverKinds,{})
    assert.equal(s.last.featureTotal,0)
    assert.equal(s.last.payout,cabinetWinPayout('clover',25,cabinetWins('clover',s.last.grid)))
    testedUntriggeredCloverSpin=true
  }
  assert.equal(collectSlot(s,Infinity),true)
}
assert.ok(testedUntriggeredCloverSpin,'a clover spin with fewer than five symbols must not award clover values')
const s=newState()
s.freeVault={remaining:20,bet:25,symbol:'✷',won:50}
s.chips+=50 // Simulate a bonus started before wins were held until the end.
let winsHeld=0
for(let attempt=0;attempt<80&&s.freeVault;attempt++){
  assert.equal(gameAction(s,{action:'slots',bet:100,variant:'vault'}),undefined)
  assert.equal(s.last.free,true)
  assert.equal(s.last.bet,25)
  assert.equal(s.chips,1050)
  winsHeld+=s.last.payout
  assert.equal(collectSlot(s,s.pendingSlot.until-1),false)
  assert.equal(collectSlot(s,Infinity),true)
  assert.equal(s.chips,1050+(s.freeVault?0:winsHeld))
  assert.equal(collectSlot(s,Infinity),false)
}
assert.equal(s.freeVault,null)
assert.ok(winsHeld>0)
assert.equal(s.last.freeTotal,50+winsHeld)
const fairyScreenshot=[
  ['☾','✿','♢','☾','♢'],
  ['❀','♢','♧','✿','❀'],
  ['♢','❂','✿','♢','♢']
]
const fairyScreenshotWins=cabinetWins('fairy',fairyScreenshot)
assert.equal(fairyScreenshotWins.length,1)
assert.equal(cabinetWinPayout('fairy',50,fairyScreenshotWins),25)
for(const symbol of ['♢','☾','♧','✿','❀']){
  const grid=[[symbol,symbol,symbol,'-','-'],Array(5).fill('-'),Array(5).fill('-')]
  const line=cabinetWins('fairy',grid).filter(win=>win.line===1)
  assert.equal(cabinetWinPayout('fairy',50,line),25)
}
const fairy=newState()
fairy.freeFairy={bet:25,remaining:2,columns:[1,2,3],won:0}
assert.equal(gameAction(fairy,{action:'slots',bet:100,variant:'fairy'}),undefined)
assert.equal(fairy.last.bet,25)
assert.equal(fairy.last.awarded,0)
assert.deepEqual(fairy.last.expanded,[1,2,3])
assert.ok(fairy.last.grid.every(row=>row.slice(1,4).every(symbol=>symbol==='❂')))
assert.ok(fairy.last.payout>0)
const firstFairyWin=fairy.last.payout
assert.equal(fairy.chips,1000)
assert.equal(collectSlot(fairy,Infinity),true)
assert.equal(fairy.chips,1000)
assert.equal(gameAction(fairy,{action:'slots',variant:'fairy'}),undefined)
assert.deepEqual(fairy.last.previousWilds,[1,2,3])
assert.equal(fairy.freeFairy,null)
assert.equal(fairy.last.freeTotal,firstFairyWin+fairy.last.payout)
assert.equal(fairy.chips,1000)
assert.equal(collectSlot(fairy,fairy.pendingSlot.until-1),false)
assert.equal(collectSlot(fairy,Infinity),true)
assert.equal(fairy.chips,1000+fairy.last.freeTotal)
assert.equal(collectSlot(fairy,Infinity),false)
const lockState=newState(),lockStarting=lockState.chips
lockState.cloverFeature={bet:25,values:Object.fromEntries(Array.from({length:15},(_,i)=>[i,1])),respins:1,spinsPlayed:0}
assert.equal(gameAction(lockState,{action:'slots',bet:100,variant:'clover'}),undefined)
assert.equal(lockState.last.featureSpin,true);assert.equal(lockState.last.free,undefined);assert.equal(lockState.last.bet,25)
assert.equal(lockState.last.featureComplete,true);assert.equal(lockState.cloverFeature,null)
assert.equal(lockState.last.cloverLockedBefore[0],1);assert.equal(lockState.last.cloverValues[0],1)
assert.ok(lockState.last.grid.flat().every(symbol=>symbol==='☘'))
assert.equal(lockState.last.featureValueSum,15);assert.equal(lockState.last.featureTotal,30)
assert.equal(lockState.last.fullBoard,true);assert.equal(lockState.last.payout,lockState.last.featureTotal)
assert.equal(lockState.chips,lockStarting)
assert.equal(collectSlot(lockState,Infinity),true);assert.equal(lockState.chips,lockStarting+lockState.last.payout)
assert.equal(collectSlot(lockState,Infinity),false)
const grandState=newState(),grandStarting=grandState.chips
grandState.cloverFeature={bet:25,values:Object.fromEntries(Array.from({length:15},(_,i)=>[i,1])),
  kinds:{0:'red',1:'red',2:'red'},respins:1,spinsPlayed:0}
assert.equal(gameAction(grandState,{action:'slots',bet:100,variant:'clover'}),undefined)
assert.equal(grandState.last.grandWon,true)
assert.equal(grandState.last.fullBoard,true)
assert.equal(grandState.last.featureTotal,2*(cloverJackpotChips.grand+15))
assert.equal(collectSlot(grandState,Infinity),true)
assert.equal(grandState.chips,grandStarting+grandState.last.featureTotal)
const guardedLock=newState();guardedLock.chips=0
guardedLock.cloverFeature={bet:25,values:{0:25},respins:3,spinsPlayed:0}
assert.equal(gameAction(guardedLock,{action:'reset'}),'Neustart ist möglich, wenn kein Mindesteinsatz mehr verfügbar ist.')
const exact=JSON.parse(await readFile(new URL('../docs/slot-exact-balanced.json',import.meta.url)))
const sim=JSON.parse(await readFile(new URL('../docs/slot-audit-balanced.json',import.meta.url)))
for(const row of sim){
  if(row.variant==='fairy'){
    assert.ok(row.rtp>0&&row.featureRounds>0)
    continue
  }
  const e=exact[row.variant]
  if(!['vault','clover'].includes(row.variant)) assert.ok(e.rtp>=.94&&e.rtp<=.97,row.variant+' exact target RTP')
  assert.ok(Math.abs(row.rtp-e.rtp)<4*row.sd/Math.sqrt(row.paidRounds),row.variant+' simulation disagrees with exact RTP by >4 SE')
  assert.ok(Math.abs(row.paidHit-e.paidHit)<.01,row.variant+' hit frequency')
  if(e.paidNetWin!=null) assert.ok(Math.abs(row.paidNetWin-e.paidNetWin)<.01,row.variant+' net-win frequency')
  assert.ok(Math.abs(row.bonusTrigger-e.bonusTrigger)<.002,row.variant+' bonus frequency')
}
console.log('PASS: slot payouts, free-spin trigger/honored wager, persisted display, idempotent collection, exact RTP targets and simulation agreement')

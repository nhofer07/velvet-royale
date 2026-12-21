import assert from 'node:assert/strict'
import {rouletteNumberFromDigest,wheel,shuffledDeck,blackjackPayout} from '../src/games.mjs'
import {feltFields,rouletteMultiplier} from '../public/effects.mjs'
const digest=(...words)=>{
  const b=new ArrayBuffer(4*words.length),v=new DataView(b)
  words.forEach((word,index)=>v.setUint32(index*4,word))
  return b
}
const limit=2**32-(2**32%37)
for(let n=0;n<37;n++){
  assert.equal(rouletteNumberFromDigest(digest(n)),n)
  assert.equal(rouletteNumberFromDigest(digest(limit-37+n)),n)
  assert.equal(rouletteNumberFromDigest(digest(0xffffffff,n)),n)
}
assert.equal(rouletteNumberFromDigest(digest(limit,0xffffffff)),null)
const counts=Array(37).fill(0)
const rounds=37000
for(let i=0;i<rounds;i++) counts[await wheel('roulette-statistical-test-key',i)]++
assert.ok(counts.every(count=>count>0))
const expected=rounds/37
const chi2=counts.reduce((sum,n)=>sum+(n-expected)**2/expected,0)
// Fixed deterministic key/sample. A very generous sanity bound is not a
// replacement for the exact rejection mapping checked above.
assert.ok(chi2<80,'Roulette chi-square: '+chi2)
for(const field of Object.keys(feltFields)){
  const payout=Array.from({length:37},(_,n)=>rouletteMultiplier(field,n)).reduce((a,b)=>a+b,0)
  assert.equal(payout,36,field+' EU roulette return')
}
const first=Array(52).fill(0)
for(let i=0;i<4000;i++){
  const shoe=shuffledDeck()
  assert.equal(shoe.length,52)
  assert.equal(new Set(shoe).size,52)
  first[shoe.at(-1)]++
  const drawn=[]
  while(shoe.length) drawn.push(shoe.pop())
  assert.equal(new Set(drawn).size,52)
  assert.ok(drawn.every(card=>card>=0&&card<52&&Number.isInteger(card)))
}
assert.ok(first.every(n=>n>0))
assert.equal(blackjackPayout(20,[0,9],[7,8]),50) // natural 3:2
assert.equal(blackjackPayout(20,[0,9],[13,22]),20) // natural push
assert.equal(blackjackPayout(20,[0,9],[7,8],false),40) // split 21 is not natural
assert.equal(blackjackPayout(20,[7,9,13],[0,9]),0) // dealer natural vs nonnatural
assert.equal(blackjackPayout(20,[9,8,7],[9,8,7]),0) // player bust first
console.log('PASS: exact 37-way mapping, rejection edge cases, '+rounds+' HMAC rounds (chi-square '+chi2.toFixed(2)+'), all roulette payout fields, 4000 full card shoes, blackjack settlement cases')
console.log('Roulette counts:',counts.join(', '))

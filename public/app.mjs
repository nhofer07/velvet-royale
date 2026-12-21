import {roomRealtime} from '/realtime.mjs'
import {symbols,pockets,redNumbers,roulettePose,reelStep,wheelMs,reelMs,seats,drinks,buffetMenu,nutritionAt,bodyShapeOf,alcoholLevel,loungeOffers,revueDancers,barServiceStopped,barRefusal,mod,clamp,denominations,tableDenominations,rouletteBetLimit,feltFields,cardTotal,cabinetGames,cabinetSelection,defaultCabinetGame,gestureDuration,emotes} from '/effects.mjs'

const $=(id)=>document.getElementById(id)
const dialog=$('dialog'), body=$('dialog-body'), emoteMenu=$('emote-menu')
let localEmote=null
const names={slots:'Slots',roulette:'Roulette',blackjack:'Blackjack',bar:'Velvet Bar',buffet:'Royale Buffet',lounge:'Velvet Loge'}
const choices=denominations
const gameChoices=game=>game==='blackjack'||game==='roulette'?tableDenominations:choices
const num=new Intl.NumberFormat('de-AT')
const chipAmount=chips=>num.format(chips)+' Chips'
const inviteCode=new URLSearchParams(location.search).get('join')?.trim().toUpperCase() ?? ''
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const initial={chips:1000,rounds:0,wins:0,resets:0,hand:null,pending:null,last:null}
let state=initial, profile=null, room=null, players=[], nowOffset=0, world=null
let worldLoading=true, pendingStation=null
let position={x:0,z:4.52,heading:Math.PI,moving:false,jump:0}
let current=null, bet=25, busy=false, revision=0, rendered=null, audio=null
let seat=null, nearest=null, tableRound=null, wheelView=null, slotsView=null
let blackjackTable=null, rouletteWindow=null, barLockedUI=false
let rouletteMoves=[], rouletteSending=false
let blackjackBets=[], blackjackSending=false, loungeDisplayed=false
let talkingDancer=null, loungeReserved=false, avatarPreview=false
let announcedRound=null
let cabinetGame=defaultCabinetGame, cabinetMode='game'
try{
  const saved=localStorage.getItem('velvet-cabinet')
  if(cabinetSelection.includes(saved)) cabinetGame=saved
}catch{}
let pollTimer=null, pollBusy=false, realtime=null, links=0
let lastRoomPoll=-Infinity
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
const tones={slots:0,roulette:0}
const field=pockets.map(n=>n===0?'#287555':redNumbers.has(n)?'#a14358':'#25202b')
const sectors=field.map((c,i)=>`${c} ${i*360/37}deg ${(i+1)*360/37-.65}deg, #c18b50 ${(i+1)*360/37-.65}deg ${(i+1)*360/37}deg`).join(',')
let profileMode='register', err='', info='', noticeTimer=0, sound=false, lastHeard=0
let pendingInvite=/^[A-Z2-9]{6}$/.test(inviteCode) ? inviteCode : ''
try {sound=localStorage.getItem('velvet-sound')==='on'} catch {}
async function api(route, data){
  const began=Date.now()
  const res=await fetch('/api/'+route,data===undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const result=await res.json()
  if(!res.ok) throw new Error(result.error||'Die Verbindung wurde unterbrochen.')
  result.transit=Math.min(325,(Date.now()-began)/2)
  return result
}
function showToast(message,duration=2900){
  $('toast').textContent=message
  clearTimeout(noticeTimer)
  noticeTimer=setTimeout(()=>$('toast').textContent='',duration)
}
function updateSound(){
  $('sound').textContent=sound?'Ton an':'Ton aus'
  $('sound').setAttribute('aria-pressed',String(sound))
}
function tone(high=true){
  if(!sound) return
  try {
    audio ??= new AudioContext()
    if(audio.state==='suspended') void audio.resume()
    for(let i=0;i<(high?3:1);i++){
      const oscillator=audio.createOscillator(), gain=audio.createGain()
      oscillator.type='sine'; oscillator.frequency.value=(high?[440,554,659]:[245])[i]
      const start=audio.currentTime+i*.06
      gain.gain.setValueAtTime(.052,start);gain.gain.exponentialRampToValueAtTime(.001,start+.21)
      oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(start);oscillator.stop(start+.23)
    }
  } catch {}
}
$('sound').onclick=()=>{
  sound=!sound; try{localStorage.setItem('velvet-sound',sound?'on':'off')}catch{}
  updateSound();tone()
}
updateSound()
function sync(data){
  const old=room, oldState=state, previousProfileId=profile?.id
  if('profile' in data) profile=data.profile
  // Guest identity may first be allocated by a game action without a room
  // change. The 3D table must know that player's ID before painting cards.
  if(profile?.id!==previousProfileId) world?.setIdentity(profile,room,false)
  if(data.state){
    state=data.state
    if(bodyShapeOf(oldState)!==bodyShapeOf(state)) world?.setBodyShape(bodyShapeOf(state))
  }
  if('room' in data) room=data.room
  if(typeof data.serverTime==='number') nowOffset=data.serverTime+(data.transit??0)-Date.now()
  if(old!==room||('profile' in data&&data.profile===null)){
    players=[];tableRound=null;wheelView=null;slotsView=null;lastRoomPoll=-Infinity
    blackjackTable=null;rouletteWindow=null;localEmote=null
    realtime?.close();realtime=null
    if(room&&profile&&typeof RTCPeerConnection==='function'){
      realtime=roomRealtime(profile.id,signal=>api('signal',signal),
        (id,move)=>world?.movePeer(id,move),count=>{links=count;paintTop()})
    }
    if(seat) setSeat(null)
    world?.setIdentity(profile,room,Boolean(room))
    updateBlackjackView()
    clearTimeout(pollTimer)
    pollTimer=setTimeout(poll,0)
  }
  if(data.players) players=data.players
  if(data.players||old!==room) world?.updatePeers(players)
  if(data.players) realtime?.update(players,data.signals)
  if('tableRound' in data) tableRound=data.tableRound
  if(data.rouletteWindow) rouletteWindow=data.rouletteWindow
  if('blackjackTable' in data) {
    const next=data.blackjackTable
    if(next?.version!==blackjackTable?.version||next?.id!==blackjackTable?.id){
      blackjackTable=next
      if(next?.phase==='betting'&&next.id!==announcedRound&&seats[seat]?.game==='blackjack'){
        announcedRound=next.id
        if(sound&&'speechSynthesis' in window){
          const utterance=new SpeechSynthesisUtterance('Einsätze bitte.')
          utterance.lang='de-AT';utterance.rate=.9
          speechSynthesis.speak(utterance)
        }
      }
      updateBlackjackView()
    }
  }
  if(data.table) startWheel(data.table.number,data.table.color,Math.max(0,Date.now()+nowOffset-data.table.starts),true)
  if(oldState.hand!==state.hand && (oldState.hand||state.hand) || oldState.last?.at!==state.last?.at && state.last?.game==='blackjack'){
    if(current==='blackjack'||seats[seat]?.game==='blackjack') updateBlackjackView()
  }
  if(oldState.lounge?.expires!==state.lounge?.expires||oldState.lounge?.until!==state.lounge?.until)
    updateLounge()
  if(oldState.buzz?.until!==state.buzz?.until) {
    world?.setBuzz(state.buzz&&{...state.buzz,until:state.buzz.until-nowOffset})
    const amount=state.buzz?Math.min(state.buzz.level/4.5,1):0
    $('buzz-effect').style.setProperty('--buzz',amount.toFixed(2))
    if(amount) $('buzz-effect').hidden=false
  }
  if(state.last?.at && state.last.at!==lastHeard){
    if(current==='blackjack' && state.last.game==='blackjack') tone(state.last.net>0)
    lastHeard=state.last.at
  }
  paintTop()
}
const now=()=>performance.now()
function startWheel(number,color,age=0,shared=false){
  const elapsed=reduce?wheelMs:age
  wheelView={number,color,started:now()-elapsed,shared}
  world?.spinWheel(number,elapsed)
}
function running(game){
  if(game==='slots') return Boolean(state.pendingSlot||slotsView&&now()-slotsView.started<slotsView.duration)
  if(game==='roulette') return Boolean(wheelView&&now()-wheelView.started<wheelMs)
  return false
}
function paintTop(){
  const credit=state.chips-(!state.pendingSlot&&slotsView&&now()-slotsView.started<slotsView.duration?slotsView.payout??0:0)
  $('balance').textContent=$('fullscreen-balance').textContent=num.format(credit)
  world?.setCabinetCredit(credit)
  $('profile-label').textContent=profile?.name ?? 'Profil'
  $('open-profile').querySelector('.mini-avatar').textContent=(profile?.name??'V').charAt(0).toUpperCase()
  $('group-title').textContent=room?`Gruppe ${room}`:'Zusammen spielen'
  $('group-caption').textContent=room?`${players.length+1} online${links?' · '+links+' live':''}`:'Gruppe per Code beitreten'
  $('floor-status').textContent=room?`GRUPPE ${room}`:'CASINO GEÖFFNET'
}
function modal(title,kicker,content){
  const focus=document.activeElement?.dataset.focus
  body.innerHTML=`<button class="close" aria-label="Fenster schließen" data-action="close">×</button><div class="eyebrow">${kicker}</div><h2 class="modal-title">${title}</h2>${content}<div id="form-message" role="status" class="form-message${err?' error':''}" ${err||info?'':'hidden'}>${esc(err||info)}</div>`
  if(focus) body.querySelector(`[data-focus="${focus}"]`)?.focus()
}
function open(page){
  const station=Object.hasOwn(names,page)
  if(station && world && seats[seat]?.game!==page){
    navigate(page)
    return
  }
  if(dialog.open && (dialog.matches(':modal')===station)) dialog.close()
  current=page;err='';info=''
  if(page!=='buffet'){avatarPreview=false;world?.previewAvatar(false)}
  if(station&&!gameChoices(page).includes(bet)){bet=25;world?.setChip(bet)}
  if(page==='profile') profileMode=profile?.guest?'upgrade':'register'
  dialog.classList.toggle('game-dock',station&&Boolean(world))
  document.body.classList.toggle('at-station',station&&Boolean(seat))
  if(!station) world?.releaseLook()
  if(page==='blackjack') updateBlackjackView()
  if(page==='roulette'){clearTimeout(pollTimer);pollTimer=setTimeout(poll,0)}
  rendered=null
  paint()
  if(!dialog.open&&!(station&&world)) dialog.showModal()
}
function dismiss(){
  current=null;err='';info='';rendered=null;avatarPreview=false
  world?.previewAvatar(false)
  dialog.close()
  document.body.classList.remove('at-station')
  $('station-hud').hidden=true
  updateSeatPrompt()
}
dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
dialog.addEventListener('click',e=>{if(e.target===dialog && dialog.matches(':modal')) dismiss()})
$('open-room').onclick=$('group-tile').onclick=()=>open('room')
$('open-profile').onclick=()=>open('profile')
for(const b of document.querySelectorAll('[data-open]')) b.onclick=()=>navigate(b.dataset.open,b.dataset.chair)
$('near').onclick=()=>void seatAction(seat??nearest)
const hallToggle=$('hall-toggle'), hallPanel=$('hall-panel')
function setHallExpanded(expanded){
  hallPanel.hidden=!expanded
  hallPanel.parentElement.classList.toggle('hall-collapsed',!expanded)
  hallToggle.setAttribute('aria-expanded',String(expanded))
  hallToggle.setAttribute('aria-label',expanded?'Spielhalle einklappen':'Spielhalle öffnen')
}
hallToggle.onclick=()=>setHallExpanded(hallPanel.hidden)
const fullscreen=$('game-fullscreen'), viewport=$('viewport')
function updateFullscreen(){
  const active=document.fullscreenElement===viewport||viewport.classList.contains('game-expanded')
  fullscreen.setAttribute('aria-label',active?'Vollbild verlassen':'Vollbild')
  fullscreen.setAttribute('aria-pressed',String(active))
}
function expandGame(expanded){
  viewport.classList.toggle('game-expanded',expanded)
  document.body.classList.toggle('game-expanded-page',expanded)
  updateFullscreen()
}
fullscreen.onclick=async()=>{
  if(document.fullscreenElement===viewport){await document.exitFullscreen();return}
  if(viewport.classList.contains('game-expanded')){expandGame(false);return}
  if(document.fullscreenEnabled){
    try{await viewport.requestFullscreen();return}catch{}
  }
  expandGame(true)
}
document.addEventListener('fullscreenchange',updateFullscreen)
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&viewport.classList.contains('game-expanded')&&!dialog.open&&!emoteMenu.open
    &&!document.pointerLockElement) expandGame(false)
})

function toggleEmotes(){
  if(emoteMenu.open){emoteMenu.close();return}
  if(dialog.open||!world) return
  world.releaseLook()
  emoteMenu.showModal()
}
$('open-emotes').onclick=toggleEmotes
$('close-emotes').onclick=()=>emoteMenu.close()
function startEmote(name){
  if(currentEmote()?.name==='smoke') return
  localEmote={name,id:crypto.randomUUID(),started:performance.now()}
  world?.playEmote(localEmote)
  realtime?.motion(position,localEmote)
  if(emotes[name].feedback) showToast(emotes[name].feedback)
  if(room){clearTimeout(pollTimer);pollTimer=setTimeout(poll,0)}
}
$('emote-options').innerHTML=Object.entries(emotes).filter(([name])=>name!=='smoke').map(([name,emote])=>
  `<button class="second-button" type="button" value="${name}"><span aria-hidden="true">${emote.icon}</span>${emote.label}</button>`).join('')
$('emote-options').addEventListener('click',event=>{
  const button=event.target.closest('button')
  if(!button||!Object.hasOwn(emotes,button.value)) return
  emoteMenu.close()
  startEmote(button.value)
})
window.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase()
  if(!['b','z'].includes(key)||event.repeat||event.altKey||event.metaKey||event.ctrlKey||
    event.target instanceof HTMLElement&&event.target.closest('input,textarea,[contenteditable="true"]')) return
  if(key==='b'){event.preventDefault();toggleEmotes()}
  else if(world&&!dialog.open&&!emoteMenu.open){
    event.preventDefault()
    if(document.body.classList.contains('table-overhead')) world.toggleTableView()
    startEmote('smoke')
  }
})
function currentEmote(){
  return localEmote&&performance.now()-localEmote.started<gestureDuration(localEmote.name)?localEmote:null
}
function toggleTableView(){
  if(!['roulette','blackjack'].includes(seats[seat]?.game)) return
  world?.toggleTableView()
}
$('table-recenter').onclick=toggleTableView
window.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()!=='t'||e.repeat||dialog.open||emoteMenu.open||e.target instanceof HTMLElement&&e.target.closest('input,textarea')) return
  if(['roulette','blackjack'].includes(seats[seat]?.game)){e.preventDefault();toggleTableView()}
})
function navigate(game,chair){
  if(worldLoading){pendingStation={game,chair};showToast('Die 3D-Halle lädt …');return}
  if(!world){open(game);return}
  if(game==='lounge'&&!seat){
    if(!world.walkToRevue()){world.followEscort();return}
    showToast('Sprich eine Tänzerin an der Revue-Bühne an.')
    return
  }
  if(seat){
    if(seats[seat].game===game&&(!chair||chair===seat)) open(game)
    else showToast('Steh zuerst mit E auf.')
    return
  }
  if(!world.walkToStation(game,chair)){showToast('Alle Plätze an dieser Station sind besetzt.');return}
  nearest=null;updateSeatPrompt()
  showToast(`${names[game]} · Am freien Stuhl E drücken`)
}
function updateSeatPrompt(){
  const button=$('near')
  button.hidden=!seat&&!nearest
  button.textContent=seat?'Aufstehen (E)':nearest==='lounge-follow'?'Folgen (E)':
    nearest?.startsWith('revue-')?`${revueDancers[Number(nearest.slice(6))].name} ansprechen (E)`:'Sitzen (E)'
  $('table-recenter').hidden=!['roulette','blackjack'].includes(seats[seat]?.game)
  document.body.classList.toggle('seated',Boolean(seat))
}
function setSeat(id){
  if(!id){nearest=null;$('station-hud').hidden=true}
  seat=id
  world?.setSeat(id)
  updateLounge()
  world?.setChip(bet)
  if(seats[id]?.game==='roulette') drawRouletteChips()
  if(id==='slots-2'){
    if(cabinetGames[cabinetGame]?.dedicated) cabinetGame=defaultCabinetGame
    cabinetMode='game';updateCabinet()
  }else if(id==='slots-3'){
    cabinetMode='game';updateCabinet()
  }
  if(seats[id]?.game==='blackjack'){
    updateBlackjackView()
    if(state.hand) world?.blackjackChip(state.hand.bet)
    clearTimeout(pollTimer);pollTimer=setTimeout(poll,0)
  }
  updateSeatPrompt()
}
async function seatAction(id){
  if(!id||busy) return
  if(seat){
    const was=seat
    setSeat(null);dismiss();world?.lockLook()
    if(room) await task(async()=>{
      try{await api('stand',{})}
      catch(error){setSeat(was);open(seats[was].game);throw error}
    },true)
    return
  }
  if(id==='lounge-follow'){world?.followEscort();return}
  if(id.startsWith('revue-')){talkToDancer(Number(id.slice(6)));return}
  if(id!==nearest) return
  await task(async()=>{
    if(room) await api('sit',{seat:id})
    if(['roulette','blackjack'].includes(seats[id].game)&&!room) await guest()
    if(id==='lounge-0'){
      try{sync(await api('game',{action:'lounge-start'}))}
      catch(error){
        if(room) await api('stand',{})
        throw error
      }
    }
    setSeat(id)
    clearTimeout(noticeTimer)
    $('toast').textContent=''
    open(seats[id].game)
  },true)
}
function setMessage(message,isError=false){
  if(isError) err=message;else info=message
  const p=world&&seat?$('station-text'):$('form-message')
  if(p&&message){p.textContent=message;p.hidden=false;p.classList.toggle('error',isError)}
  if(p&&!message&&!seat) p.hidden=true
}
function drawProfile(){
  if(profile && !profile.guest){
    modal(esc(profile.name),'DEIN PROFIL',`<p class="desc">Dein Fortschritt wird automatisch gespeichert.</p><div class="people"><span class="person">${num.format(state.chips)} Chips</span><span class="person">${state.rounds} Runden</span><span class="person">${state.wins} gewonnen</span><span class="person">${state.resets} Neustarts</span></div>${resetButton()}<div class="divider"></div><button class="second-button" data-action="logout">Abmelden</button>`)
    return
  }
  const login=profileMode==='login', upgrade=profileMode==='upgrade'
  const formId=login?'login':upgrade?'upgrade':'register'
  modal(login?'Anmelden':upgrade?'Gastprofil sichern':'Profil erstellen','DEIN SPIELSTAND',`
    <p class="desc">${login?'Öffne deinen gespeicherten Spielstand.':upgrade?'Behalte deine Chips und melde dich später auf einem anderen Laptop an.':'Wähle einen Profilnamen und ein Passwort für deinen Spielstand.'}</p>
    <form class="form" data-form="${formId}">
      <label>Profilname<input name="name" minlength="2" maxlength="20" required autocomplete="username" value="${upgrade?esc(profile.name):''}"></label>
      <label>Passwort<input name="password" type="password" minlength="8" maxlength="100" required autocomplete="${login?'current-password':'new-password'}" placeholder="Mindestens 8 Zeichen"></label>
      <button class="gold-button" type="submit">${login?'Anmelden':upgrade?'Spielstand sichern':'Profil erstellen'}</button>
    </form>
    <div class="divider"></div>
    <div class="flex">
      <button class="second-button" data-action="profile-mode" value="${login?(profile?.guest?'upgrade':'register'):'login'}">${login?(profile?.guest?'Gastprofil sichern':'Profil erstellen'):'Schon ein Konto?'}</button>
      ${profile?'': '<button class="second-button" data-action="guest">Als Gast spielen</button>'}
    </div>`)
}
function drawRoom(){
  if(room){
    modal('Deine Gruppe','MULTIPLAYER',`
      <p class="desc">Teile den Einladungslink oder den Code mit deinen Freunden. Im Casino seht ihr euch live.</p>
      <div class="flex split"><strong class="code">${esc(room)}</strong><button class="gold-button" data-action="copy">Einladungslink kopieren</button></div>
      <div class="people" id="people"></div>
      <div class="divider"></div>
      <button class="second-button" data-action="leave">Gruppe verlassen</button>`)
    drawPeople()
    return
  }
  modal('Zusammen spielen','MULTIPLAYER',`
    <p class="desc">Erstelle einen Gruppenraum oder tritt mit einem sechsstelligen Code bei.</p>
    ${profile?'': '<form class="form" id="room-name-form"><label>Dein Gastname (optional)<input id="room-name" maxlength="20" placeholder="Gast" autocomplete="nickname"></label></form><div class="divider"></div>'}
    <form class="flex" data-form="join"><input class="room-input" maxlength="6" minlength="6" spellcheck="false" aria-label="Gruppencode" name="code" placeholder="ABC123" value="${esc(pendingInvite)}" required><button class="gold-button" type="submit">Beitreten</button></form>
    <div class="divider"></div>
    <button class="second-button" data-action="create">Gruppe erstellen</button>`)
}
function drawPeople(){
  const target=$('people')
  if(target) target.innerHTML=[profile?.name?profile.name+' (du)':'Du',...players.map(p=>p.name)].map(n=>`<span class="person">${esc(n)}</span>`).join('')
}
function canReset(){
  return state.chips<10&&!state.hand&&!state.pending&&!state.pendingSlot&&!state.blackjackRoom
    &&!state.freeVault?.remaining&&!state.freeFairy?.remaining&&!state.cloverFeature?.respins&&!state.cloverFeature?.remaining&&!running('slots')&&!running('roulette')
}
function resetButton(){
  return canReset()?'<button class="gold-button reset-button" data-action="reset">Neustart mit 1.000 Chips</button>':''
}
const resultText=r=>r.free&&r.net===0?'Kein Gewinn':r.net>0?`+${num.format(r.net)} Chips Gewinn`:r.net<0?`−${num.format(-r.net)} Chips`:'Einsatz zurück'
const payoutText=r=>r?.payout>0?`${num.format(r.payout)} Chips ausgezahlt · ${resultText(r)}`:r?.net<0?`0 Chips ausgezahlt · ${resultText(r)}`:r?resultText(r):''
const suit=['♠','♥','♣','♦'], ranks=['A','2','3','4','5','6','7','8','9','10','B','D','K']
function cards(data){
  return data.map(c=>c===null?'<span class="card back">♠</span>':`<span class="card ${Math.floor(c/13)%2?'red':''}">${ranks[c%13]}${suit[Math.floor(c/13)]}</span>`).join('')
}
function drawGame(){
  const game=current
  if(game==='bar') barLockedUI=barServiceStopped(state.buzz,Date.now()+nowOffset)
  const result=state.last?.game===game?state.last:null
  const hand=state.hand
  const physical=Boolean(world&&seat)
  const animating=running(game)
  const locked=game==='roulette'?!canWager():Boolean(hand||state.pending||state.pendingSlot||animating)
  const chips=gameChoices(game).map(b=>`<button class="chip-choice" data-action="bet" data-focus="b${b}" value="${b}" aria-pressed="${b===bet}" ${locked||state.chips<b?'disabled':''}>${b}</button>`).join('')
  const bonusTotal=result?.freeTotal!=null?` · Freispiel-Serie: ${num.format(result.freeTotal)} Chips`:result?.featureComplete?` · Lock & Win: ${chipAmount(result.featureTotal)}`:''
  const resultHtml=result&&!animating&&!(game==='blackjack'&&hand)&&!(game==='roulette'&&state.pending)?`<div class="result${result.net>0?' gain':''}" role="status">${game==='roulette'?payoutText(result):resultText(result)}${bonusTotal}</div>`:''
  const switchHint=hand && game!=='blackjack' && game!=='bar'?'<p class="rules">Deine Blackjack-Hand wartet am Blackjack-Tisch.</p>':''
  const rouletteHint=state.pending && game!=='roulette' && game!=='bar'?'<p class="rules">Dein Roulette-Einsatz wartet auf die Kugel.</p>':''
  const start=(label)=>`<button class="gold-button" data-action="play" data-focus="play" ${locked||state.chips<bet?'disabled':''}>${label}</button>`
  let content
  if(game==='slots'){
    const reelValues=result?.reels??['♛','7','◇']
    content=`
      ${physical?'<p class="desc">Klick auf den Automaten, um die Walzen zu starten.</p>':`<div class="reels">${reelValues.map((v,lane)=>`<div class="reel" data-lane="${lane}">${symbols.map(symbol=>`<span ${symbol===v?'':'hidden'}>${symbol}</span>`).join('')}</div>`).join('')}</div>`}
      <div class="flex bet-row" aria-label="Einsatz">${chips}</div>${start('Walzen starten')}
      <p class="rules">Drei gleiche Symbole zahlen 12×, drei Siebener 25×. Zwei gleiche Symbole nebeneinander zahlen 2×.</p>`
  }else if(game==='roulette'){
    const colorLabels={red:'Rot',black:'Schwarz',zero:'Null'}
    const number=animating?'·':wheelView?.number??result?.number??'·'
    content=`<div class="wheel-board${physical?' table-status':''}">${physical?'':`<div class="wheel" style="--wheel-sectors:conic-gradient(${sectors})"><div class="wheel-disc"></div><span class="wheel-ball" hidden></span><b class="${wheelView?.color??result?.color??''}">${number}</b></div>`}
      <div><strong>${room?'Gemeinsame Kugel':'Einzelrunde'}${physical&&number!=='·'?esc(' · '+number):''}</strong><p id="countdown" class="rules"></p></div></div>
      ${physical?'<p class="desc">Klick auf Rot, Schwarz oder 0 auf dem Filz, um Chips zu setzen.</p>':''}
      <div class="flex bet-row" aria-label="Chipwert">${chips}</div>
      <div class="flex colors">${Object.entries(colorLabels).map(([v,n])=>`<button class="color-choice ${v}" data-action="roulette-bet" data-focus="${v}" value="${v}" ${locked?'disabled':''}>${n}</button>`).join('')}</div>
      <p class="rules">${num.format(wagered(rouletteBets()))} Chips gesetzt</p>
      <button class="second-button" data-action="roulette-undo" ${locked||!rouletteBets().length?'disabled':''}>Letzten Chip zurücknehmen</button>
      <p class="rules">Rot und Schwarz zahlen 2×, die grüne Null 36×.</p>`
  }else if(game==='buffet'){
    const vitals=nutritionAt(state,Date.now()+nowOffset)
    content=`<p class="rules">Sättigung ${Math.round(vitals.food)} % · Alkohol ${Math.round(alcoholLevel(state.buzz,Date.now()+nowOffset)*100)} %</p>
      <div class="drink-menu">${Object.entries(buffetMenu).map(([id,dish])=>
        `<button class="second-button" data-action="buffet" value="${id}" ${dish.price>state.chips||dish.strength&&barServiceStopped(state.buzz,Date.now()+nowOffset)?'disabled':''}>
          <span>${dish.name}</span><strong>${dish.price} Chips</strong></button>`).join('')}</div>`
  }else if(game==='lounge'){
    content='<p class="desc">Die Tänzerinnen nehmen Buchungen direkt an der Bühne an.</p>'
  }else if(game==='blackjack'){
    const dealer=hand?[...hand.dealer,null]:result?.dealer??[]
    const player=hand?.player??result?.player??[]
    content=`${physical?`<p class="desc">${hand?`Deine Hand hat <strong>${hand.p}</strong> Punkte. Zieh eine Karte oder halte.`:result?`Du ${result.p} · Dealer ${result.d}`:'Klick auf „Geben“ am Tisch. Der Dealer legt die Karten vor dir aus.'}</p>`:`<div class="felt"><div class="hand-label">Dealer ${hand?'':result?.d??''}</div><div class="cards">${cards(dealer)}</div><div class="hand-label">Deine Hand ${hand?.p??result?.p??''}</div><div class="cards">${cards(player)}</div></div>`}
      ${hand?`<div class="flex bet-row"><button class="gold-button" data-action="hit" data-focus="hit">Karte ziehen</button><button class="second-button" data-action="stand" data-focus="stand">Halten</button></div>`:`<div class="flex bet-row" aria-label="Einsatz">${chips}</div>${start('Karten geben')}`}
      <p class="rules">Komm näher an 21 als der Dealer. Der Dealer hält ab 17. Blackjack zahlt 3:2.</p>`
  }else{
    content=`<p class="desc">Bestell per Klick auf ein Glas oder über die Karte.</p>
      <div class="drink-menu">${Object.entries(drinks).map(([id,d])=>`<button class="second-button" data-action="drink" value="${id}" ${d.price>state.chips||d.strength&&barLockedUI?'disabled':''}><span>${d.name}</span><strong>${d.price} Chips</strong></button>`).join('')}</div>
      <p class="rules" id="buzz-status"></p>`
  }
  modal(names[game],game==='bar'?'GETRÄNKE':'VIRTUELLE CHIPS',`${content}${resultHtml}${switchHint}${rouletteHint}${resetButton()}
    ${seat?'<button class="text-button" data-action="stand-seat">Aufstehen (E)</button>':''}`)
  updateCountdown()
}
function sharedBlackjackMode(){return Boolean((room||seats[seat]?.game==='blackjack'||blackjackTable?.phase==='settled')&&!state.hand)}
function updateBlackjackView(){
  const shared=sharedBlackjackMode()
  world?.showSharedBlackjack(shared?blackjackTable:null,shared,Date.now()+nowOffset,state.chips)
  if(!shared) world?.showBlackjack(state.hand,state.last)
}
function blackjackDisplay(){
  if(!sharedBlackjackMode()){
    if(state.hand) return {total:state.hand.p,dealer:cardTotal(state.hand.dealer),status:'Du bist dran · Ziehen oder Halten'}
    const last=state.last
    if(last?.game==='blackjack'&&!last.tableRound)
      return {total:last.p,dealer:last.d,result:last,status:'Klicke auf Geben für die nächste Runde.'}
    return {status:`Chip ${bet} · Klicke auf Geben.`}
  }
  const table=blackjackTable
  if(!table) return {status:`Chip ${num.format(bet)} · Klicke auf deinen Einsatzkreis.`}
  const own=table.players.find(p=>p.id===profile?.id)
  const turn=table.players.find(p=>p.id===table.turn)
  const display={total:own?.total,dealer:table.dealerTotal??(table.dealer?.length?cardTotal(table.dealer):null)}
  if(table.phase==='betting')
    return {...display,status:own?`${num.format(own.bet)} Chips gesetzt · Weitere Chips auf deinen Einsatzkreis`:`Chip ${num.format(bet)} · Klicke auf deinen Einsatzkreis.`}
  if(table.phase==='turn'){
    if(turn?.id!==profile?.id) return {...display,status:`${turn?.name??'Mitspieler'} ist dran.`}
    const hand=own.hands?.[own.activeHand]
    const actions=['Ziehen','Halten']
    if(state.chips>=(hand?.bet??own.bet)){
      if(own.canDouble) actions.push('Verdoppeln')
      if(own.canSplit) actions.push('Teilen')
    }
    const heading=hand?`Hand ${own.activeHand+1} von ${own.hands.length}`:'Du bist dran'
    return {...display,status:`${heading} · ${actions.join(' / ')}`}
  }
  if(table.phase==='dealer') return {...display,status:'Der Dealer spielt seine Hand.'}
  return {...display,result:own,status:'Nächste Runde · Chip auf deinen Einsatzkreis legen.'}
}
function paintTableResult(id,outcome,natural=false){
  const card=$(id+'-result')
  if(!outcome){card.hidden=true;return}
  const won=outcome.net>0
  const amount=outcome.payout??(outcome.bet!=null?outcome.bet+outcome.net:won?outcome.net*(natural?5/3:2):null)
  card.dataset.outcome=won?'win':outcome.net<0?'loss':'push'
  const labels={
    outcome:won?(natural?'Blackjack!':'Gewonnen'):outcome.net<0?'Verloren':id==='blackjack'?'Gleichstand':'Einsatz zurück',
    payout:won||outcome.net===0&&amount!=null?`${num.format(amount)} Chips ausgezahlt`:outcome.net<0?`−${num.format(-outcome.net)} Chips`:'Einsatz zurück',
    profit:won?`+${num.format(outcome.net)} Chips Gewinn`:''
  }
  for(const [name,value] of Object.entries(labels)){
    const el=$(id+'-'+name)
    if(el.textContent!==value) el.textContent=value
  }
  card.hidden=false
}
function paintBlackjackScore(display){
  const board=$('blackjack-board')
  const own=display?.total, dealer=display?.dealer, outcome=display?.result
  board.hidden=!Number.isFinite(own)&&!Number.isFinite(dealer)&&!outcome
  board.classList.toggle('has-result',Boolean(outcome))
  if(!board.hidden){
    for(const [id,value] of [['blackjack-player',own],['blackjack-dealer',dealer]]){
      const label=Number.isFinite(value)?String(value):'–'
      if($(id).textContent!==label) $(id).textContent=label
    }
  }
  paintTableResult('blackjack',outcome,own===21&&!outcome?.hands?.length&&!outcome?.split&&(outcome?.cards??outcome?.player)?.length===2)
}
function roulettePhase(){
  const time=Date.now()+nowOffset
  if(!rouletteWindow) return {locked:true,left:0}
  const {closes,opens}=rouletteWindow
  const locked=opens!=null||time>=closes
  const deadline=opens??closes
  return {locked,left:Math.max(0,Math.ceil((deadline-time)/1000))}
}
function updateStationTimer(){
  const timer=$('station-timer')
  let left=null, label='', closed=false
  if(current==='roulette'&&seat&&rouletteWindow){
    const phase=roulettePhase()
    left=phase.left;closed=phase.locked
    label=closed?phase.left?'Kugel läuft':'Setzschluss':'Setzzeit'
  }else if(current==='blackjack'&&seat&&sharedBlackjackMode()&&blackjackTable){
    const {phase,endsAt}=blackjackTable
    if(phase==='betting'||phase==='turn'){
      left=Math.max(0,Math.ceil((endsAt-Date.now()-nowOffset)/1000))
      label=phase==='betting'?'Setzzeit':'Zugzeit'
      closed=phase==='turn'
    }
  }
  timer.hidden=left===null
  timer.classList.toggle('is-closed',closed)
  if(left!==null){
    const text=label+' · 00:'+String(left).padStart(2,'0')
    if(timer.textContent!==text) timer.textContent=text
  }
}
function wagered(entries){return entries.reduce((sum,w)=>sum+w.bet,0)}
function loungeActive(){
  return Boolean(state.lounge?.until>Date.now()+nowOffset)
}
function hasLoungeReservation(){
  const visit=state.lounge
  return Boolean(visit&&(visit.started==null?visit.expires:visit.until)>Date.now()+nowOffset)
}
function updateLounge(){
  loungeReserved=hasLoungeReservation()
  world?.reserveLounge(loungeReserved)
  world?.setLounge(seat==='lounge-0'&&loungeActive()?state.lounge:null,nowOffset)
}
function talkToDancer(index){
  if(busy||!world?.canTalkTo(index)) return
  if(hasLoungeReservation()){
    const dancer=state.lounge.dancer??0
    if(dancer!==index){showToast(`Deine Buchung ist bei ${revueDancers[dancer].name}.`);return}
    beginEscort(dancer)
    return
  }
  talkingDancer=index
  open('revue')
}
function drawRevue(){
  const dancer=revueDancers[talkingDancer]
  if(!dancer) return
  modal(dancer.name,'VELVET REVUE',`<p class="desc">Wenn du möchtest, zeige ich dir meine private Loge. Was darf es sein?</p>
    <div class="drink-menu">${Object.entries(loungeOffers).map(([id,offer])=>
      `<button class="second-button" data-action="lounge-book" value="${id}" ${id==='company'?'title="Exklusive Cabaret-Show in der privaten Loge"':''} ${offer.price>state.chips?'disabled':''}>
        <span>${offer.label}</span><strong>${offer.price} Chips</strong></button>`).join('')}</div><p class="desc">Spezielle Dienste: exklusive Cabaret-Show in der privaten Loge.</p>`)
}
function beginEscort(index){
  dismiss()
  if(world?.startEscort(index))
    showToast(`${revueDancers[index].name} · Komm mit, ich zeige dir den Weg.`)
}
function bookLounge(offer){
  if(!world?.canTalkTo(talkingDancer)||!Object.hasOwn(loungeOffers,offer)) return
  const dancer=talkingDancer
  void task(async()=>{
    await guest()
    sync(await api('game',{action:'lounge',choice:offer,dancer}))
    beginEscort(dancer)
  })
}
function paintBuffetVitals(){
  const vitals=nutritionAt(state,Date.now()+nowOffset)
  const values={food:vitals.food,alcohol:100*alcoholLevel(state.buzz,Date.now()+nowOffset)}
  for(const [key,level] of Object.entries(values)){
    const meter=$('buffet-'+key)
    const value=Math.round(level)
    if(meter.value!==value) meter.value=value
  }
}
function toggleAvatarPreview(){
  avatarPreview=!avatarPreview
  world?.previewAvatar(avatarPreview)
  paint()
}
function physicalHUD(){
  const game=current
  const result=state.last?.game===game?state.last:null
  const busyRoll=running(game)
  const blackjack=game==='blackjack'?blackjackDisplay():null
  paintBlackjackScore(blackjack)
  paintTableResult('roulette',game==='roulette'?rouletteOutcome():null)
  const hud=$('station-hud'), speaker=$('station-speaker'), status=$('station-text'), actions=$('station-actions')
  hud.hidden=false
  hud.dataset.game=game
  const cloverResult=seat==='slots-3'&&result?.variant==='clover'?result:null
  $('buffet-vitals').hidden=game!=='buffet'&&game!=='bar'
  $('buffet-food-label').hidden=game!=='buffet'
  if(game==='buffet'||game==='bar') paintBuffetVitals()
  speaker.textContent=game==='bar'?'Barkeeper':game==='slots'?slotTitle():names[game]
  status.classList.toggle('error',Boolean(err))
  const bonus=$('slot-bonus')
  const free=displayFreeSpins()
  const award=!busyRoll&&result?.variant===cabinetGame?result.awarded??0:0
  bonus.hidden=game!=='slots'||seat!=='slots-2'||!(cabinetGame==='vault'||cabinetGame==='fairy')||cabinetMode!=='game'||!(free||award)
  if(!bonus.hidden){
    const label=busyRoll?'Freispiel läuft':award?`+${award} Freispiele gewonnen`:'Freispiele verfügbar'
    if($('slot-bonus-count').textContent!==String(free)) $('slot-bonus-count').textContent=free
    if($('slot-bonus-label').textContent!==label) $('slot-bonus-label').textContent=label
    bonus.dataset.awarded=String(award>0)
  }
  let text='',buttons=''
  if(game==='bar'){
    barLockedUI=barServiceStopped(state.buzz,Date.now()+nowOffset)
    text=barLockedUI?barRefusal:'Was darf’s sein?'
    buttons=Object.entries(drinks).map(([id,d])=>`<button data-station="drink" value="${id}" ${d.price>state.chips||d.strength&&barLockedUI?'disabled':''}>${d.name} <strong>${d.price}</strong></button>`).join('')
  }
  if(game==='buffet'){
    barLockedUI=barServiceStopped(state.buzz,Date.now()+nowOffset)
    text=avatarPreview?'Dein Avatar':barLockedUI?barRefusal:'Was darf’s sein?'
    buttons=`<button data-station="avatar" aria-pressed="${avatarPreview}">${avatarPreview?'Zurück zum Buffet':'Avatar ansehen'}</button>`
    if(!avatarPreview) buttons=Object.entries(buffetMenu).map(([id,dish])=>
      `<button data-station="buffet" value="${id}" ${dish.price>state.chips||dish.strength&&barServiceStopped(state.buzz,Date.now()+nowOffset)?'disabled':''}>${dish.name} <strong>${dish.price}</strong></button>`).join('')+buttons
  }
  if(game==='lounge'){
    loungeDisplayed=loungeActive()
    const name=revueDancers[state.lounge?.dancer??0].name
    speaker.textContent=loungeDisplayed?name:'Velvet Loge'
    text=loungeDisplayed?(state.lounge.offer==='company'?'Willkommen zur exklusiven Cabaret-Show.':'Mach es dir bequem.'):'Der Auftritt ist vorbei.'
  }
  if(game==='slots'){
    const infoMode=cabinetMode==='info'||cabinetMode==='details'
    if(infoMode&&(seat==='slots-2'||seat==='slots-3')){
      const spec=cabinetGames[seat==='slots-3'?'clover':cabinetGame]
      text=cabinetMode==='details'?spec.details.join(' '):'MEHR erklärt die Besonderheiten dieses Spiels.'
      buttons=`<button data-station="cabinet-more">${cabinetMode==='info'?'MEHR':'GEWINNE'}</button><button data-station="clover-info">SPIEL</button>`
    }else if(seat==='slots-2'){
      const spec=cabinetGames[cabinetGame]
      const own=result?.variant===cabinetGame?result:null
      const lineWinCount=own?.wins?.filter(win=>win.line!=null).length??0
      if(cabinetMode==='menu') text='Wähle ein Spiel auf dem Bildschirm des Automaten.'
      else if(busyRoll) text='Die Walzen drehen …'
      else text=own?`${payoutText(own)}${own.free?' · Freispiel (Grundwette '+num.format(own.bet)+' Chips)':own.bet!=null?' · Einsatz '+num.format(own.bet)+' Chips':''}${lineWinCount?` · ${lineWinCount} Gewinnlinien`:''}${own.wins?.some(win=>win.expandedSymbol)?` · Bonussymbol ${own.freeSymbol} zahlt`:''}${own.awarded?' · '+own.awarded+' Freispiele gewonnen':''}${own.freeTotal!=null?' · Freispiele gesamt: '+num.format(own.freeTotal)+' Chips':''}`:`${spec.label} · SPIELE wechselt den Slot`
    }else if(seat==='slots-3'){
      const own=cloverResult
      const feature=state.cloverFeature
      if(busyRoll) text='Der Kleeblatt-Bildschirm dreht …'
      else if(feature?.respins!=null){
        const held=Object.values(feature.values??{}).reduce((sum,value)=>sum+value,0)
        text=`Lock & Win · ${Object.keys(feature.values??{}).length} Wert-Kleeblätter · ${feature.respins} Respins · ${chipAmount(held)} gesammelt${feature.grandAwarded?' · GRAND erreicht':''}`
      }else if(feature) text=`Altes Bonusspiel · ${feature.remaining} Freispiele · ${num.format(feature.payout+(feature.linesWon??0))} Chips gesammelt`
      else if(own?.featureComplete) text=`Lock & Win beendet · ${chipAmount(own.featureTotal)} gewonnen${own.fullBoard?' · Summe verdoppelt':''}${own.grandWon?' · GRAND JACKPOT':''}`
      else if(own?.featureStarted) text=`Lock & Win gestartet · 3 Respins · ${own.lockedCount} Wert-Kleeblätter${own.grandAwarded?' · GRAND erreicht':''}`
      else if(own?.grandWon) text=`GRAND JACKPOT · ${chipAmount(own.payout)} gewonnen`
      else text=own?payoutText(own):'5 oder mehr Kleeblätter starten Lock & Win.'
      buttons='<button data-station="clover-info">INFO</button>'+
        choices.map(b=>`<button data-station="bet" value="${b}" aria-pressed="${bet===b}" ${busyRoll||feature||state.chips<b?'disabled':''}>${b}</button>`).join('')
    }else{
      const own=result&&!result.variant?result:null
      text=busyRoll?'Die Walzen drehen …':own?payoutText(own):'Klick auf den Hebel, um zu spielen.'
      buttons=choices.map(b=>`<button data-station="bet" value="${b}" aria-pressed="${bet===b}" ${busyRoll||state.chips<b?'disabled':''}> ${b}</button>`).join('')
    }
  }
  if(blackjack){
    text=blackjack.status
    if(canReset()) buttons='<button data-station="reset">Neustart mit 1.000 Chips</button>'
  }
  if(game==='roulette'){
    const amount=wagered(rouletteBets())
    const resultLine=!busyRoll&&wheelView?`Zahl ${wheelView.number}`:''
    text=busyRoll?'Die Kugel rollt …':amount?`${num.format(amount)} Chips auf dem Filz`:
      resultLine||`Chip ${num.format(bet)} · Klicke auf ein beschriftetes Feld`
    buttons=`<button data-station="undo"${amount&&canWager()?'':' disabled'}>Letzten Chip zurücknehmen</button>`
    if(canReset()&&!amount&&!roulettePhase().locked) buttons+='<button data-station="reset">Neustart mit 1.000 Chips</button>'
  }
  if((game==='bar'||game==='slots'||game==='buffet')&&canReset())
    buttons+='<button data-station="reset">Neustart mit 1.000 Chips</button>'
  const next=game==='bar'&&barLockedUI?barRefusal:err||info||text
  status.hidden=!next
  if(status.textContent!==next) status.textContent=next
  if(actions.dataset.snapshot!==buttons){actions.dataset.snapshot=buttons;actions.innerHTML=buttons}
  updateStationTimer()
}
$('station-actions').addEventListener('click',e=>{
  const button=e.target.closest('button[data-station]')
  if(!button) return
  const action=button.dataset.station
  if(action==='drink') play('bar','drink',button.value)
  else if(action==='buffet') play('buffet','buffet',button.value)
  else if(action==='avatar') toggleAvatarPreview()
  else if(action==='bet') selectChip(+button.value)
  else if(action==='undo') queueRoulette(null)
  else if(action==='reset') play(current,'reset')
  else if(action==='clover-info') cabinetControl('help')
  else if(action==='cabinet-more') cabinetControl('more')
})
function availableTableFunds(game){
  return Math.max(0,game==='roulette'?rouletteBalance():state.chips-
    (game==='blackjack'?blackjackBets.reduce((total,value)=>total+value,0):0))
}
function selectChip(value){
  if(!gameChoices(current).includes(value)||value>availableTableFunds(current)) return
  bet=value;world?.setChip(value);err='';info=''
  paint()
}
const cabinetBonus=()=>cabinetGame==='fairy'?state.freeFairy:state.freeVault
const freeSpins=()=>seat==='slots-2'&&(cabinetGame==='vault'||cabinetGame==='fairy')?cabinetBonus()?.remaining??0:
  seat==='slots-3'?state.cloverFeature?.respins??state.cloverFeature?.remaining??0:0
const displayFreeSpins=()=>running('slots')&&slotsView?.variant===cabinetGame&&seat==='slots-2'?slotsView.freeBefore:freeSpins()
const slotTitle=()=>seat==='slots-3'?'Kleeblatt-Labor':
  seat==='slots-2'?cabinetMode==='menu'?'Spielauswahl':cabinetGames[cabinetGame].title:'Royale Slots'
function updateCabinet(){
  const result=state.last?.game==='slots'?state.last:null
  const activeCabinet=seat==='slots-3'?'clover':cabinetGame
  world?.setCabinet(activeCabinet,cabinetMode,result)
  world?.setCabinetBet(bet,displayFreeSpins(),seat==='slots-3'?state.cloverFeature:cabinetBonus(),activeCabinet)
}
function cabinetControl(action){
  if(busy||running('slots')) return
  err='';info=''
  if(action==='games') cabinetMode=cabinetMode==='menu'?'game':'menu'
  else if(action==='help') cabinetMode=cabinetMode==='info'||cabinetMode==='details'?'game':'info'
  else if(action==='more'&&(cabinetMode==='info'||cabinetMode==='details')) cabinetMode=cabinetMode==='info'?'details':'info'
  else if(action.startsWith('variant:')&&cabinetMode==='menu'){
    const id=action.slice(8)
    if(!cabinetSelection.includes(id)) return
    cabinetGame=id;cabinetMode='game'
    try{localStorage.setItem('velvet-cabinet',id)}catch{}
  }else if(action==='bet-next'&&cabinetMode==='game'&&!freeSpins()){
    const available=choices.filter(value=>value<=state.chips)
    if(available.length) bet=available[(available.indexOf(bet)+1)%available.length]
  }else if(action==='spin'&&cabinetMode==='game'){
    play('slots');return
  }else return
  updateCabinet()
  paint()
}
function paint(){
  if(!current)return
  if(current==='room') drawRoom()
  else if(current==='profile') drawProfile()
  else if(current==='revue') drawRevue()
  else {
    if(current==='roulette'||current==='blackjack'){
      const funds=availableTableFunds(current)
      world?.setTableFunds(seat,funds)
      const affordable=gameChoices(current).findLast(value=>value<=funds)
      if(affordable&&bet>funds){bet=affordable;world?.setChip(bet)}
    }else if(!state.hand&&!state.pending&&!(current==='slots'&&(running('slots')||freeSpins()))&&bet>state.chips&&state.chips>=10){
      bet=gameChoices(current).filter(v=>v<=state.chips).at(-1)
      world?.setChip(bet)
    }
    if(world&&seat){
      if(seat==='slots-2'||seat==='slots-3')
        world.setCabinetBet(bet,displayFreeSpins(),seat==='slots-3'?state.cloverFeature:cabinetBonus(),seat==='slots-3'?'clover':cabinetGame)
      physicalHUD()
    }else drawGame()
  }
  rendered=JSON.stringify(state)
}
function updateCountdown(){
  const target=$('countdown')
  if(!target) return
  const phase=roulettePhase()
  const label=running('roulette')?'Die Kugel rollt …':!rouletteWindow?'Tisch wird geöffnet …':phase.locked?'Setzschluss':`Setzzeit · noch ${phase.left} s`
  if(target.textContent!==label) target.textContent=label
}
let nextNeedsCheck=0, nextFoodNotice=0
function remindAboutNeeds(time){
  if(!world||!profile||document.hidden||time<nextNeedsCheck) return
  nextNeedsCheck=time+1000
  if((current==='buffet'||current==='bar')&&seat) paintBuffetVitals()
  if($('toast').textContent||dialog.open||emoteMenu.open) return
  const {food}=nutritionAt(state,Date.now()+nowOffset)
  if(food>25) nextFoodNotice=0
  if(food>25||current==='buffet'||time<nextFoodNotice) return
  nextFoodNotice=time+60000
  showToast('Dein Charakter hat Hunger. Geh zum Buffet und iss etwas.',6500)
}
function animate(){
  const time=now()
  remindAboutNeeds(time)
  if(loungeReserved!==hasLoungeReservation()) updateLounge()
  if(current==='lounge'&&seat&&loungeDisplayed!==loungeActive()) paint()
  if((current==='bar'||current==='buffet')&&barLockedUI!==barServiceStopped(state.buzz,Date.now()+nowOffset)) paint()
  if((current==='roulette'||current==='blackjack')&&seat) updateStationTimer()
  if(slotsView){
    const elapsed=time-slotsView.started
    if(elapsed<slotsView.duration){
      for(const row of body.querySelectorAll('[data-lane]')){
        const lane=+row.dataset.lane
        const step=reelStep(elapsed,lane,slotsView.from[lane],slotsView.result[lane])
        Array.from(row.children).forEach((el,index)=>{
          const progress=mod(index-step+3,6)-3
          el.hidden=Math.abs(progress)>1.2
          el.style.transform=`translateY(${progress*100}%)`
        })
      }
    }else if(tones.slots!==slotsView.started){
      tones.slots=slotsView.started
      paintTop()
      clearTimeout(pollTimer);pollTimer=setTimeout(poll,0)
      tone(state.last?.game==='slots'&&state.last.net>0)
      if(current==='slots') paint()
    }
  }
  if(wheelView){
    const elapsed=time-wheelView.started
    const pose=roulettePose(elapsed,wheelView.number)
    const disc=body.querySelector('.wheel-disc'), ball=body.querySelector('.wheel-ball')
    if(disc&&ball){
      disc.style.transform=`rotate(${-pose.rotor-.08}rad)`
      ball.hidden=false
      ball.style.left=`${50+Math.sin(-pose.ball)*pose.radius*50}%`
      ball.style.top=`${50-Math.cos(-pose.ball)*pose.radius*50}%`
    }
    if(elapsed>=wheelMs&&tones.roulette!==wheelView.started){
      tones.roulette=wheelView.started
      if(!state.pending&&seats[seat]?.game==='roulette'){
        drawRouletteChips()
      }
      if(current==='roulette'){
        if(rouletteOutcome()) tone(rouletteOutcome().net>0)
        paint()
      }
    }
  }
  const left=state.buzz?Math.max(0,state.buzz.until-Date.now()-nowOffset):0
  $('buzz-effect').hidden=!left
  if(left) $('buzz-effect').style.opacity=String(Math.min(1,left/4800))
  const status=$('buzz-status')
  if(status){
    const count=Math.ceil(left/1000)
    const label=count?`${state.buzz.level>=3?'Stark angetrunken':'Angetrunken'} · ${count} s`:''
    if(status.textContent!==label) status.textContent=label
  }
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
async function guest(name=''){
  if(!profile) sync(await api('guest',{name}))
}
async function task(fn,toast=false){
  if(busy) return
  busy=true;revision++;err='';info='';setMessage('')
  try {await fn()}catch(error){
    if(toast) showToast(error.message)
    else setMessage(error.message||'Die Aktion konnte nicht abgeschlossen werden.',true)
  }finally{busy=false}
}
function play(game,action='play',choice){
  if(busy) return
  if(action==='drink'&&drinks[choice]?.strength&&barServiceStopped(state.buzz,Date.now()+nowOffset)){showToast(barRefusal);return}
  if(action==='play'){
    if(running(game)) return
    if(state.pendingSlot){showToast('Warte, bis die Walzen stehen.');return}
    if(state.hand){showToast(game==='blackjack'?'Wähle Ziehen oder Halten.':'Deine angefangene Blackjack-Hand wartet am Tisch.');return}
    if(state.pending&&game!=='roulette'){showToast('Dein Roulette-Einsatz wartet auf die Kugel.');return}
    if(state.chips<bet&&game!=='roulette'&&!(game==='slots'&&freeSpins())){showToast('Für diesen Einsatz reichen die Chips nicht.');return}
  }
  if(['hit','stand'].includes(action)&&!state.hand) return
  void task(async()=>{
    await guest()
    const oldReels=state.last?.game==='slots'&&!state.last.variant?state.last.reels:['♛','7','◇']
    const packet=await api('game',{action:action==='play'?game:action,bet,choice,
      variant:game==='slots'&&seat==='slots-2'?cabinetGame:game==='slots'&&seat==='slots-3'?'clover':undefined})
    if(game==='slots'&&action==='play'){
      const reels=packet.state.last.reels
      const duration=packet.state.last.duration??reelMs
      slotsView={duration,variant:packet.state.last.variant,freeBefore:freeSpins(),from:oldReels.map(v=>symbols.indexOf(v)),result:reels.map(v=>symbols.indexOf(v)),payout:packet.state.last.payout,started:now()-(reduce?duration:0)}
      world?.spinSlots(packet.state.last)
    }
    if(game==='blackjack'&&action==='play'&&seat) world?.blackjackChip(bet)
    if(action==='drink') world?.serveDrink()
    sync(packet)
    paint()
    if(action==='buffet'){
      setMessage(buffetMenu[choice].name+' serviert.')
      setTimeout(()=>{
        if(current==='buffet'&&info===buffetMenu[choice].name+' serviert.'){info='';paint()}
      },1800)
    }
    if(action==='drink'){
      setMessage(drinks[choice].name+' kommt sofort.')
      setTimeout(()=>{
        if(current==='bar'&&info===drinks[choice].name+' kommt sofort.'){info='';paint()}
      },2250)
    }
  })
}
function moveBlackjack(action){
  if(action==='bet'){
    if(busy&&!blackjackSending||blackjackTable&&!['betting','settled'].includes(blackjackTable.phase)) return
    const total=blackjackBets.reduce((sum,value)=>sum+value,0)
    if(bet>state.chips-total){showToast('Für diesen Einsatz reichen die Chips nicht.');return}
    blackjackBets.push(bet)
    paint()
    if(blackjackSending) return
    blackjackSending=true
    void task(async()=>{
      while(blackjackBets.length){
        const bets=blackjackBets.slice(0,32)
        const packet=await api('blackjack-table',{action:'bet',bets,chair:seat,
          roundId:blackjackTable?.phase==='betting'?blackjackTable.id:undefined})
        blackjackBets.splice(0,bets.length)
        sync(packet);paint()
        if(packet.error){showToast(packet.error);break}
      }
    },true).finally(()=>{blackjackBets=[];blackjackSending=false;paint()})
    return
  }
  if(busy) return
  const move=action==='stand'?'hold':action
  void task(async()=>{
    const result=await api('blackjack-table',{action:move,chair:seat,roundId:blackjackTable?.id,version:blackjackTable?.version})
    sync(result);paint()
    if(result.error) showToast(result.error)
  },true)
}
function currentRouletteBets(){
  const pending=state.pending
  const key=room??'solo:'+profile?.id
  return pending?.room===key ? pending.bets??[{choice:pending.choice,bet:pending.bet}]:[]
}
function rouletteBets(){
  const bets=[...currentRouletteBets()]
  for(const move of rouletteMoves){
    if(move===null) bets.pop()
    else bets.push(move)
  }
  return bets
}
function rouletteBalance(){return state.chips+wagered(currentRouletteBets())-wagered(rouletteBets())}
function canWager(){
  return !roulettePhase().locked&&!running('roulette')&&!state.hand&&!state.pendingSlot&&
    (!state.pending||currentRouletteBets().length>0)&&(!busy||rouletteSending)
}
function rouletteOutcome(){
  const last=state.last
  return !running('roulette')&&wheelView&&last?.game==='roulette'&&
    last.room===(room??'solo:'+profile?.id)&&last.tableRound===tableRound?last:null
}
function drawRouletteChips(){
  if(seats[seat]?.game!=='roulette') return
  const last=state.last
  const settled=running('roulette')&&last?.game==='roulette'&&
    last.room===(room??'solo:'+profile?.id)&&last.tableRound===tableRound
  world?.rouletteChips(settled?last.bets??rouletteBets():rouletteBets())
}
function queueRoulette(move){
  if(!canWager()){
    if(roulettePhase().locked) showToast(rouletteWindow?'Setzschluss. Warte auf die nächste Setzphase.':'Der Tisch wird geöffnet …')
    return
  }
  const bets=rouletteBets()
  if(move===null&&!bets.length) return
  if(move&&(move.bet>rouletteBalance()||bets.length>=rouletteBetLimit)){
    showToast('Dieser Einsatz ist nicht verfügbar.');return
  }
  // Keep table clicks responsive while sending each batch in order.
  const round=rouletteWindow.round
  rouletteMoves.push(move)
  drawRouletteChips();paint()
  if(rouletteSending) return
  rouletteSending=true
  void task(async()=>{
    while(rouletteMoves.length){
      const moves=rouletteMoves.slice(0,32)
      const packet=await api('roulette',{action:'wager',moves,rouletteRound:round,tableRound})
      rouletteMoves.splice(0,moves.length)
      sync(packet);drawRouletteChips();paint()
    }
  },true).finally(()=>{
    rouletteMoves=[];rouletteSending=false
    drawRouletteChips();paint()
    clearTimeout(pollTimer);pollTimer=setTimeout(poll,0)
  })
}
function worldAction(game,action){
  if(seats[seat]?.game!==game) return
  if(current!==game) open(game)
  if(action.startsWith('chip:')){selectChip(+action.slice(5));return}
  if(game==='slots'){
    if(seat==='slots-2') cabinetControl(action)
    else if(seat!=='slots-3'||cabinetMode==='game') play(game)
  }
  else if(game==='roulette'){
    if(Object.hasOwn(feltFields,action)) queueRoulette({choice:action,bet})
  }
  else if(game==='blackjack'){
    if(sharedBlackjackMode()) moveBlackjack(action)
    else if(action!=='bet') play(game,action)
  }
  else if(game==='bar') play(game,'drink',action)
  else if(game==='buffet'&&Object.hasOwn(buffetMenu,action)) play(game,'buffet',action)
}
body.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target
  if(!form.dataset.form) return
  const data=Object.fromEntries(new FormData(form))
  const action=form.dataset.form
  void task(async()=>{
    if(action==='join') {
      await guest($('room-name')?.value)
      sync(await api('join',data));pendingInvite=''
      const url=new URL(location.href);url.searchParams.delete('join');history.replaceState(null,'',url)
      paint()
    }else{
      sync(await api(action,data))
      paint();setMessage(action==='login'?'Willkommen zurück.':'Dein Spielstand ist gesichert.')
    }
  })
})
body.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]')
  if(!button) return
  const action=button.dataset.action
  if(action==='close'){dismiss();return}
  if(action==='bet'){selectChip(+button.value);return}
  if(action==='roulette-bet'){queueRoulette({choice:button.value,bet});return}
  if(action==='roulette-undo'){queueRoulette(null);return}
  if(action==='profile-mode'){profileMode=button.value;err='';info='';paint();return}
  if(action==='blackjack'||action==='roulette'){navigate(action);return}
  if(action==='stand-seat'){void seatAction(seat);return}
  if(action==='lounge-book'){bookLounge(button.value);return}
  if(action==='buffet'){play('buffet','buffet',button.value);return}
  if(action==='drink'){play('bar','drink',button.value);return}
  if(['play','hit','stand','reset'].includes(action)){play(current,action);return}
  void task(async()=>{
    if(action==='copy'){
      const url=new URL(location.href)
      url.search='';url.searchParams.set('join',room)
      try {await navigator.clipboard.writeText(url.href);showToast('Einladungslink kopiert.')}
      catch {const input=document.createElement('input');input.className='room-input';input.style.width='100%';input.value=url.href;input.readOnly=true;body.append(input);input.select();setMessage('Kopiere den ausgewählten Einladungslink.')}
      return
    }
    if(action==='guest'){await guest();dismiss();showToast('Du spielst als Gast.');return}
    if(action==='logout'){
      await api('logout',{});state=initial;sync({profile:null,room:null,players:[]});profileMode='register';paint();return
    }
    if(action==='create'){await guest($('room-name')?.value);sync(await api('create',{}));paint();return}
    if(action==='leave'){sync(await api('leave',{}));paint();return}
  })
})
function roomPollInterval(){
  if(document.hidden) return 1800
  if(['blackjack','roulette'].includes(seats[seat]?.game)) return 240
  return players.length&&links>=players.length?590:280
}
const roomNeedsRelay=()=>Boolean(room&&players.length>links&&!document.hidden)
async function poll(){
  if(pollBusy) return
  pollBusy=true
  const started=now(), epoch=revision, sentSeat=seat
  try{
    const atRoulette=seats[seat]?.game==='roulette'||!world&&current==='roulette'
    const atBlackjack=seats[seat]?.game==='blackjack'
    if(!busy&&(room||state.pending||state.pendingSlot||state.blackjackRoom||atRoulette||atBlackjack)){
      if(!profile&&atRoulette) await guest()
      if(!profile||epoch!==revision||busy) return
      const motionOnly=roomNeedsRelay()&&started-lastRoomPoll<roomPollInterval()-45
      const packet=await (room?api('presence',{...position,seat,tableRound,emote:currentEmote(),rtc:Boolean(realtime),blackjack:atBlackjack,motionOnly})
        :atRoulette?api('roulette',{action:'view',tableRound}):atBlackjack?api('blackjack-table',{action:'view'}):api('me'))
      if(epoch===revision && !busy){
        if(motionOnly){world?.relayPeers(packet.motion??[]);return}
        if(room) lastRoomPoll=started
        const previousWheel=wheelView, previousBlackjack=blackjackTable, previousWindow=rouletteWindow
        sync(packet)
        if(sentSeat && room && packet.yourSeat!==sentSeat){
          setSeat(null);if(current&&Object.hasOwn(names,current)) dismiss()
          showToast('Dein Platz ist wieder frei.')
        }
        if(current==='room'&&room) drawPeople()
        drawRouletteChips()
        if(Object.hasOwn(names,current)&&(rendered!==JSON.stringify(state)||previousWheel!==wheelView||previousBlackjack!==blackjackTable||previousWindow?.round!==rouletteWindow?.round||previousWindow?.opens!==rouletteWindow?.opens||previousWindow?.closes!==rouletteWindow?.closes)) paint()
      }
    }
  }catch{}
  finally{
    pollBusy=false
    updateCountdown()
    clearTimeout(pollTimer)
    const tableActive=['blackjack','roulette'].includes(seats[seat]?.game)
    const interval=room?(roomNeedsRelay()?85:roomPollInterval()):tableActive||current==='roulette'?250:state.pendingSlot?100:state.pending||state.blackjackRoom?900:1800
    pollTimer=setTimeout(poll,Math.max(22,interval-(now()-started)))
  }
}
async function boot(){
  try{
    const packet=await api('me')
    if(revision===0){
      if(packet.room) await api('stand',{})
      if(revision===0) sync(packet)
    }
  }catch{showToast('Der Spielserver ist gerade nicht erreichbar.')}
  if(pendingInvite && !current) open('room')
  void poll()
}
void boot()
import('/world.mjs').then(({createWorld})=>{
  world=createWorld($('world'),$('labels'),{
    onOpen:navigate,
    onNear:id=>{nearest=id;updateSeatPrompt()},
    onSeatKey:id=>void seatAction(id),
    onDancer:talkToDancer,
    onTableAction:worldAction,
    onSmoke:stage=>{
      const label=$('smoke-status')
      const text=stage===0?'Zigarette anzünden':stage>0?`Zug ${stage} von 3`:''
      if(label.textContent!==text) label.textContent=text
      label.hidden=!text
    },
    onView:top=>{
      const control=$('table-recenter')
      control.textContent=top?'Sitzblick (T)':'Tischblick (T)'
      control.setAttribute('aria-pressed',String(top))
      document.body.classList.toggle('table-overhead',top)
    },
    onLook:(locked,sitting,captured=false)=>{
      $('look-hint').textContent=sitting?'Klick · Bedienen / Ziehen · Umschauen':locked||captured?'Esc · Maus freigeben':'Maus bewegen · Klick fängt den Zeiger'
    },
    onPosition:(x,z,heading,moving,jump)=>{
      position.x=x;position.z=z;position.heading=heading;position.moving=moving;position.jump=jump
      realtime?.motion(position,currentEmote())
    }
  })
  world.setIdentity(profile,room,Boolean(room))
  world.setCabinetCredit(state.chips)
  world.setBodyShape(bodyShapeOf(state))
  world.setBuzz(state.buzz&&{...state.buzz,until:state.buzz.until-nowOffset})
  world.updatePeers(players)
  updateLounge()
}).catch(error=>{
  world=null
  console.warn('3D',error)
  $('scene-error').hidden=false
}).finally(()=>{
  worldLoading=false
  if(pendingStation&&!current) navigate(pendingStation.game,pendingStation.chair)
  pendingStation=null
})

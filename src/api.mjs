import {sharedBlackjack} from './shared-blackjack.mjs'
import {seats,wheelMs,gestureDuration,validEmote,tableDenominations,rouletteBetLimit,feltFields} from '../public/effects.mjs'
import {newState,token,invite,collect,collectSlot,gameAction,visibleState,roundMs,wheel,reds} from './games.mjs'

const week=7*24*3600
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}})
const fail=(error,status=400)=>json({error},status)
const encode=new TextEncoder()
const passwordHash=async (password,salt)=>{
  const key=await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveBits'])
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encode.encode(salt),iterations:salt.startsWith('v2:')?100000:120000,hash:'SHA-256'},key,256)
  return [...new Uint8Array(bits)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
const cookie=(value,age,secure)=>`velvet=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure?'; Secure':''}`
const equal=(a,b)=>{
  if(a.length!==b.length) return false
  let difference=0
  for(let i=0;i<a.length;i++) difference|=a.charCodeAt(i)^b.charCodeAt(i)
  return difference===0
}
const loginLimit=new Map()
const validSeat=seat=>typeof seat==='string' && Object.hasOwn(seats,seat)
const seatLifetime=12000
export async function api(req,db,hosted=false) {
  const url=new URL(req.url)
  const route=url.pathname.slice(5)
  const select=(sql,...args)=>db.prepare(sql).bind(...args).first()
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run()
  const secure=hosted || url.protocol==='https:'
  const session=req.headers.get('Cookie')?.match(/(?:^|;\s*)velvet=([0-9a-f]{64})(?:;|$)/)?.[1]
  if(req.method!=='GET' && req.headers.get('Origin') && req.headers.get('Origin')!==url.origin) return fail('Ungültiger Ursprung.',403)
  const read=async ()=>{
    if(!req.headers.get('Content-Type')?.includes('application/json')) throw new Error('content type')
    const body=await req.text()
    if(body.length>(route==='signal'?13500:2048)) throw new Error('too large')
    return JSON.parse(body)
  }
  if(req.method==='POST' && ['register','login','guest'].includes(route)) {
    const scope=(req.headers.get('CF-Connecting-IP') || 'local') + ':' + route
    const now=Date.now()
    const old=loginLimit.get(scope)
    const limit=old && old.until>now ? old : {count:0,until:now+60000}
    if(loginLimit.size>2500) for(const [k,v] of loginLimit) if(v.until<=now) loginLimit.delete(k)
    if(loginLimit.size<3000 || old) loginLimit.set(scope,limit)
    if(++limit.count>25) return fail('Zu viele Versuche. Warte kurz.',429)
    const {name,password}=await read().catch(()=>({}))
    let profile
    if(route==='guest') {
      const guestName=typeof name==='string' && /^[\p{L}\p{N} _-]{2,20}$/u.test(name.trim()) ? name.trim() : 'Gast'
      const id=token(16)
      await run('INSERT INTO profiles(id,handle,name,state) VALUES(?,?,?,?)',id,'guest:'+id,guestName,JSON.stringify(newState()))
      profile=await select('SELECT * FROM profiles WHERE id=?',id)
    } else {
      if(typeof name!=='string' || !/^[\p{L}\p{N} _-]{2,20}$/u.test(name.trim()) || typeof password!=='string' || password.length<8 || password.length>100) return fail('Profilname mit 2–20 Zeichen und Passwort mit 8–100 Zeichen eingeben.')
      const handle=name.trim().toLowerCase()
      profile=await select('SELECT * FROM profiles WHERE handle=?',handle)
      if(route==='register') {
        if(profile) return fail('Dieser Profilname ist schon vergeben.',409)
        const id=token(16), salt='v2:'+token(16)
        const hash=await passwordHash(password,salt)
        const result=await run('INSERT INTO profiles(id,handle,name,password,salt,state) VALUES(?,?,?,?,?,?) ON CONFLICT(handle) DO NOTHING',id,handle,name.trim(),hash,salt,JSON.stringify(newState()))
        if(!result.meta.changes) return fail('Dieser Profilname ist schon vergeben.',409)
        profile=await select('SELECT * FROM profiles WHERE id=?',id)
      } else {
        const hash=await passwordHash(password,profile?.salt??'v2:not-a-profile')
        if(!profile?.password || !equal(hash,profile.password)) return fail('Profilname oder Passwort stimmt nicht.',401)
      }
    }
    const key=token()
    await run('INSERT INTO sessions VALUES(?,?,?)',key,profile.id,Date.now()+week*1000)
    return json(await snapshot(profile),200,{'Set-Cookie':cookie(key,week,secure)})
  }
  if(req.method==='POST' && route==='logout') {
    if(session) {
      await run('DELETE FROM room_seats WHERE profile=(SELECT profile FROM sessions WHERE token=?)',session)
      await run('DELETE FROM presence WHERE profile=(SELECT profile FROM sessions WHERE token=?)',session)
      await run('DELETE FROM sessions WHERE token=?',session)
    }
    return json({},200,{'Set-Cookie':cookie('',0,secure)})
  }
  const profile=session ? await select('SELECT p.* FROM profiles p JOIN sessions s ON p.id=s.profile WHERE s.token=? AND s.expiry>?',session,Date.now()) : null
  if(!profile) return route==='me' && req.method==='GET' ? json({profile:null}) : fail('Bitte melde dich an.',401)
  async function snapshot(p) {
    for(let i=0;i<4;i++) {
      const s=JSON.parse(p.state)
      if(!await collectPending(s) || await save(p,s)) return packet(p,s)
      p=await select('SELECT * FROM profiles WHERE id=?',p.id)
    }
    return packet(p,JSON.parse(p.state))
  }
  function packet(p,s) {
    return {profile:{id:p.id,name:p.name,guest:!p.password}, state:visibleState(s), room:p.room, serverTime:Date.now()}
  }
  async function save(p,s) {
    const result=await run('UPDATE profiles SET state=?,version=version+1 WHERE id=? AND version=?',JSON.stringify(s),p.id,p.version)
    return result.meta.changes===1
  }
  async function advanceRoulette(code,create=false){
    const now=Date.now()
    if(create) await run('INSERT OR IGNORE INTO roulette_tables(room,round,closes,hard_closes) VALUES(?,1,?,?)',code,now+roundMs,now+roundMs)
    const current=await select('SELECT * FROM roulette_tables WHERE room=?',code)
    if(!current) return null
    if(current.spin_at!==null){
      if(now<current.spin_at+wheelMs) return current
      await run(`UPDATE roulette_tables SET last_round=round,last_spin_at=spin_at,round=round+1,closes=?,hard_closes=?,spin_at=NULL
        WHERE room=? AND round=? AND spin_at=?`,now+roundMs,now+roundMs,code,current.round,current.spin_at)
    }else{
      await run(`UPDATE roulette_tables SET spin_at=closes
        WHERE room=? AND round=? AND spin_at IS NULL AND closes<=?
        AND EXISTS (SELECT 1 FROM profiles p WHERE json_extract(p.state,'$.pending.room')=?
          AND json_extract(p.state,'$.pending.round')=?)`,code,current.round,now,code,current.round)
      if(current.closes<=now) await run('UPDATE roulette_tables SET closes=?,hard_closes=? WHERE room=? AND round=? AND spin_at IS NULL',
        now+roundMs,now+roundMs,code,current.round)
    }
    return await select('SELECT * FROM roulette_tables WHERE room=?',code)
  }
  async function collectPending(state){
    const slot=collectSlot(state)
    if(!state.pending?.room) return (await collect(state))||slot
    const {room,round}=state.pending
    let table=await select('SELECT * FROM roulette_tables WHERE room=?',room)
    if(table?.round===round&&table.spin_at===null&&table.closes<=Date.now()) table=await advanceRoulette(room)
    return (await collect(state,Boolean(table&&(table.round>round||table.round===round&&table.spin_at!==null))))||slot
  }
  async function roulettePacket(owner,table,known){
    const round=table.spin_at!==null?table.round:table.last_round
    const starts=table.spin_at??table.last_spin_at
    const packet=await snapshot(owner)
    let result=null
    if(round!==null&&round!==known){
      const last=packet.state.last
      const number=owner.room?await wheel((await select('SELECT secret FROM rooms WHERE code=?',owner.room)).secret,round)
        :last?.game==='roulette'&&last.room==='solo:'+owner.id&&last.tableRound===round?last.number:null
      if(number!==null) result={round,starts,number,color:number===0?'zero':reds.has(number)?'red':'black'}
    }
    return {...packet,tableRound:round,table:result,rouletteWindow:{
      round:table.round,closes:table.closes,opens:table.spin_at===null?null:table.spin_at+wheelMs
    }}
  }
  async function playRoulette(owner,state,moves,expectedRound){
    const code=owner.room??'solo:'+owner.id
    const table=await advanceRoulette(code,true)
    if(moves===null) return json(await roulettePacket(owner,table,data.tableRound))
    if(table.spin_at!==null||table.closes<=Date.now()) return fail('Setzschluss. Warte, bis die Kugel liegt.')
    if(expectedRound!==table.round) return fail('Eine neue Setzzeit hat begonnen.')
    const pending=state.pending
    if(state.pendingSlot||state.hand||state.blackjackRoom||pending&&(pending.room!==code||pending.round!==table.round))
      return fail('Schließe zuerst deine aktive Runde ab.')
    if(!Array.isArray(moves)||!moves.length||moves.length>32||
      moves.some(move=>move!==null&&(!move||!tableDenominations.includes(move.bet)||!Object.hasOwn(feltFields,move.choice))))
      return fail('Wähle ein freies Wettfeld und einen gültigen Chip.')
    const bets=pending?[...(pending.bets??[{choice:pending.choice,bet:pending.bet}])]:[]
    let total=pending?.bet??0
    for(const move of moves){
      if(move===null){
        const last=bets.pop()
        if(last){state.chips+=last.bet;total-=last.bet}
      }else{
        if(move.bet>state.chips||bets.length>=rouletteBetLimit) return fail('Dieser Einsatz ist nicht verfügbar.')
        bets.push({choice:move.choice,bet:move.bet})
        state.chips-=move.bet
        total+=move.bet
      }
    }
    const secret=pending?.secret??(owner.room?(await select('SELECT secret FROM rooms WHERE code=?',code)).secret:token())
    state.pending=bets.length?{room:code,round:table.round,bet:total,choice:bets[0].choice,bets,secret}:null
    const now=Date.now()
    const result=await run(`UPDATE profiles SET state=?,version=version+1 WHERE id=? AND version=? AND room IS ?
      AND EXISTS (SELECT 1 FROM roulette_tables WHERE room=? AND round=? AND spin_at IS NULL AND closes>?)
      AND (room IS NULL OR EXISTS (SELECT 1 FROM room_seats WHERE room=? AND profile=? AND seat LIKE 'roulette-%' AND at>?))`,
      JSON.stringify(state),owner.id,owner.version,owner.room,code,table.round,now,code,owner.id,now-seatLifetime)
    if(!result.meta.changes) return fail('Der Tisch wurde aktualisiert. Prüfe deinen Einsatz erneut.',409)
    // Every change restarts the quiet period, but cannot extend the original
    // betting window. Removing the last chip restores the normal deadline.
    await run(`UPDATE roulette_tables SET hard_closes=coalesce(nullif(hard_closes,0),closes), closes=CASE WHEN ? AND NOT EXISTS (
          SELECT 1 FROM room_seats s JOIN profiles p ON p.id=s.profile
            WHERE s.room=? AND s.seat LIKE 'roulette-%' AND s.at>?
              AND (json_extract(p.state,'$.pending.room') IS NOT ? OR json_extract(p.state,'$.pending.round') IS NOT ?))
        THEN min(coalesce(nullif(hard_closes,0),closes),?) ELSE coalesce(nullif(hard_closes,0),closes) END
        WHERE room=? AND round=? AND spin_at IS NULL AND closes>?`,
      Number(bets.length>0),code,now-seatLifetime,code,table.round,now+2000,code,table.round,now)
    const fresh=await select('SELECT * FROM profiles WHERE id=?',owner.id)
    return json(await roulettePacket(fresh,await advanceRoulette(code),data.tableRound))
  }
  if(req.method==='GET' && route==='me'){
    const lockedRoom=JSON.parse(profile.state).blackjackRoom
    if(lockedRoom) await sharedBlackjack(db,lockedRoom)
    return json(await snapshot(lockedRoom?await select('SELECT * FROM profiles WHERE id=?',profile.id):profile))
  }
  if(req.method!=='POST') return fail('Route nicht gefunden.',404)
  const data=await read().catch(()=>null)
  if(!data || typeof data!=='object') return fail('Ungültige Eingabe.')
  if(route==='upgrade') {
    const {name,password}=data
    if(profile.password) return fail('Dieses Profil ist schon registriert.')
    if(typeof name!=='string' || !/^[\p{L}\p{N} _-]{2,20}$/u.test(name.trim()) || typeof password!=='string' || password.length<8 || password.length>100) return fail('Profilname mit 2–20 Zeichen und Passwort mit 8–100 Zeichen eingeben.')
    const salt='v2:'+token(16), hash=await passwordHash(password,salt)
    try {
      const result=await run('UPDATE profiles SET name=?,handle=?,password=?,salt=? WHERE id=? AND password IS NULL',name.trim(),name.trim().toLowerCase(),hash,salt,profile.id)
      if(!result.meta.changes) return fail('Dieses Profil ist schon registriert.',409)
    } catch { return fail('Dieser Profilname ist schon vergeben.',409) }
    return json(await snapshot(await select('SELECT * FROM profiles WHERE id=?',profile.id)))
  }
  if(route==='blackjack-table'){
    if(!['bet','hit','hold','double','split','view'].includes(data.action)) return fail('Ungültiger Spielzug.')
    const command=data.action==='view'?null:data.action
    let chair
    if(command&&!profile.room){
      if(!validSeat(data.chair)||!data.chair.startsWith('blackjack-')) return fail('Setz dich zuerst an den Blackjack-Tisch.',409)
      chair=data.chair
    }else if(command){
      const own=await select("SELECT seat FROM room_seats WHERE room=? AND profile=? AND seat LIKE 'blackjack-%' AND at>?",
        profile.room,profile.id,Date.now()-seatLifetime)
      if(!own) return fail('Setz dich zuerst an den Blackjack-Tisch.',409)
      chair=own.seat
    }
    const result=await sharedBlackjack(db,profile.room??'solo:'+profile.id,profile,command,{...data,chair})
    const fresh=await select('SELECT * FROM profiles WHERE id=?',profile.id)
    return json({...await snapshot(fresh),blackjackTable:result.table,error:result.error})
  }
  if(route==='roulette'){
    if(!['view','wager'].includes(data.action)||data.action==='wager'&&!Array.isArray(data.moves)) return fail('Ungültiger Spielzug.')
    const state=JSON.parse(profile.state)
    return playRoulette(profile,state,data.action==='view'?null:data.moves,data.rouletteRound)
  }
  if(route==='game') {
    let owner=profile
    let state=JSON.parse(profile.state)
    if(state.blackjackRoom){
      await sharedBlackjack(db,state.blackjackRoom)
      owner=await select('SELECT * FROM profiles WHERE id=?',profile.id)
      state=JSON.parse(owner.state)
    }
    // Existing solo hands stay playable. New group hands are funded at the common table.
    if((profile.room||state.blackjackRoom)&&data.action==='blackjack') return fail('Setze am Blackjack-Tisch.',409)
    if(data.action==='lounge-start'&&owner.room&&!await select("SELECT 1 FROM room_seats WHERE room=? AND profile=? AND seat='lounge-0' AND at>?",
      owner.room,owner.id,Date.now()-seatLifetime)) return fail('Nimm zuerst in der Loge Platz.',409)
    if(data.action==='buffet'&&owner.room&&!await select("SELECT 1 FROM room_seats WHERE room=? AND profile=? AND seat LIKE 'buffet-%' AND at>?",
      owner.room,owner.id,Date.now()-seatLifetime)) return fail('Nimm zuerst am Buffet Platz.',409)
    const collected=await collectPending(state)
    if(owner.room&&data.action==='roulette'){
      const round=data.rouletteRound??(await advanceRoulette(owner.room,true)).round
      return playRoulette(owner,state,data.bets??[{choice:data.choice,bet:data.bet}],round)
    }
    if(data.action==='slots'&&data.chair){
      const kind=seats[data.chair]?.cabinet
      const matches=kind==='classic'?data.variant===undefined:kind==='clover'?data.variant==='clover':
        kind==='select'&&data.variant!==undefined&&data.variant!=='clover'
      if(!matches) return fail('Dieses Spiel gibt es am Automaten nicht.')
      if(owner.room&&!await select('SELECT 1 FROM room_seats WHERE room=? AND profile=? AND seat=? AND at>?',
        owner.room,owner.id,data.chair,Date.now()-seatLifetime)) return fail('Setz dich zuerst an den Automaten.',409)
    }
    const error=gameAction(state,data,null)
    if(!error&&data.action==='slots'&&data.chair) state.last.chair=data.chair
    if(error && !collected) return fail(error)
    if(data.action==='lounge'&&!error&&owner.room){
      const now=Date.now()
      const reserved=await run(`UPDATE profiles SET state=?,version=version+1 WHERE id=? AND version=? AND room=?
        AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.room=? AND p.id<>? AND
          coalesce(json_extract(p.state,'$.lounge.until'),json_extract(p.state,'$.lounge.expires'))>?)`,
        JSON.stringify(state),owner.id,owner.version,owner.room,owner.room,owner.id,now)
      if(!reserved.meta.changes) return fail('Die Loge ist gerade belegt. Versuch es in Kürze erneut.',409)
      return json(packet(owner,state))
    }
    if(!await save(owner,state)) return fail('Dein Spielstand hat sich geändert. Versuche es erneut.',409)
    if(error) return fail(error)
    return json(packet(owner,state))
  }
  if(['create','join','leave'].includes(route)) {
    let code=null
    if(route==='create') {
      for(let i=0;i<8;i++) {
        const candidate=invite()
        const result=await run('INSERT INTO rooms VALUES(?,?,?) ON CONFLICT(code) DO NOTHING',candidate,token(),Date.now())
        if(result.meta.changes) { code=candidate; break }
      }
      if(!code) return fail('Die Gruppe konnte nicht erstellt werden.',503)
    } else if(route==='join') {
      code=typeof data.code==='string' ? data.code.trim().toUpperCase() : ''
      if(!/^[A-Z2-9]{6}$/.test(code) || !await select('SELECT code FROM rooms WHERE code=?',code)) return fail('Gruppe nicht gefunden. Prüfe den sechsstelligen Code.',404)
    }
    await run('UPDATE profiles SET room=? WHERE id=?',code,profile.id)
    await run('DELETE FROM presence WHERE profile=?',profile.id)
    await run('DELETE FROM room_seats WHERE profile=?',profile.id)
    profile.room=code
    return json(await snapshot(profile))
  }
  if(route==='sit') {
    if(!validSeat(data.seat)) return fail('Diesen Sitzplatz gibt es nicht.')
    if(!profile.room) return json({seat:data.seat})
    const now=Date.now()
    const own=await select('SELECT seat,at FROM room_seats WHERE profile=?',profile.id)
    if(own && own.seat!==data.seat && own.at>now-seatLifetime) return fail('Steh zuerst von deinem Platz auf.',409)
    await run('DELETE FROM room_seats WHERE profile=? AND at<=?',profile.id,now-seatLifetime)
    if(data.seat.startsWith('blackjack-')) await sharedBlackjack(db,profile.room)
    const claim=await run(`INSERT OR IGNORE INTO room_seats(room,seat,profile,at)
      SELECT room,?,id,? FROM profiles WHERE id=? AND room=? AND NOT EXISTS (
        SELECT 1 FROM blackjack_tables t,json_each(t.state,'$.players') player
        WHERE t.room=profiles.room AND json_extract(t.state,'$.phase')<>'settled'
          AND json_extract(player.value,'$.seat')=? AND json_extract(player.value,'$.id')<>profiles.id)
      ON CONFLICT(room,seat) DO UPDATE SET profile=excluded.profile,at=excluded.at
      WHERE room_seats.profile=excluded.profile OR room_seats.at<=?`,data.seat,now,profile.id,profile.room,data.seat,now-seatLifetime)
    if(!claim.meta.changes) return fail('Dieser Platz ist schon besetzt.',409)
    return json({seat:data.seat})
  }
  if(route==='stand') {
    if(profile.room) await run('DELETE FROM room_seats WHERE profile=? AND room=?',profile.id,profile.room)
    return json({seat:null})
  }
  if(route==='signal') {
    const {peer,link,kind,sdp}=data
    if(!profile.room || typeof peer!=='string' || !/^[0-9a-f]{32}$/.test(peer) || peer===profile.id
      || typeof link!=='string' || !/^[0-9a-f-]{36}$/.test(link)
      || !['offer','answer'].includes(kind) || typeof sdp!=='string' || !sdp.startsWith('v=0') || sdp.length>12000)
      return fail('Ungültiges Verbindungssignal.')
    const now=Date.now()
    const result=await run(`INSERT INTO rtc_signals(id,room,sender,recipient,kind,data,at)
      SELECT ?,p.room,?,p.id,?,?,? FROM profiles p WHERE p.id=? AND p.room=?
      ON CONFLICT(id) DO NOTHING`,link+':'+kind,profile.id,kind,sdp,now,peer,profile.room)
    if(result.meta.changes===0) return fail('Spieler ist nicht mehr in der Gruppe.',409)
    await run('DELETE FROM rtc_signals WHERE room=? AND at<?',profile.room,now-45000)
    return json({})
  }
  if(route==='presence') {
    if(!profile.room) return json({...await snapshot(profile),players:[]})
    const bound=(v,min,max)=>typeof v==='number' && Number.isFinite(v) ? Math.min(max,Math.max(min,v)) : 0
    const now=Date.now()
    const sample=(v,min,max)=>Math.round(bound(v,min,max)*100)/100
    const x=sample(data.x,-10.56,10.56), z=sample(data.z,-6.05,7.25)
    const heading=sample(data.heading,-Math.PI,Math.PI), moving=Number(data.moving===true), jump=sample(data.jump,0,.78)
    const emote=validEmote(data.emote)?JSON.stringify({name:data.emote.name,id:data.emote.id,at:now}):null
    const newEmote=`excluded.emote IS NOT NULL AND coalesce(json_extract(presence.emote,'$.id'),'')<>json_extract(excluded.emote,'$.id')`
    const upsert=db.prepare(`INSERT INTO presence(profile,room,name,x,z,at,heading,moving,emote,jump)
      SELECT id,room,name,?,?,?,?,?,?,? FROM profiles WHERE id=? AND room=?
      ON CONFLICT(profile) DO UPDATE SET room=excluded.room,name=excluded.name,
        x=excluded.x,z=excluded.z,at=excluded.at,heading=excluded.heading,moving=excluded.moving,jump=excluded.jump,
        emote=CASE WHEN ${newEmote} OR presence.room<>excluded.room THEN excluded.emote ELSE presence.emote END
      WHERE presence.at<=excluded.at AND (presence.room<>excluded.room OR presence.name<>excluded.name
        OR presence.x<>excluded.x OR presence.z<>excluded.z OR presence.heading<>excluded.heading
        OR presence.moving<>excluded.moving OR presence.jump<>excluded.jump OR presence.at<excluded.at-3000 OR (${newEmote}))`).bind(x,z,now,heading,moving,emote,jump,profile.id,profile.room)
    if(data.motionOnly===true){
      const samples=db.prepare(`SELECT profile AS id,x,z,heading,moving,at,jump FROM presence
        WHERE room=? AND profile<>? AND at>? ORDER BY at DESC LIMIT 20`).bind(profile.room,profile.id,now-4800)
      const [,nearby]=await db.batch([upsert,samples])
      return json({motion:nearby.results})
    }
    const peers=db.prepare(`SELECT p.profile AS id,p.name,p.x,p.z,p.heading,p.moving,p.at,s.seat,p.emote,p.jump,coalesce(json_extract(pr.state,'$.nutrition.body'),0) AS body,
        CASE WHEN s.seat LIKE 'slots-%' AND json_extract(pr.state,'$.last.game')='slots'
          AND json_extract(pr.state,'$.last.chair')=s.seat
          AND json_extract(pr.state,'$.last.at')>? THEN json_extract(pr.state,'$.last') END AS slotResult
      FROM presence p LEFT JOIN room_seats s ON s.room=p.room AND s.profile=p.profile AND s.at>?
      JOIN profiles pr ON pr.id=p.profile
      WHERE p.room=? AND p.at>? ORDER BY (p.profile=?) DESC,p.at DESC LIMIT 21`).bind(now-9000,now-seatLifetime,profile.room,now-9500,profile.id)
    const commands=[upsert]
    if(validSeat(data.seat)) commands.push(db.prepare(`UPDATE room_seats SET at=?
      WHERE room=? AND seat=? AND profile=? AND at BETWEEN ? AND ?`).bind(now,profile.room,data.seat,profile.id,now-seatLifetime,now-2800))
    const playerIndex=commands.push(peers)-1
    if(data.rtc===true) commands.push(db.prepare(`SELECT id,sender,kind,data AS sdp
      FROM rtc_signals WHERE room=? AND recipient=? AND at>? ORDER BY at DESC LIMIT 20`).bind(profile.room,profile.id,now-40000))
    const results=await db.batch(commands)
    const result=results[playerIndex]
    const signals=results[playerIndex+1]?.results
    const yourSeat=result.results.find(p=>p.id===profile.id)?.seat??null
    const players=result.results.filter(p=>p.id!==profile.id).map(player=>{
      const {slotResult,emote:record,...identity}=player
      const slot=slotResult?JSON.parse(slotResult):null
      const action=record?JSON.parse(record):null
      const gesture=action&&now-action.at<gestureDuration(action.name)?{id:action.id,name:action.name,age:Math.max(0,now-action.at)}:null
      return {...identity,emote:gesture,slotResult:slot?{...slot,age:now-slot.at}:null}
    })
    const marked=JSON.parse(profile.state).blackjackRoom
    let blackjack={}, owner=profile
    if(marked && marked!==profile.room){
      const fund=await sharedBlackjack(db,marked)
      if(fund.table?.phase==='settled') owner=await select('SELECT * FROM profiles WHERE id=?',profile.id)
    }
    if(data.blackjack===true || marked===profile.room){
      const shared=await sharedBlackjack(db,profile.room)
      blackjack={blackjackTable:shared.table}
      if(marked===profile.room && shared.table?.phase==='settled') owner=await select('SELECT * FROM profiles WHERE id=?',profile.id)
    }
    const activeRoulette=yourSeat?.startsWith('roulette-')
    const packet=activeRoulette?await roulettePacket(owner,await advanceRoulette(profile.room,true),data.tableRound):await snapshot(owner)
    return json({...packet,...blackjack,players,yourSeat,signals,serverTime:Date.now()})

  }
  return fail('Route nicht gefunden.',404)
}

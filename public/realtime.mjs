import {gestureDuration,validEmote} from '/effects.mjs'

const settling=(pc,time)=>new Promise(resolve=>{
  if(pc.iceGatheringState==='complete'){resolve();return}
  const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',changed);resolve()}
  const changed=()=>{if(pc.iceGatheringState==='complete') done()}
  const timer=setTimeout(done,time)
  pc.addEventListener('icegatheringstatechange',changed)
})

export function roomRealtime(self, publish, onMove, onLinks){
  const peers=new Map(), seen=new Set()
  let motionCount=0, packet=null, signature='', sentAt=0
  const report=()=>onLinks(Array.from(peers.values()).filter(peer=>peer.channel?.readyState==='open'&&!['failed','closed','disconnected'].includes(peer.pc.connectionState)).length)

  function prepare(id, link) {
    const old=peers.get(id)
    if(old) old.pc?.close()
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]})
    const peer={id,link,pc,until:Date.now()+14000,sequence:-1}
    peers.set(id,peer)
    pc.onconnectionstatechange=()=>{
      if(['failed','closed','disconnected'].includes(pc.connectionState)) peer.until=Date.now()+1500
      report()
    }
    pc.ondatachannel=e=>channel(peer,e.channel)
    return peer
  }

  function channel(peer,dc) {
    peer.channel=dc
    dc.onopen=()=>{
      report()
      if(packet) dc.send(packet)
    }
    dc.onclose=report
    dc.onmessage=event=>{
      if(peers.get(peer.id)!==peer || typeof event.data!=='string' || event.data.length>300) return
      try{
        const {id,x,z,heading,moving,emote,jump=0}=JSON.parse(event.data)
        if(!Number.isSafeInteger(id)||id<=peer.sequence||![x,z,heading,jump].every(Number.isFinite)
          ||Math.abs(x)>10.6||z< -6.1||z>7.3||Math.abs(heading)>3.15||jump<0||jump>.78||typeof moving!=='boolean') return
        peer.sequence=id
        const gesture=validEmote(emote)&&Number.isFinite(emote.age)&&emote.age>=0&&emote.age<gestureDuration(emote.name)?emote:null
        onMove(peer.id,{x,z,heading,moving,jump,emote:gesture})
      }catch{}
    }
  }

  async function send(peer,kind){
    const pc=peer.pc
    const desc=kind==='offer'?await pc.createOffer():await pc.createAnswer()
    await pc.setLocalDescription(desc)
    await settling(pc,1550)
    if(peers.get(peer.id)===peer && pc.localDescription)
      await publish({peer:peer.id,link:peer.link,kind,sdp:pc.localDescription.sdp})
  }

  async function offer(id){
    const peer=prepare(id,crypto.randomUUID())
    channel(peer,peer.pc.createDataChannel('casino-motion',{ordered:false,maxRetransmits:0}))
    await send(peer,'offer')
  }

  async function receive(signal,active){
    if(seen.has(signal.id)||!active.has(signal.sender)) return
    seen.add(signal.id)
    if(seen.size>280) seen.delete(seen.values().next().value)
    const link=signal.id.split(':')[0]
    if(signal.kind==='offer' && self>signal.sender){
      const peer=prepare(signal.sender,link)
      await peer.pc.setRemoteDescription({type:'offer',sdp:signal.sdp})
      await send(peer,'answer')
    }else if(signal.kind==='answer'){
      const peer=peers.get(signal.sender)
      if(peer?.link===link && peer.pc.signalingState==='have-local-offer')
        await peer.pc.setRemoteDescription({type:'answer',sdp:signal.sdp})
    }
  }

  return {
    update(players,signals=[]){
      const active=new Set(players.map(player=>player.id))
      for(const [id,peer] of peers) if(!active.has(id)){
        peers.delete(id);peer.pc.close();report()
      }
      for(const signal of signals) void receive(signal,active).catch(()=>{})
      for(const id of active){
        if(self>=id) continue
        const peer=peers.get(id)
        if(!peer || (peer.channel?.readyState!=='open'||['failed','closed','disconnected'].includes(peer.pc.connectionState))&&peer.until<Date.now()) void offer(id).catch(()=>{})
      }
    },
    motion(position,emote=null){
      const {x,z,heading,moving,jump}=position
      const values={x:+x.toFixed(3),z:+z.toFixed(3),heading:+heading.toFixed(3),moving,jump:+jump.toFixed(3)}
      const time=performance.now()
      const age=emote?time-emote.started:Infinity
      const gesture=emote&&age<gestureDuration(emote.name)?{id:emote.id,name:emote.name,age:Math.max(0,age)}:null
      const next=JSON.stringify([values,gesture?.id])
      if(time-sentAt<29 || next===signature && time-sentAt<360) return
      signature=next;sentAt=time
      packet=JSON.stringify({id:++motionCount,...values,emote:gesture})
      for(const {channel:dc} of peers.values()) if(dc?.readyState==='open'&&dc.bufferedAmount<2048) dc.send(packet)
    },
    close(){
      for(const peer of peers.values()) peer.pc.close()
      peers.clear()
      report()
    }
  }
}

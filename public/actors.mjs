import * as T from '/three.module.min.js'
import {articulateHuman,animateSoftTissue} from '/humans.mjs'
import {clamp,mix,emotes,gestureDuration,smokePuffs} from '/effects.mjs'

const between=(time,start,end)=>{
  const t=clamp((time-start)/(end-start))
  return t*t*(3-2*t)
}
const envelope=(time,start,raised,lower,end)=>between(time,start,raised)*(1-between(time,lower,end))
export function faceExpressionAt(time,offset,dancer,reduce=false){
  if(reduce) return {blink:0,smile:0}
  // Irregular, deterministic blink timing per avatar; no time-varying random
  // calls, so each transition is continuous across render frame rates.
  const phase=time+offset
  const slot=Math.floor(phase/5800)
  const delay=950+((Math.sin(slot*12.9898+offset*.013)*43758.5453)%1+1)%1*3900
  const blink=envelope(phase-slot*5800,delay,delay+72,delay+93,delay+220)
  const smile=(dancer?.46:.20)*(.53+.47*Math.sin(phase*.00083+offset*.001))
  return {blink,smile}
}
// Small, coordinated saccades with separate vergence for each eye. Motion
// is deterministic but not a mechanical sinusoidal sweep.
export function gazeAt(time,offset,targetX=0,targetY=0,distance=Infinity,reduce=false){
  if(reduce) return {brow:0,lx:0,ly:0,rx:0,ry:0}
  const phase=time+offset, step=1800, i=Math.floor(phase/step)
  const hash=n=>((Math.sin(n*78.233+offset*.017)*43758.5453)%1+1)%1
  const settle=between(phase-i*step,0,155)
  const x=mix(hash(i-1)*2-1,hash(i)*2-1,settle)
  const y=mix(hash(i+71)*2-1,hash(i+72)*2-1,settle)
  const nearby=Number.isFinite(distance)?clamp((3.2-distance)/1.8):0
  const horizontal=mix(x*.024,clamp(targetX,-1,1)*.032,nearby)
  const vertical=mix(y*.009,clamp(targetY,-1,1)*.013,nearby)
  const convergence=nearby*.006
  return {brow:.26+.24*Math.sin(phase*.0011),lx:horizontal+convergence,rx:horizontal-convergence,ly:vertical,ry:vertical}
}
const claps=[540,1020,1530,2070]
function clapClose(time){
  for(const beat of claps){
    if(time>=beat-185&&time<beat+195) return envelope(time,beat-185,beat,beat+12,beat+195)
  }
  return 0
}
function waveSwing(time){
  return Math.sin((time-380)*.014)*envelope(time,250,565,1600,2050)
}
const down=new T.Vector3(0,-1,0)
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const angle=(x,y,z)=>new T.Euler(x,y,z)
const turnSteps=12
const stepAngle=2*Math.PI/turnSteps
const stepTimes=[.63,.69,.66]
const startAngles=[3.03,3.54,2.77]
const orbitRadius=.45
const poleNormal=v(), poleUp=v(), poleAcross=v()
const gripFrame=new T.Matrix4(), gripRotation=new T.Quaternion(), torsoRotation=new T.Quaternion()
const liftOff=.13, touchDown=.86
const walkEase=t=>t*t*t*(10+t*(-15+6*t))

const spinAfterStep=6
const spinDuration=2.63
const danceBreak=2.75
const pauseDuration=spinDuration+danceBreak

function settleStep(distance){
  const zone=.24
  if(distance>=zone) return distance
  const t=distance/zone
  return zone*t*t*(2-t)
}

function spinClock(seconds,index,reduced){
  if(reduced) return {count:0,time:-1,routine:index}
  const stepTime=stepTimes[index]
  const before=spinAfterStep*stepTime
  const cycle=turnSteps*stepTime+pauseDuration
  // Offset the dancers so each spin can read on its own.
  const elapsed=seconds+index*3.47
  const cursor=elapsed%cycle
  const routine=(Math.floor(elapsed/cycle)+index)%3
  const time=cursor-before
  if(time<0) return {count:(before-settleStep(-time))/stepTime,time:-1,routine}
  if(time>=pauseDuration) return {count:(before+settleStep(time-pauseDuration))/stepTime,time:-1,routine}
  return {count:spinAfterStep,time,routine}
}

function swingPose(time){
  if(time<0) return {grasp:0,regrip:0,turn:0,lean:0,bodyLift:0,landing:0,toes:[0,0]}
  return {
    grasp:envelope(time,.08,.40,2.13,2.56),
    regrip:Math.max(envelope(time,.025,.13,.30,.49),envelope(time,1.80,1.96,2.38,2.60)),
    turn:between(time,.53,1.92)*Math.PI*2,
    lean:envelope(time,.23,.69,1.79,2.27),
    bodyLift:.19*envelope(time,.41,.83,1.57,2.00),
    landing:envelope(time,1.93,2.05,2.12,2.39),
    toes:[
      .32*envelope(time,.44,.88,1.57,1.95),
      .37*envelope(time,.52,.96,1.71,2.13)
    ]
  }
}

// A controlled finishing flourish after each pole spin. Each dancer cycles
// through an arm sweep, a side lunge and a held theatrical pose.
function flourishPose(time,routine){
  const elapsed=time-spinDuration
  const weight=envelope(elapsed,.13,.69,2.14,2.62)
  const phase=elapsed*Math.PI*2*.65
  return {weight,pulse:Math.sin(phase)*weight,
    sway:Math.cos(phase*.5)*weight,
    reach:weight*[.17,.03,.24][routine],rise:weight*[.10,-.04,.22][routine],
    low:weight*[.18,.75,.10][routine]}
}

function facing(angle,direction){
  // Look between the direction of travel and the pole.
  return Math.atan2(-Math.cos(angle)*.56-Math.sin(angle)*.83*direction,
    -Math.sin(angle)*.56+Math.cos(angle)*.83*direction)
}

function poleStep(seconds,index,reduced){
  const direction=index===1?-1:1
  const initial=startAngles[index]
  const {count,time,routine}=spinClock(seconds,index,reduced)
  const step=Math.floor(count)
  const fraction=count-step
  const bodyAngle=initial+(count-.03*Math.sin(fraction*Math.PI*2))*stepAngle*direction
  const inside=direction===1?1:0
  const phase=(count%turnSteps)/turnSteps
  // Put the weight over the opposite foot during each swing.
  const shift=Math.sin(count*Math.PI)*(inside===0?1:-1)
  const radius=orbitRadius+shift*.024+Math.sin(phase*Math.PI*2)*.025
  const feet=[0,1].map(foot=>{
    const swinging=foot===step%2
    const travel=walkEase(clamp((fraction-liftOff)/(touchDown-liftOff)))
    const stride=swinging?2*travel:1
    const placedAngle=initial+(step-1+stride)*stepAngle*direction
    const lift=swinging?Math.sin(travel*Math.PI)**1.25:0
    return {angle:reduced?initial+(foot===inside?.18:-.14)*direction:placedAngle,
      radius:orbitRadius+(foot===inside?-.087:.088),lift}
  })
  const reach=reduced?1:1-envelope(phase,.76,.87,.915,.995)
  return {direction,inside,phase,angle:bodyAngle,radius,feet,reach,shift,fraction,spin:swingPose(time),flourishPose:flourishPose(time,routine),routine}
}

export function gestureAt(gesture,now){
  if(!gesture) return null
  const time=now-gesture.started
  const duration=gestureDuration(gesture.name)
  if(time<0||time>=duration) return null
  const {name}=gesture
  return {name,time,lift:envelope(time,0,290,duration-380,duration),
    bow:name==='bow'?envelope(time,45,710,1480,2460):0}
}

export function createActorRig(Tools,scene,camera,reduce,onSmoke,makeHuman){
  const {group,mesh,cyl,box,sphere,shade,tor,mat,glow,canvasTexture,brass,mint,amber,white,black}=Tools
  const unitSphere=new T.SphereGeometry(1,13,9)
  const oval=(parent,x,y,z,w,h,d,m)=>{
    const part=mesh(parent,unitSphere,m,x,y,z)
    part.scale.set(w,h,d)
    return part
  }
  const tobacco=mat(0xcc9057,.02,.78), paper=mat(0xfff0da,.02,.68)
  const lighterShell=mat(0x4ca997,.53,.27)
  const emberMat=glow(0xff6327), flameOuter=glow(0xff8e26), flameInner=glow(0xffe6a3)

  function grip({fingers,thumb,side},amount,pinch=false){
    fingers.forEach(({root,tip},index)=>{
      const curl=pinch&&index<2?.34:amount
      root.rotation.x=curl*.95-.05
      tip.rotation.x=curl*1.52
      root.rotation.z=side*(1.5-index)*(.085-curl*.058)
    })
    thumb.rotation.z=side*(.58-amount*.34)
    thumb.rotation.x=amount*.79
  }
  function avatar(x,z,color,other=false,staff=false,variant=null,viewParent=null,armsOnly=Boolean(viewParent)){
    const o=group(viewParent??scene,x,0,z)
    const footShadow=armsOnly?null:shade(o,0,.06,1.12,.82)
    const circle=armsOnly?null:tor(o,.34,.012,0,.032,0,other?mint:amber)
    const index=Math.abs(Math.floor(color))%5
    const human=makeHuman(color,variant??(other&&index%2===0?'guest':'staff'),index,staff,armsOnly)
    const body=group(o,0,0,0), torso=group(body,0,human.hip,human.dancer?human.hipDepth:0)
    body.add(human.mesh)
    const head=group(torso,...human.head.toArray())
    const legs=[], arms=[], joints=[]
    human.legs.forEach(rig=>{
      const leg=group(body,...rig.position.toArray())
      const shin=group(leg,0,-rig.upperLength,0)
      legs.push({leg,shin,upperLength:rig.upperLength,lowerLength:rig.lowerLength,plant:null})
    })
    human.arms.forEach((rig,indexInRig)=>{
      const side=indexInRig===0?1:-1
      const arm=group(torso,...rig.position.toArray())
      const elbow=group(arm,0,-rig.upperLength,0)
      const palm=group(elbow,0,-rig.lowerLength,0)
      const fingers={palm,side:-side,thumb:new T.Object3D(),
        fingers:Array.from({length:4},()=>({root:new T.Object3D(),tip:new T.Object3D()}))}
      palm.rotation.x=Math.PI
      grip(fingers,.35)
      arm.rotation.z=side*.095
      arms.push(arm)
      joints.push({arm,elbow,fingers,side,upperLength:rig.upperLength,lowerLength:rig.lowerLength})
    })
    const figure={o,body,torso,circle,legs,arms,joints,footShadow,mouth:human.mouth,head,
      eyes:human.eyes,human,blinkOffset:index*1351+Math.round(Math.abs(x*137+z*541))}
    articulateHuman(figure)
    return figure
  }

  const along=v(), bend=v(), elbowPoint=v(), forearm=v(), inverse=new T.Quaternion(), wrist=new T.Quaternion()
  function solveJoint(first,second,upper,lower,target,pole){
    along.subVectors(target,first.position)
    const raw=along.length()
    const length=clamp(raw,Math.max(.055,Math.abs(upper-lower)+.002),upper+lower-.002)
    if(raw<1e-6) along.copy(down)
    else along.divideScalar(raw)
    bend.copy(pole).addScaledVector(along,-pole.dot(along))
    if(bend.lengthSq()<1e-8){
      bend.set(Math.abs(along.x)<.8?1:0,Math.abs(along.x)<.8?0:1,0)
      bend.addScaledVector(along,-bend.dot(along))
    }
    bend.normalize()
    const offset=(length*length+upper*upper-lower*lower)/(2*length)
    elbowPoint.copy(along).multiplyScalar(offset).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-offset*offset)))
    first.quaternion.setFromUnitVectors(down,forearm.copy(elbowPoint).normalize())
    inverse.copy(first.quaternion).invert()
    forearm.copy(along).multiplyScalar(length).sub(elbowPoint).normalize().applyQuaternion(inverse)
    second.quaternion.setFromUnitVectors(down,forearm)
  }
  function reach({arm,elbow,fingers,upperLength,lowerLength},target,rotation,pole){
    solveJoint(arm,elbow,upperLength,lowerLength,target,pole)
    wrist.copy(arm.quaternion).multiply(elbow.quaternion).invert()
    fingers.palm.quaternion.setFromEuler(rotation).premultiply(wrist)
  }

  function smokeKit(parent){
    const cigarette=group(parent,0,0,0)
    cyl(cigarette,.008,.008,.084,-.070,0,0,paper,12).rotation.z=Math.PI/2
    cyl(cigarette,.008,.008,.029,-.0145,0,0,tobacco,12).rotation.z=Math.PI/2
    const ember=oval(cigarette,-.113,0,0,.004,.008,.008,emberMat)
    const lighter=group(parent,0,0,0)
    box(lighter,.035,.058,.021,0,0,0,lighterShell)
    box(lighter,.035,.015,.022,0,.033,0,brass)
    cyl(lighter,.009,.009,.023,.006,.046,0,black,10).rotation.x=Math.PI/2
    const flame=group(lighter,-.008,.059,0)
    mesh(flame,new T.ConeGeometry(.012,.045,12),flameOuter,0,.004,0).rotation.z=-.12
    oval(flame,0,-.005,0,.008,.014,.008,flameInner)
    return {cigarette,ember,lighter,flame}
  }

  const smokeTexture=canvasTexture(96,96,(ctx,w,h)=>{
    const fade=ctx.createRadialGradient(w/2,h/2,1,w/2,h/2,w/2)
    fade.addColorStop(0,'rgba(249,231,236,.68)')
    fade.addColorStop(.58,'rgba(213,199,225,.28)')
    fade.addColorStop(1,'rgba(213,199,225,0)')
    ctx.fillStyle=fade
    ctx.fillRect(0,0,w,h)
  })
  function addSmoke(parent){
    return Array.from({length:5},()=>{
      const sprite=new T.Sprite(new T.SpriteMaterial({map:smokeTexture,transparent:true,depthWrite:false,opacity:0}))
      parent.add(sprite)
      return sprite
    })
  }
  function drawSmoke(sprites,time,mouth,direction){
    const exhale=smokePuffs.find(start=>time>=start+609&&time<start+1660)
    sprites.forEach((sprite,index)=>{
      const t=exhale==null?-1:(time-exhale-609-index*86)/690
      sprite.visible=t>=0&&t<1
      if(!sprite.visible) return
      const spread=.043+t*.138
      sprite.position.copy(mouth)
      sprite.position.x+=Math.sin(t*7+index)*.043*t
      sprite.position.y+=t*.125
      sprite.position.z+=direction*(.055+t*.26)
      sprite.scale.set(spread,spread*1.17,1)
      sprite.material.opacity=Math.sin(t*Math.PI)*.52
    })
  }

  function smokePose(kit,time,mouth,first){
    const {cigarette,ember,lighter,flame}=kit
    const mirror=first?1:-1
    const ready=first?v(.223,-.136,-.374):v(-.20,.238,.239)
    const low=first?v(.30,-.43,-.44):v(-.24,-.104,.108)
    const draw=smokePuffs.reduce((peak,start)=>Math.max(peak,envelope(time,start-270,start+115,start+545,start+980)),0)
    const light=envelope(time,120,570,1450,1770)
    const lift=envelope(time,0,410,7240,gestureDuration('smoke'))
    cigarette.visible=true
    cigarette.position.copy(low).lerp(ready,lift)
    cigarette.position.lerp(first?v(.078,-.075,-.366):v(-.051,.367,.247),light)
    cigarette.position.lerp(mouth,draw)
    cigarette.rotation.set(0,first?mix(mix(-2.29,-.39,light),-1.96,draw):mix(.79,1.04,draw),.10)
    const drags=smokePuffs.filter(start=>time>start+540).length
    cigarette.scale.x=mix(1,.68,drags/3)
    const size=first?1:.86
    cigarette.scale.set(cigarette.scale.x*size,size,size)
    ember.visible=time>=1060
    ember.scale.set(.004*(1+.7*draw),.008*(1+.29*draw),.008*(1+.29*draw))
    const right=cigarette.position.clone().add(v(-.044*cigarette.scale.x,-.041,-.005).applyEuler(cigarette.rotation))
    // The wrist stays underneath the grip while the filter touches the lips.
    right.y-=.013
    lighter.visible=time<1810
    const tip=cigarette.position.clone().add(v(-.113*cigarette.scale.x,0,0).applyEuler(cigarette.rotation))
    lighter.position.copy(first?v(-.26,-.43,-.43):v(.22,-.101,.14))
    lighter.position.lerp(tip.sub(v(-.008,.083,0)),light)
    flame.visible=time>=570&&time<1450
    flame.scale.setScalar(reduce?1:1+Math.sin(time*.068)*.12)
    const left=lighter.position.clone().add(v(-mirror*.017,-.053,first?.012:-.012))
    return {left,right}
  }

  const first=group(camera,0,0,0)
  first.visible=false
  scene.add(camera)
  const firstAvatar=avatar(0,.105,0xa14675,false,false,'staff',first)
  const firstTorso=firstAvatar.torso
  firstAvatar.o.rotation.y=Math.PI
  firstAvatar.o.position.y=-.29-firstAvatar.human.hip-firstAvatar.joints[0].arm.position.y
  const viewTurn=new T.Quaternion().setFromAxisAngle(v(0,1,0),Math.PI)
  const palmTurn=new T.Quaternion()
  const localKit=smokeKit(first)
  const localSmoke=addSmoke(first)
  const firstMouth=v(.012,-.139,-.255)
  const firstRestDepth=firstAvatar.o.position.z
  const offHand=firstAvatar.human.arms[0].upper
  const offHandHeight=offHand.position.y
  let lastSmokeStage=-1
  function moveFirst(joint,point,rotation,curl,pinch=false){
    const target=point.sub(firstAvatar.o.position).applyQuaternion(viewTurn).sub(firstTorso.position)
    reach(joint,target,angle(0,0,0),v(joint.side*.73,-1,-.38))
    palmTurn.setFromEuler(rotation).premultiply(viewTurn)
    wrist.copy(joint.arm.quaternion).multiply(joint.elbow.quaternion).invert()
    joint.fingers.palm.quaternion.copy(palmTurn).premultiply(wrist)
    grip(joint.fingers,curl,pinch)
  }
  const lowerFirst=(joint,side)=>moveFirst(joint,v(side*.31,-.80,-.31),angle(-.72,0,0),.33)
  function pointAtControl(interaction){
    const {age,point,lever}=interaction
    const lift=reduce?1:envelope(age,0,235,730,940)
    const target=camera.worldToLocal(point.clone())
    const rest=v(.36,-.60,-.33)
    const rotation=lever?angle(.12,-.47,.38):angle(-1.3,-.08,.12)
    const wristTarget=target.clone().add(lever?v(.025,-.054,.082):v(.014,-.028,.137))
    const right=firstAvatar.joints.find(joint=>joint.side===-1)
    const rig=firstAvatar.human.arms[firstAvatar.joints.indexOf(right)]
    firstAvatar.o.position.z=Math.min(0,(wristTarget.z+.56)*lift)
    offHand.position.y=offHandHeight-.75
    localKit.cigarette.visible=localKit.lighter.visible=false
    drawSmoke(localSmoke,-1,firstMouth,-1)
    for(const joint of firstAvatar.joints) if(joint!==right) lowerFirst(joint,-joint.side)
    const curl=lever?mix(.24,.91,between(age,160,260)):.80
    const pose=wrist=>{
      moveFirst(right,wrist,rotation,curl)
      if(!lever){
        const index=right.fingers.fingers[0]
        index.root.rotation.x=-.06
        index.tip.rotation.x=.02
      }
      articulateHuman(firstAvatar)
    }
    const wrist=rest.lerp(wristTarget,lift)
    pose(wrist.clone())
    const finger=rig.bones[1]
    const tip=finger[2].getWorldPosition(v())
    const contact=lever?finger[1].getWorldPosition(v()).lerp(rig.bones[0][1].getWorldPosition(v()),.55):
      tip.addScaledVector(tip.clone().sub(finger[1].getWorldPosition(v())),.65)
    const correction=target.sub(camera.worldToLocal(contact)).clampLength(0,.23).multiplyScalar(lift)
    pose(wrist.add(correction))
  }
  function firstPerson(gesture,overhead,interaction){
    const smoking=gesture?.name==='smoke'
    const stage=smoking?smokePuffs.filter(start=>gesture.time>=start).length:-1
    if(stage!==lastSmokeStage){lastSmokeStage=stage;onSmoke(stage)}
    first.visible=Boolean(gesture||interaction)&&!overhead
    if(!first.visible) return
    if(interaction){pointAtControl(interaction);return}
    firstAvatar.o.position.z=firstRestDepth
    offHand.position.y=offHandHeight
    const {name,time,lift,bow}=gesture
    localKit.cigarette.visible=false
    localKit.lighter.visible=false
    drawSmoke(localSmoke,smoking?time:-1,firstMouth,-1)
    const smoke=smoking?smokePose(localKit,time,firstMouth,true):null
    const grips=[]
    for(const joint of firstAvatar.joints){
      const side=-joint.side
      const visible=(name!=='wave'||side===1)&&(!smoking||side===1||time<1810)
      if(!visible){lowerFirst(joint,side);continue}
      const rest=v(side*.29,-.63,-.33)
      let point, rotation, curl=.21
      if(smoking){
        point=side===1?smoke.right:smoke.left
        rotation=side===1?angle(-.49,-.19,-.13):angle(.09,.28,.21)
        curl=side===1?.83:.79
      }else if(name==='clap'){
        const close=clapClose(time)
        point=v(.015+side*mix(.192,.0125,close),-.178+side*.004,mix(-.474,-.402,close))
        rotation=angle(-.13,-side*Math.PI/2,side*.035)
        curl=.05
      }else if(name==='wave'){
        const wave=reduce?0:waveSwing(time)
        point=v(.211+wave*.050,-.113-wave*.018,-.507+wave*.015)
        rotation=angle(.24+wave*.11,Math.PI+.19,-.22+wave*.55)
        curl=.13
      }else if(name==='cheer'){
        point=v(side*.202,.036+Math.sin(time*.009+side)*.035,-.521)
        rotation=angle(.11,-side*.27,-side*.23)
        curl=.56
      }else{
        point=v(side*.143,-.255,-.495+bow*.037)
        rotation=angle(-1.04,-side*.18,-side*.30)
        curl=.28
      }
      if(smoking) grips.push({joint,point:point.clone(),rotation,curl,side})
      moveFirst(joint,smoking?point:rest.lerp(point,lift),rotation,curl,smoking&&side===1)
    }
    articulateHuman(firstAvatar)
    for(const {joint,point,rotation,curl,side} of grips){
      const bones=firstAvatar.human.arms[firstAvatar.joints.indexOf(joint)].bones
      const contact=bones[1][1].getWorldPosition(v()).lerp(bones[side===1?2:0][1].getWorldPosition(v()),.5)
      const prop=side===1?localKit.cigarette:localKit.lighter
      const target=prop.localToWorld(side===1?v(-.048,0,0):v(0,-.013,.002))
      const shift=first.worldToLocal(target).sub(first.worldToLocal(contact)).clampLength(0,.15)
      moveFirst(joint,point.add(shift),rotation,curl,side===1)
    }
    if(grips.length) articulateHuman(firstAvatar)
  }

  function pose(figure,gesture,moving,stride,sitting){
    const {torso,joints}=figure
    const {name,time,lift,bow}=gesture??{}
    torso.rotation.x=bow?bow*.78:0
    torso.rotation.z=name==='cheer'&&!reduce?Math.sin(time*.008)*lift*.08:0
    torso.position.y=figure.human.hip+(moving||reduce?0:Math.sin(performance.now()*.002+figure.blinkOffset)*.006)
    const smoking=name==='smoke'
    if(smoking&&!figure.smoke) figure.smoke={kit:smokeKit(torso),sprites:addSmoke(torso)}
    const props=figure.smoke
    const smoke=smoking?smokePose(props.kit,time,figure.mouth,false):null
    if(props){
      if(!smoking) props.kit.cigarette.visible=props.kit.lighter.visible=false
      drawSmoke(props.sprites,smoking?time:-1,figure.mouth,1)
    }
    joints.forEach((joint,index)=>{
      const {side,arm,elbow,fingers}=joint
      fingers.poleCurl=undefined
      fingers.poleContact=0
      const step=index===0?stride:-stride
      const target=v(side*.227,mix(-.114,.044,sitting),mix(-step*.183,.281,sitting))
      const pole=v(side*.70,-1,-.28)
      const rotation=angle(Math.PI+step*.23,0,side*.05)
      let curl=.33
      if(smoking){
        if(index===1||time<1810){
          target.copy(index===1?smoke.right:smoke.left)
          rotation.set(.22,side*.18,-side*.35)
          curl=.80
        }
      }else if(name==='clap'){
        const close=clapClose(time)
        target.lerp(v(-.015+side*mix(.205,.017,close),.282+side*.004,.313),lift)
        rotation.set(.17,-side*Math.PI/2,side*.035)
        curl=.04
      }else if(name==='wave'&&index===1){
        const swing=reduce?0:waveSwing(time)
        target.lerp(v(-.311-swing*.046,.548-swing*.023,.158+swing*.012),lift)
        rotation.set(.21+swing*.09,.08,.22+swing*.57)
        curl=.13
      }else if(name==='cheer'){
        target.lerp(v(side*.302,.678+Math.sin(time*.009+side)*.034,.142),lift)
        rotation.set(.11,side*.20,side*.28)
        curl=.56
      }else if(name==='bow'){
        target.lerp(v(side*.157,.064,.175),lift)
        rotation.set(2.12,side*.20,side*.30)
      }
      if(gesture||sitting>.02){
        reach(joint,target,rotation,pole)
      }else{
        arm.rotation.set(moving?-step*.54:.037,0,side*.105)
        elbow.rotation.set(-.12-Math.max(0,-step)*.43,0,0)
        fingers.palm.rotation.set(Math.PI,0,0)
      }
      grip(fingers,curl,smoking&&index===1)
    })
    return gesture?emotes[name].icon:''
  }
  function locomotion(figure,moving,facing,dt,sitting=0){
    const {o,body,human,legs}=figure
    const gait=figure.gait??={phase:0,weight:0,last:o.position.clone(),feet:[null,null],air:0,landing:0}
    const delta=o.position.clone().sub(gait.last)
    gait.last.copy(o.position)
    const distance=Math.hypot(delta.x,delta.z)
    const airborne=o.position.y>.055
    if(distance>1.2) gait.feet=[null,null]
    if(gait.air&&!airborne) gait.landing=1
    gait.air=airborne
    gait.landing=Math.max(0,gait.landing-dt*5.5)
    gait.weight=mix(gait.weight,Number(moving&&!airborne&&sitting<.05),1-Math.exp(-dt*12))
    const speed=Math.min(4.45,distance/Math.max(dt,.001))
    gait.phase+=moving&&!airborne?Math.min(distance,.25)/(.72+speed*.19)*Math.PI*2:0
    const turn=Math.atan2(Math.sin(facing-body.rotation.y),Math.cos(facing-body.rotation.y))
    body.rotation.y+=turn*(1-Math.exp(-dt*11))
    const yaw=o.rotation.y+body.rotation.y
    const swing=Math.sin(gait.phase)
    body.position.y=-.045-.16*sitting-.057*gait.landing+.009*gait.weight*Math.cos(gait.phase*2)
    body.updateWorldMatrix(true,false)
    const forward=v(Math.sin(yaw),0,Math.cos(yaw))
    const motion=distance>1e-5?v(delta.x/distance,0,delta.z/distance):forward
    const floorTargets=[]
    for(const [index,limb] of legs.entries()){
      const side=index===0?1:-1
      const phase=((gait.phase/(Math.PI*2)+index*.5)%1+1)%1
      const stance=mix(.56,.36,clamp((speed-1.6)/2.85))
      const isSwing=phase>=stance
      const rest=body.localToWorld(v(limb.leg.position.x,human.ankle-body.position.y,limb.leg.position.z+.025))
      const foot=gait.feet[index]??={position:rest.clone(),from:rest.clone(),to:rest.clone(),swing:false,yaw}
      const seated=v(limb.leg.position.x,.35,.36)
      if(sitting>.015||airborne){
        const airPose=v(limb.leg.position.x,human.ankle+.12,.075+side*.045)
        const target=v(limb.leg.position.x,human.ankle-body.position.y,.025)
          .lerp(airPose,airborne?.82:0).lerp(seated,sitting)
        solveJoint(limb.leg,limb.shin,limb.upperLength,limb.lowerLength,target,v(side*.12,0,1))
        foot.position.copy(rest)
        foot.swing=false
        limb.plant??=new T.Quaternion()
        limb.plant.setFromEuler(angle(-.14*Number(airborne),0,0))
        continue
      }
      if(moving&&gait.weight>.1){
        if(isSwing&&!foot.swing){
          foot.from.copy(foot.position)
          foot.to.copy(rest)
          foot.yaw=yaw
        }
        if(isSwing){
          const t=clamp((phase-stance)/(1-stance))
          // Replan while the foot is airborne so a corner does not leave
          // the next contact stranded along the previous direction.
          foot.to.copy(rest).addScaledVector(motion,(.72+speed*.19)*((1-stance)*(1-t)+stance*.48))
          foot.position.copy(foot.from).lerp(foot.to,walkEase(t))
          foot.position.y=rest.y+Math.sin(t*Math.PI)*(.065+.025*speed/4.45)
        }else if(foot.swing) foot.position.copy(foot.to)
        foot.swing=isSwing
      }else{
        // Ease the last step back under the hips rather than snapping to idle.
        foot.position.lerp(rest,1-Math.exp(-dt*6))
        foot.swing=false
        const d=Math.atan2(Math.sin(yaw-foot.yaw),Math.cos(yaw-foot.yaw))
        foot.yaw+=d*(1-Math.exp(-dt*8))
      }
      // A late network correction may place a planted ankle outside
      // the leg's reachable circle; release that contact and recover.
      const offset=foot.position.clone().sub(rest)
      const reach=.43
      foot.recovering=Math.hypot(offset.x,offset.z)>reach
      if(foot.recovering){
        offset.y=0
        offset.clampLength(0,reach)
        foot.position.x=rest.x+offset.x
        foot.position.z=rest.z+offset.z
      }
      floorTargets.push({limb,foot,side})
    }
    // Keep a planted ankle reachable by slightly lowering the pelvis, rather
    // than pulling the foot through the floor or sliding it to the hip.
    let reachDrop=0
    for(const {limb,foot} of floorTargets){
      if(foot.swing) continue
      const hip=body.localToWorld(limb.leg.position.clone())
      const horizontal=Math.hypot(hip.x-foot.position.x,hip.z-foot.position.z)
      const length=limb.upperLength+limb.lowerLength-.004
      const vertical=Math.sqrt(Math.max(0,length*length-horizontal*horizontal))
      reachDrop=Math.max(reachDrop,hip.y-foot.position.y-vertical)
    }
    gait.reachDrop=floorTargets.length?Math.min(.075,Math.max(reachDrop,(gait.reachDrop??0)*Math.exp(-dt*12))):0
    body.position.y-=gait.reachDrop
    body.updateWorldMatrix(true,false)
    for(const {limb,foot,side} of floorTargets){
      const target=body.worldToLocal(foot.position.clone())
      solveJoint(limb.leg,limb.shin,limb.upperLength,limb.lowerLength,target,v(side*.12,0,1))
      limb.plant??=new T.Quaternion()
      limb.plant.setFromEuler(angle(0,foot.yaw-yaw,0))
    }
    const gesture=gestureAt(figure.emote,performance.now())
    return pose(figure,gesture,gait.weight>.04,swing*.52*gait.weight,sitting)
  }
  function expression(figure,time,pitch=0,yaw=0){
    const {blink,smile}=faceExpressionAt(time,figure.blinkOffset,figure.human.dancer,reduce)
    figure.head.rotation.x=pitch
    figure.head.rotation.y=yaw
    const target=figure.head.worldToLocal(camera.getWorldPosition(v()))
    const distance=target.length()
    const gaze=gazeAt(time,figure.blinkOffset,target.x/Math.max(.35,target.z),target.y/Math.max(.35,target.z),target.z>0?distance:Infinity,reduce)
    figure.human.animateFace?.(blink,smile,gaze.brow,gaze.lx,gaze.ly,gaze.rx,gaze.ry)
    for(const eye of figure.eyes) eye.scale.y=1-blink*.91
    articulateHuman(figure)
    figure.human.updateCpuSkin?.(time)
  }
  function graspPole(figure,hand,pole,radius,azimuth,direction,height,contact,ready,open){
    poleNormal.set(Math.cos(azimuth),0,Math.sin(azimuth))
    poleUp.set(-poleNormal.z*direction,0,poleNormal.x*direction).normalize()
    poleAcross.crossVectors(poleUp,poleNormal).negate().normalize()
    // The closed grip is placed at the middle finger joints, not the wrist.
    const wristTarget=v(pole.x,height,pole.z).addScaledVector(poleNormal,radius+.016)
      .addScaledVector(poleUp,-.105)
    figure.torso.worldToLocal(wristTarget)
    figure.torso.getWorldQuaternion(torsoRotation).invert()
    poleNormal.negate()
    gripFrame.makeBasis(poleAcross,poleUp,poleNormal)
    gripRotation.setFromRotationMatrix(gripFrame).premultiply(torsoRotation)
    solveJoint(hand.arm,hand.elbow,hand.upperLength,hand.lowerLength,ready.lerp(wristTarget,contact),
      v(hand.side*.86,-.65,.43))
    wrist.copy(hand.arm.quaternion).multiply(hand.elbow.quaternion).invert()
    hand.fingers.palm.quaternion.setFromEuler(open).slerp(gripRotation,contact).premultiply(wrist)
    hand.fingers.poleContact=contact
    hand.fingers.poleCurl=between(contact,.46,1)
    grip(hand.fingers,hand.fingers.poleCurl)
  }

  function dance(figure,time,pole,floorY,index,radius,updateTissue=true){
    const step=poleStep(time,index,reduce)
    const {direction,inside,feet,phase,shift,fraction,spin,flourishPose:finish,routine}=step
    const azimuth=step.angle+direction*spin.turn+finish.sway*.082
    const turn=Math.PI*2*phase
    const yaw=facing(azimuth,direction)+direction*(.24*finish.weight-.88*spin.grasp)
    const flourish=Math.sin(turn-.5)
    const sway=reduce?0:Math.sin(fraction*Math.PI*2)
    const orbit=step.radius-.061*spin.lean+.025*spin.bodyLift+.022*finish.weight-.017*finish.pulse
    figure.o.position.set(pole.x+Math.cos(azimuth)*orbit,floorY,pole.z+Math.sin(azimuth)*orbit)
    figure.o.rotation.y=yaw
    figure.torso.rotation.set(.035+flourish*.060+.10*spin.lean-.09*spin.landing+.09*finish.low+.028*finish.pulse,
      .054*flourish-.15*direction*spin.grasp,-.065*direction+shift*.023+.10*direction*spin.lean+.082*finish.sway)
    figure.o.updateWorldMatrix(true,false)
    const ankles=feet.map((foot,side)=>{
      const tuck=between(spin.toes[side],0,.30)
      const swivel=foot.angle+direction*(spin.turn-(side===inside?.22:.47)*tuck)
      const reach=foot.radius+(side===inside?-.04:.049)*tuck
      return {swivel,tuck,position:v(pole.x+Math.cos(swivel)*reach,
        floorY+figure.human.ankle+.049*foot.lift+spin.toes[side],pole.z+Math.sin(swivel)*reach)}
    })
    let hipHeight=-.039+(1-Math.cos(fraction*Math.PI*2))*.007+spin.bodyLift-.062*spin.landing-.093*finish.low+.015*finish.pulse
    for(const [side,limb] of figure.legs.entries()){
      const target=ankles[side].position
      const hip=figure.o.localToWorld(limb.leg.position.clone())
      const horizontal=Math.hypot(target.x-hip.x,target.z-hip.z)
      const reach=limb.upperLength+limb.lowerLength-.008
      const ceiling=target.y-hip.y+Math.sqrt(Math.max(0,reach**2-horizontal**2))
      const overlap=Math.max(0,.012-Math.abs(hipHeight-ceiling))
      hipHeight=Math.min(hipHeight,ceiling)-overlap**2/.048
    }
    figure.body.position.y=hipHeight
    figure.body.updateWorldMatrix(true,false)

    figure.legs.forEach((limb,side)=>{
      const foot=feet[side], {position,swivel,tuck}=ankles[side]
      const ankle=figure.body.worldToLocal(position)
      solveJoint(limb.leg,limb.shin,limb.upperLength,limb.lowerLength,ankle,v(side===0?.14:-.14,.015,1))
      limb.plant??=new T.Quaternion()
      const toeOut=side===0?.075:-.075
      const footYaw=facing(swivel,direction)-yaw-direction*.66*tuck+toeOut
      limb.plant.setFromEuler(angle(-foot.lift*.24-.42*spin.toes[side],footYaw,.12*tuck*(side===0?-1:1)))
    })

    const hand=figure.joints[inside]
    const free=figure.joints[1-inside]
    figure.torso.updateWorldMatrix(true,false)
    const gripAngle=azimuth+direction*(.28+Math.sin(turn)*.08-.13*spin.grasp)
    const contact=mix(step.reach,1,spin.grasp)*(1-finish.weight)*(1-spin.regrip)
    const handHeight=floorY+mix(figure.human.height*.865,figure.human.height*.960,spin.grasp)
    graspPole(figure,hand,pole,radius,gripAngle,direction,handHeight,contact,
      v(hand.side*(.253+finish.reach*.5),.17+finish.rise-.17*finish.low,.156+.039*finish.weight),angle(.93+1.6*finish.weight,hand.side*.19,hand.side*.28))

    const sweep=envelope(phase,.11,.31,.43,.70)
    const freeTarget=v(free.side*(.215+.171*sweep+finish.reach),-.021+.345*sweep+finish.rise,.155+.10*flourish+.06*finish.weight)
    const freePalm=angle(2.67-1.29*sweep,-free.side*(.78-.38*sweep),-free.side*.16)
    if(spin.grasp>0){
      const lowerAngle=azimuth-direction*(.30+.055*spin.lean)
      const lowerHeight=floorY+figure.human.height*.853
      graspPole(figure,free,pole,radius,lowerAngle,-direction,lowerHeight,spin.grasp,freeTarget,freePalm)
    }else{
      free.fingers.poleCurl=undefined
      free.fingers.poleContact=0
      reach(free,freeTarget,freePalm,v(free.side*.83,-.65,.38))
      grip(free.fingers,.26-.075*sweep)
    }
    expression(figure,time*1000,.034+sway*.025-.13*spin.lean-.22*finish.weight,direction*(.11-.22*flourish-.17*spin.lean))
    if(updateTissue) animateSoftTissue(figure.human,time,!reduce)
  }
  function privateDance(figure,time,pole,floorY){
    const blend=between(time,0,1.4)
    if(blend===0) return
    const beat=reduce?0:time*Math.PI*2*.73
    const sway=Math.sin(beat)*.075
    const center=v(pole.x+sway,floorY,pole.z-.76+Math.cos(beat*.5)*.064)
    const footPositions=figure.human.legs.map(rig=>rig.foot.getWorldPosition(v()))
    figure.o.position.lerp(center,blend)
    const yaw=figure.o.rotation.y
    const turn=Math.atan2(Math.sin(Math.PI-yaw),Math.cos(Math.PI-yaw))
    figure.o.rotation.y=yaw+turn*blend+Math.sin(beat*.46)*.26*blend
    figure.body.position.y=mix(figure.body.position.y,-.074+Math.cos(beat)*.026,blend)
    figure.torso.rotation.x=mix(figure.torso.rotation.x,.06+Math.cos(beat*.51)*.10,blend)
    figure.torso.rotation.z=mix(figure.torso.rotation.z,Math.sin(beat)*.15,blend)
    figure.o.updateWorldMatrix(true,true)
    for(const [index,limb] of figure.legs.entries()){
      const side=index===0?-1:1
      const contact=v(pole.x+side*.14,floorY+figure.human.ankle,pole.z-.78+side*.075)
      const foot=footPositions[index].lerp(contact,blend)
      foot.y+=Math.sin(Math.PI*blend)*(.069-index*.022)
      solveJoint(limb.leg,limb.shin,limb.upperLength,limb.lowerLength,
        figure.body.worldToLocal(foot),v(-side*.24,.01,1))
      limb.plant??=new T.Quaternion()
      limb.plant.setFromEuler(angle(0,(Math.PI-figure.o.rotation.y)*blend,0))
    }
    for(const hand of figure.joints){
      const swing=Math.sin(beat*.7+hand.side)*.065
      const wrist=hand.fingers.palm.getWorldPosition(v())
      const pose=v(hand.side*(.29+swing),.14+hand.side*sway*2,.13)
      hand.fingers.poleCurl=undefined
      hand.fingers.poleContact=0
      reach(hand,figure.torso.worldToLocal(wrist).lerp(pose,blend),
        angle(mix(1.6,2.50,blend),hand.side*.12,hand.side*(.39+swing*3)),v(hand.side,-.66,.35))
      grip(hand.fingers,.24)
    }
    expression(figure,time*1000,.04,-Math.sin(beat*.6)*.18)
    animateSoftTissue(figure.human,time+8,!reduce)
  }
  return {avatar,firstPerson,pose,locomotion,expression,dance,privateDance,setBody:value=>firstAvatar.human.setBody(value)}
}

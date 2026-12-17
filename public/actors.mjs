import * as T from '/three.module.min.js'
import {articulateHuman} from '/humans.mjs'
import {clamp,mix,emotes,gestureDuration,smokePuffs} from '/effects.mjs'

const between=(time,start,end)=>{
  const t=clamp((time-start)/(end-start))
  return t*t*(3-2*t)
}
const envelope=(time,start,raised,lower,end)=>between(time,start,raised)*(1-between(time,lower,end))
const claps=[540,1050,1560,2070]
const clapClose=time=>Math.max(...claps.map(beat=>envelope(time,beat-185,beat-25,beat+42,beat+195)))
const down=new T.Vector3(0,-1,0)
const up=new T.Vector3(0,1,0)
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const angle=(x,y,z)=>new T.Euler(x,y,z)
const style=[
  [0xa9755f,0x382626],[0xa66b50,0x211c22],[0xe1aa8d,0x614131],
  [0x885741,0x272126],[0xc88568,0x35262d]
]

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

  function hand(parent,skin,side){
    const palm=group(parent,0,0,0)
    oval(palm,0,.026,0,.037,.044,.017,skin)
    const fingers=[]
    for(let i=0;i<4;i++){
      const length=[.049,.057,.055,.043][i]
      const root=group(palm,(i-1.5)*.016*side,.052,0)
      oval(root,0,length*.29,0,.0085,length*.34,.009,skin)
      const tip=group(root,0,length*.53,0)
      oval(tip,0,length*.21,0,.0078,length*.29,.008,skin)
      fingers.push({root,tip})
    }
    const thumb=group(palm,-side*.029,.017,.007)
    thumb.rotation.z=side*.51
    oval(thumb,0,.017,0,.011,.029,.010,skin)
    return {palm,fingers,thumb,side}
  }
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
  function avatar(x,z,color,other=false,staff=false,variant=null){
    const o=group(scene,x,0,z)
    const footShadow=shade(o,0,.06,1.12,.82)
    const circle=tor(o,.34,.012,0,.032,0,other?mint:amber)
    const index=Math.abs(Math.floor(color))%style.length
    const human=makeHuman(color,variant??(other&&index%2===0?'guest':'staff'),index,staff)
    const body=group(o,0,0,0), torso=group(body,0,human.hip,0)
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
      eyes:human.eyes,human,blinkOffset:index*1351}
    articulateHuman(figure)
    return figure
  }

  const along=v(), bend=v(), elbowPoint=v(), forearm=v(), inverse=new T.Quaternion(), wrist=new T.Quaternion()
  function solveJoint(first,second,upper,lower,target,pole){
    along.subVectors(target,first.position)
    const length=clamp(along.length(),.055,upper+lower-.002)
    along.normalize()
    bend.copy(pole).addScaledVector(along,-pole.dot(along)).normalize()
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
  const localCloth=mat(new T.Color(0xa14675).lerp(new T.Color(0x313442),.38),.02,.79)
  const localSkin=mat(style[0][0],.02,.67)
  const firstArms=[-1,1].map(side=>{
    const sleeve=cyl(first,.040,.072,1,0,0,0,localCloth,15)
    const cuff=cyl(first,.042,.043,.023,0,0,0,white,15)
    return {side,sleeve,cuff,fingers:hand(first,localSkin,side)}
  })
  const localKit=smokeKit(first)
  const localSmoke=addSmoke(first)
  const firstMouth=v(.012,-.139,-.255)
  let lastSmokeStage=-1
  function moveFirst({side,sleeve,cuff,fingers},point,rotation,curl,pinch=false){
    const elbow=v(side*.37,-.43,-.20)
    const axis=point.clone().sub(elbow)
    sleeve.scale.y=axis.length()
    sleeve.position.copy(elbow).lerp(point,.5)
    sleeve.quaternion.setFromUnitVectors(up,axis.normalize())
    cuff.position.copy(point).addScaledVector(axis,-.012)
    cuff.quaternion.copy(sleeve.quaternion)
    fingers.palm.position.copy(point)
    fingers.palm.rotation.copy(rotation)
    grip(fingers,curl,pinch)
  }
  function pointAtControl(interaction){
    const {age,point,lever}=interaction
    const lift=reduce?1:envelope(age,0,170,410,660)
    localKit.cigarette.visible=localKit.lighter.visible=false
    drawSmoke(localSmoke,-1,firstMouth,-1)
    firstArms.forEach(arm=>{
      const active=arm.side===1
      arm.sleeve.visible=arm.cuff.visible=arm.fingers.palm.visible=active
      if(!active) return
      const wrist=camera.worldToLocal(point.clone()).add(lever?v(.012,-.030,.028):v(.016,-.070,.042))
      const rest=v(.36,-.45,-.33)
      moveFirst(arm,rest.lerp(wrist,lift),lever?angle(.12,-.47,.38):angle(-.55,-.24,.23),lever?.88:.26,lever)
    })
  }
  function firstPerson(gesture,overhead,interaction){
    const smoking=gesture?.name==='smoke'
    const stage=smoking?smokePuffs.filter(start=>gesture.time>=start).length:-1
    if(stage!==lastSmokeStage){lastSmokeStage=stage;onSmoke(stage)}
    first.visible=Boolean(gesture||interaction)&&!overhead
    if(!first.visible) return
    if(!gesture){pointAtControl(interaction);return}
    const {name,time,lift,bow}=gesture
    localKit.cigarette.visible=false
    localKit.lighter.visible=false
    drawSmoke(localSmoke,smoking?time:-1,firstMouth,-1)
    const smoke=smoking?smokePose(localKit,time,firstMouth,true):null
    for(const arm of firstArms){
      const {side,sleeve,cuff,fingers}=arm
      const visible=(name!=='wave'||side===1)&&(!smoking||side===1||time<1810)
      sleeve.visible=cuff.visible=fingers.palm.visible=visible
      if(!visible) continue
      const rest=v(side*.29,-.48,-.41)
      let point, rotation, curl=.21
      if(smoking){
        point=side===1?smoke.right:smoke.left
        rotation=side===1?angle(-.49,-.19,-.13):angle(.09,.28,.21)
        curl=side===1?.83:.79
      }else if(name==='clap'){
        const close=clapClose(time)
        point=v(side*mix(.186,.013,close),-.178,-.474)
        rotation=angle(-.13,-side*Math.PI/2,side*.07)
        curl=.05
      }else if(name==='wave'){
        const wave=reduce?0:Math.sin(time*.012)*.49
        point=v(.243+wave*.079,-.068+wave*.016,-.494)
        rotation=angle(-.17,.23,-.27+wave)
      }else if(name==='cheer'){
        point=v(side*.214,.086+Math.sin(time*.009+side)*.035,-.476)
        rotation=angle(.11,-side*.27,-side*.23)
        curl=.93
      }else{
        point=v(side*.143,-.255,-.495+bow*.037)
        rotation=angle(-1.04,-side*.18,-side*.30)
        curl=.28
      }
      moveFirst(arm,smoking?point:rest.lerp(point,lift),rotation,curl,smoking&&side===1)
    }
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
        target.lerp(v(side*mix(.205,.013,close),.282,.313),lift)
        rotation.set(.17,-side*Math.PI/2,side*.07)
        curl=.04
      }else if(name==='wave'&&index===1){
        const swing=reduce?0:Math.sin(time*.012)*.52
        target.lerp(v(-.333+swing*.091,.569,.158),lift)
        rotation.set(.14,.08,.23+swing)
      }else if(name==='cheer'){
        target.lerp(v(side*.309,.725+Math.sin(time*.009+side)*.034,.112),lift)
        rotation.set(.11,side*.20,side*.28)
        curl=.96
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
  function expression(figure,time,pitch=0,yaw=0){
    const cycle=(time+figure.blinkOffset)%4580
    const blink=reduce?0:envelope(cycle,4110,4170,4190,4310)
    for(const eye of figure.eyes) eye.scale.y=1-blink*.91
    figure.head.rotation.x=pitch
    figure.head.rotation.y=yaw
    articulateHuman(figure)
  }
  function dance(figure,time,pole,base){
    const beat=reduce?0:time
    const phase=(beat%(Math.PI*2))/(Math.PI*2)
    const glide=Math.sin(beat)
    const accent=envelope(phase,.17,.30,.48,.68)
    const returnStep=envelope(phase,.54,.67,.80,.95)
    figure.o.position.set(base.x+.088*glide,base.y,base.z+.076*accent-.031*returnStep)
    figure.o.rotation.y=-Math.PI/2+.24*glide-.16*accent
    figure.body.position.y=-.018-.049*accent-.019*returnStep
    figure.torso.rotation.set(.035+accent*.16,-.05+glide*.22,-.045-accent*.15)
    figure.body.updateWorldMatrix(true,false)

    figure.legs.forEach((limb,index)=>{
      const side=index===0?1:-1
      // One leg keeps its floor anchor while the other steps and returns.
      const moving=index===0?returnStep:accent
      const toe=v(base.x+.022+moving*(index===0?.092:-.077),
        base.y+figure.human.ankle+.063*moving,base.z+side*(.097+.056*moving))
      figure.body.worldToLocal(toe)
      solveJoint(limb.leg,limb.shin,limb.upperLength,limb.lowerLength,toe,v(side*.10,.015,1))
      limb.plant??=new T.Quaternion()
      limb.plant.setFromEuler(angle(-moving*.26,-figure.o.rotation.y-Math.PI/2+side*.13,0))
    })

    figure.torso.updateWorldMatrix(true,false)
    const handHeight=base.y+1.24+.126*Math.sin(beat+.35)+.14*accent
    const radial=v(figure.o.position.x-pole.x,0,figure.o.position.z-pole.z).normalize()
    const contact=v(pole.x,handHeight,pole.z).addScaledVector(radial,.044)
    figure.torso.worldToLocal(contact)
    reach(figure.joints[0],contact,angle(.16,1.35,-.24+.12*glide),v(1,-.60,.53))
    grip(figure.joints[0].fingers,.69)

    const flourish=envelope(phase,.10,.27,.39,.61)
    const free=v(-.25-.125*flourish,.15+.39*flourish,.16+.13*returnStep)
    reach(figure.joints[1],free,angle(1.47-1.10*flourish,-.27,.45+flourish*.31),v(-1,-.55,.44))
    grip(figure.joints[1].fingers,.34-.20*flourish)
    expression(figure,time*1000,.05-.12*accent,-.075+Math.sin(beat+.9)*.26)
  }
  return {avatar,firstPerson,pose,expression,dance}
}

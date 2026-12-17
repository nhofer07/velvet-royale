import * as T from '/three.module.min.js'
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
const upper=.249, lower=.228

export function gestureAt(gesture,now){
  if(!gesture) return null
  const time=now-gesture.started
  const duration=gestureDuration(gesture.name)
  if(time<0||time>=duration) return null
  const {name}=gesture
  return {name,time,lift:envelope(time,0,290,duration-380,duration),
    bow:name==='bow'?envelope(time,45,710,1480,2460):0}
}

export function createActorRig(Tools,scene,camera,reduce,onSmoke){
  const {group,mesh,cyl,box,sphere,shade,tor,mat,glow,canvasTexture,pale,brass,mint,amber,white,black}=Tools
  const unitSphere=new T.SphereGeometry(1,13,9)
  const oval=(parent,x,y,z,w,h,d,m)=>{
    const part=mesh(parent,unitSphere,m,x,y,z)
    part.scale.set(w,h,d)
    return part
  }
  const leather=mat(0x251c28,.08,.56)
  const trousers=mat(0x312936,.04,.81)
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
  function shirt(parent,staff,cloth){
    const trim=cloth.clone()
    trim.color.multiplyScalar(.57)
    oval(parent,0,.235,-.008,.209,.242,.112,cloth)
    oval(parent,0,.088,-.010,.149,.106,.096,cloth)
    oval(parent,0,.279,.099,.063,.151,.018,staff?white:trim)
    for(const side of [-1,1]){
      const lapel=box(parent,.033,.157,.015,side*.060,.324,.105,trim)
      lapel.rotation.z=side*.31
      oval(parent,side*.166,.352,-.011,.086,.073,.068,cloth)
    }
    for(const y of [.137,.205,.273]) oval(parent,0,y,.131,.009,.009,.005,staff?brass:trim)
    if(staff){
      for(const side of [-1,1]){
        const tie=box(parent,.047,.03,.021,side*.025,.429,.113,black)
        tie.rotation.z=side*.16
      }
      box(parent,.02,.024,.024,0,.427,.126,black)
      box(parent,.056,.021,.01,.111,.276,.127,pale).rotation.z=.055
    }
  }
  function face(parent,index){
    const [skinHex,hairHex]=style[index]
    const skin=mat(skinHex,.01,.67)
    const hair=mat(hairHex,.04,.72)
    const lips=mat(new T.Color(skinHex).multiplyScalar(.67).lerp(new T.Color(0x752f46),.28),.02,.65)
    const eyeWhite=mat(0xe4d6c6,.01,.55)
    cyl(parent,.046,.054,.096,0,.435,0,skin,12)
    const head=group(parent,0,.574,0)
    oval(head,0,.022,-.007,.106,.131,.094,skin)
    oval(head,0,-.045,.027,.085,.076,.073,skin)
    for(const side of [-1,1]){
      oval(head,side*.098,.003,-.002,.023,.040,.024,skin)
      oval(head,side*.108,.004,.013,.009,.023,.006,lips)
      const eyeX=side*.042
      oval(head,eyeX,.024,.079,.021,.008,.008,eyeWhite)
      oval(head,eyeX,.024,.086,.007,.008,.004,hair)
      const brow=oval(head,eyeX,.047,.080,.027,.006,.007,hair)
      brow.rotation.z=side*.13
      oval(head,side*.085,.056,-.014,.016,.047,.046,hair)
    }
    oval(head,0,-.003,.092,.016,.029,.021,skin)
    oval(head,0,-.020,.104,.022,.012,.014,skin)
    oval(head,0,-.050,.092,.032,.006,.007,lips)
    oval(head,0,.107,-.023,.107,.063,.091,hair)
    oval(head,0,.053,-.064,.093,.083,.05,hair)
    const part=oval(head,index%2===0?-.033:.031,.119,.037,.071,.047,.064,hair)
    part.rotation.z=index%2===0?.37:-.35
    return {skin,mouth:v(0,.524,.103)}
  }
  function avatar(x,z,color,other=false,staff=false){
    const o=group(scene,x,0,z)
    const footShadow=shade(o,0,.06,1.12,.82)
    const circle=tor(o,.34,.012,0,.032,0,other?mint:amber)
    const body=group(o,0,0,0), torso=group(body,0,.84,0)
    const cloth=mat(color,.045,.71)
    const index=Math.abs(Math.floor(color))%style.length
    shirt(torso,staff,cloth)
    const {skin,mouth}=face(torso,index)
    const legs=[], arms=[], joints=[]
    for(const side of [1,-1]){
      const leg=group(body,side*.086,.825,0)
      cyl(leg,.084,.061,.419,0,-.2,0,trousers,13)
      const shin=group(leg,0,-.409,0)
      cyl(shin,.061,.043,.346,0,-.167,0,trousers,12)
      oval(shin,0,-.352,.04,.057,.054,.113,leather)
      oval(shin,0,-.385,.041,.059,.022,.114,black)
      legs.push({leg,shin})
      const arm=group(torso,side*.199,.347,0)
      cyl(arm,.061,.048,upper,0,-upper/2,0,cloth,12)
      const elbow=group(arm,0,-upper,0)
      oval(elbow,0,0,0,.048,.048,.048,cloth)
      cyl(elbow,.048,.033,lower,0,-lower/2,0,cloth,12)
      cyl(elbow,.035,.034,.045,0,-lower+.009,0,staff?white:cloth,12)
      const fingers=hand(elbow,skin,-side)
      fingers.palm.position.y=-lower
      fingers.palm.rotation.x=Math.PI
      grip(fingers,.35)
      arm.rotation.z=side*.105
      arms.push(arm)
      joints.push({arm,elbow,fingers,side})
    }
    return {o,body,torso,circle,legs,arms,joints,footShadow,mouth,skin,cloth}
  }

  const along=v(), bend=v(), elbowPoint=v(), forearm=v(), inverse=new T.Quaternion(), wrist=new T.Quaternion()
  function reach({arm,elbow,fingers},target,rotation,pole){
    along.subVectors(target,arm.position)
    const length=clamp(along.length(),.055,upper+lower-.002)
    along.normalize()
    bend.copy(pole).addScaledVector(along,-pole.dot(along)).normalize()
    const offset=(length*length+upper*upper-lower*lower)/(2*length)
    elbowPoint.copy(along).multiplyScalar(offset).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-offset*offset)))
    arm.quaternion.setFromUnitVectors(down,forearm.copy(elbowPoint).normalize())
    inverse.copy(arm.quaternion).invert()
    forearm.copy(along).multiplyScalar(length).sub(elbowPoint).normalize().applyQuaternion(inverse)
    elbow.quaternion.setFromUnitVectors(down,forearm)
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
  const localCloth=mat(0xa34f74,.07,.63)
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
  function firstPerson(gesture,overhead){
    const smoking=gesture?.name==='smoke'
    const stage=smoking?smokePuffs.filter(start=>gesture.time>=start).length:-1
    if(stage!==lastSmokeStage){lastSmokeStage=stage;onSmoke(stage)}
    first.visible=Boolean(gesture)&&!overhead
    if(!first.visible) return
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
        arm.rotation.set(moving?-step*.54:0,0,side*.105)
        elbow.rotation.set(-.12-Math.max(0,-step)*.43,0,0)
        fingers.palm.rotation.set(Math.PI,0,0)
      }
      grip(fingers,curl,smoking&&index===1)
    })
    return gesture?emotes[name].icon:''
  }
  return {avatar,firstPerson,pose}
}

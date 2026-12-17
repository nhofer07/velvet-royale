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
  // Rings describe the silhouette at the jaw, cheekbones, brow and crown.
  const headRings=[
    [-.113,.021,.052,.026],[-.102,.050,.073,.020],[-.083,.073,.084,.013],
    [-.050,.091,.087,.003],[-.015,.096,.091,-.003],[.016,.098,.090,-.004],
    [.043,.095,.089,-.007],[.079,.089,.085,-.010],[.105,.075,.069,-.010],
    [.124,.053,.050,-.009],[.136,.002,.003,-.008]
  ]
  function contour(parent,rings,material,shape){
    const steps=48
    const points=[],indices=[]
    rings.forEach((section,row)=>{
      for(let j=0;j<steps;j++){
        const point=shape(section,j/steps*Math.PI*2)
        points.push(...point)
        if(row===0) continue
        const a=(row-1)*steps+j, b=(row-1)*steps+(j+1)%steps
        indices.push(a,b,a+steps,b,b+steps,a+steps)
      }
    })
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geometry.setIndex(indices);geometry.computeVertexNormals()
    return mesh(parent,geometry,material,0,0,0)
  }
  function seam(parent,points,radius,material){
    const curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>v(x,y,z)))
    return mesh(parent,new T.TubeGeometry(curve,12,radius,5,false),material,0,0,0)
  }
  function clothPanel(parent,points,material){
    const shape=new T.Shape()
    points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y))
    const part=mesh(parent,new T.ShapeGeometry(shape),material,0,0,.117)
    return part
  }
  function shirt(parent,staff,cloth){
    const trim=cloth.clone()
    trim.color.multiplyScalar(.62)
    const threading=cloth.clone()
    threading.color.multiplyScalar(1.3)
    const sections=[
      [.006,.147,.079],[.035,.162,.093],[.112,.156,.101],[.189,.150,.109],
      [.270,.172,.12],[.343,.195,.109],[.378,.189,.095],[.407,.130,.083],[.432,.064,.067]
    ]
    contour(parent,sections,cloth,([y,width,depth],a)=>{
      const front=Math.cos(a)
      return [Math.sin(a)*width,y,Math.sign(front)*Math.abs(front)**.61*depth-.006]
    })
    const undershirt=staff?white:mat(0xc3b7ab,.02,.78)
    const shirtFront=clothPanel(parent,[[-.064,.418],[.064,.418],[.043,.347],[0,.219],[-.034,.336]],undershirt)
    shirtFront.rotation.x=.14
    for(const side of [-1,1]){
      const points=[[.037,.416],[.102,.385],[.083,.329],[.061,.308],[.071,.288],[.008,.215]]
      clothPanel(parent,points.map(([x,y])=>[x*side,y]),trim).rotation.x=.095
      seam(parent,[[side*.142,.341,.061],[side*.143,.223,.071],[side*.116,.065,.067]],.0022,threading)
      if(!staff) continue
      const tie=box(parent,.042,.022,.015,side*.022,.378,.090,leather)
      tie.rotation.z=side*.16
    }
    for(const y of [.075,.133,.190]) oval(parent,.004,y,.103+(y-.10)*.13,.007,.007,.0037,staff?brass:trim)
    seam(parent,[[.063,.282,.106],[.099,.279,.104],[.131,.277,.092]],.0033,staff?pale:trim)
    if(staff) box(parent,.014,.017,.017,0,.378,.100,leather)
  }
  function face(parent,index,dancer){
    const [skinHex,hairHex]=style[index]
    const skin=mat(skinHex,.01,.74)
    const hair=mat(hairHex,.015,.79)
    const shadow=mat(new T.Color(skinHex).multiplyScalar(.56),0,.8)
    const lips=mat(new T.Color(skinHex).multiplyScalar(.72).lerp(new T.Color(dancer?0xab4663:0x743c41),dancer?.60:.3),0,.61)
    const headWidth=[.96,1.04,.98,1.04,1.00][index]
    const jawWidth=[1.06,1.08,.91,.98,.89][index]
    const noseLength=[.94,1.09,.97,1.18,.87][index]
    const eyeWhite=mat(0xd0c3b4,.02,.57)
    const iris=mat([0x3e3028,0x56352a,0x456759,0x2d251e,0x5c513d][index],.02,.37)
    cyl(parent,.043,.051,.103,0,.444,-.002,skin,18)
    const head=group(parent,0,.571,0)
    contour(head,headRings,skin,([y,width,depth,center],a)=>{
      const x=Math.sin(a)*width*(y<-.048?jawWidth:headWidth)
      const front=Math.cos(a)
      const cheeks=.008*Math.exp(-((y+.022)**2/.00056))*Math.exp(-((Math.abs(x)-.049)**2/.0013))
      const chin=.005*Math.exp(-((y+.087)**2/.00022))*Math.exp(-x*x/.0014)
      const midface=.006*Math.exp(-((y+.039)**2/.0014))*Math.exp(-x*x/.0026)+cheeks+chin
      const socket=.007*Math.exp(-((y-.019)**2/.00024))*Math.exp(-((Math.abs(x)-.038)**2/.00042))
      return [x,y,center+depth*front+(midface-socket)*Math.max(front,0)]
    })
    const eyes=[]
    for(const side of [-1,1]){
      const ear=oval(head,side*.094,-.014,-.017,.014,.035,.023,skin)
      ear.rotation.z=-side*.16
      oval(head,side*.105,-.017,-.007,.004,.018,.012,shadow)
      const x=side*.040
      const eye=group(head,x,.019,.073)
      eyes.push(eye)
      oval(eye,0,0,0,.017,.0054,.008,eyeWhite).rotation.y=side*.23
      oval(eye,0,0,.007,.0058,.0056,.0023,iris)
      oval(eye,0,0,.009,.0026,.0036,.0012,leather)
      seam(eye,[[-.016,-.001,.003],[-.006,.0045,.007],[.007,.0045,.007],[.016,0,.002]],.0018,shadow)
      seam(head,[[side*.022,.039,.084],[side*.038,.042,.080],[side*.056,.040,.072],[side*.065,.036,.065]],.0028,hair)
    }
    const bridge=oval(head,0,-.000,.086,.011,.029,.016,skin)
    bridge.rotation.x=-.25
    oval(head,0,-.026,.100*noseLength,.016+.003*noseLength,.010,.015,skin)
    for(const side of [-1,1]){
      oval(head,side*.011,-.029,.095,.009,.007,.011,skin)
      oval(head,side*.008,-.034,.102,.0045,.0021,.003,shadow)
    }
    seam(head,[[-.023,-.059,.082],[-.011,-.055,.091],[0,-.057,.094],[.012,-.055,.091],[.024,-.058,.083]],.0033,lips)
    seam(head,[[-.018,-.059,.086],[0,-.062,.096],[.018,-.059,.086]],.0015,shadow)
    if(dancer){
      const liner=mat(0x2a1726,.02,.69)
      const jewelry=mat(0xf6c783,.68,.26,0x743a2a,.16)
      for(const side of [-1,1]){
        const x=side*.040
        seam(head,[[x-side*.012,.023,.078],[x,.0255,.081],[x+side*.015,.022,.077],[x+side*.023,.026,.067]],.00155,liner)
        oval(head,side*.098,-.047,.015,.0065,.012,.005,jewelry)
      }
    }
    // The asymmetric hairline wraps around the skull down to the nape.
    const crown=Array.from({length:13},(_,i)=>i/12)
    contour(head,crown,hair,(level,a)=>{
      const front=Math.cos(a)
      const side=Math.sin(a)
      const cutoff=mix(1.01,2.06,((1-front)/2)**.58)+.11*side*Math.max(front,0)
      const pitch=.004+level*cutoff
      const part=.009*Math.sin(a*(index%2?3:2)+index)*Math.sin(pitch)*Math.max(front,0)
      return [side*Math.sin(pitch)*.099,.041+Math.cos(pitch)*(.104+part),-.013+front*Math.sin(pitch)*.092]
    }).material.side=T.DoubleSide
    const hairDetail=hair.clone()
    hairDetail.color.multiplyScalar(1.20)
    const direction=index%2===0?1:-1
    for(const line of [0,1,2,3]){
      const x=direction*(-.052+line*.014)
      seam(head,[[x,.101,.063],[x+direction*.019,.119,.052],[x+direction*.040,.124,.026]],.0016,hairDetail)
    }
    if(dancer){
      const side=index%2?1:-1
      oval(head,0,.048,-.072,.095,.113,.053,hair)
      const pony=oval(head,side*.061,-.028,-.088,.041,index===0?.139:.104,.033,hair)
      pony.rotation.z=side*.27
      seam(head,[[side*.069,.115,.008],[side*.091,.058,.046],[side*.096,-.007,.034],
        [side*.075,-.090,.061]],.009,hair)
    }
    return {head,eyes,skin,mouth:v(0,.512,.096)}
  }
  function stageCostume(torso,skin,fabric){
    contour(torso,[[.004,.137,.080],[.065,.149,.094],[.150,.117,.090],[.224,.128,.096],
      [.282,.153,.104],[.350,.167,.093],[.402,.094,.069],[.430,.053,.054]],skin,
    ([y,width,depth],a)=>[Math.sin(a)*width,y,Math.cos(a)*depth])
    contour(torso,[[.184,.123,.093],[.220,.132,.102],[.264,.151,.117],[.297,.151,.112]],fabric,
      ([y,width,depth],a)=>[Math.sin(a)*width,y,Math.cos(a)*depth])
    const trim=mat(0xe4b978,.52,.33,0x7d301d,.12)
    seam(torso,[[-.128,.221,.044],[-.083,.207,.097],[0,.207,.110],[.083,.207,.097],[.128,.221,.044]],.0033,trim)
    oval(torso,0,.239,.116,.008,.009,.005,trim)
    for(const side of [-1,1]){
      seam(torso,[[side*.071,.304,.106],[side*.084,.369,.076],[side*.088,.397,.018],[side*.082,.322,-.087]],.006,fabric)
    }
    contour(torso,[[-.028,.105,.069],[.019,.138,.093],[.075,.152,.098],[.099,.137,.095]],fabric,
      ([y,width,depth],a)=>[Math.sin(a)*width,y,Math.cos(a)*depth])
  }
  function avatar(x,z,color,other=false,staff=false,dancer=false){
    const o=group(scene,x,0,z)
    const footShadow=shade(o,0,.06,1.12,.82)
    const circle=tor(o,.34,.012,0,.032,0,other?mint:amber)
    const body=group(o,0,0,0), torso=group(body,0,.84,0)
    const clothColor=new T.Color(color).lerp(new T.Color(staff?0x171b23:0x313442),dancer?.03:staff?.54:.38)
    const cloth=mat(clothColor,dancer?.16:.02,dancer?.42:.79)
    const index=Math.abs(Math.floor(color))%style.length
    const {head,eyes,skin,mouth}=face(torso,index,dancer)
    if(dancer) stageCostume(torso,skin,cloth)
    else shirt(torso,staff,cloth)
    const sleeves=dancer?skin:cloth
    const legs=[], arms=[], joints=[]
    for(const side of [1,-1]){
      const leg=group(body,side*.086,.825,0)
      cyl(leg,.084,.061,.419,0,-.2,0,dancer?skin:trousers,13)
      const shin=group(leg,0,-.409,0)
      cyl(shin,.061,.043,.346,0,-.167,0,dancer?skin:trousers,12)
      if(dancer){
        oval(shin,0,-.353,.046,.039,.036,.087,leather)
        cyl(shin,.012,.009,.052,0,-.379,-.015,brass,12)
      }else{
        oval(shin,0,-.352,.04,.057,.054,.113,leather)
        oval(shin,0,-.385,.041,.059,.022,.114,black)
      }
      legs.push({leg,shin})
      const arm=group(torso,side*(dancer?.168:.199),.347,0)
      oval(arm,0,-.009,0,.057,.063,.050,sleeves)
      cyl(arm,.056,.043,upper,0,-upper/2,0,sleeves,18)
      const elbow=group(arm,0,-upper,0)
      oval(elbow,0,0,0,.043,.045,.043,sleeves)
      cyl(elbow,.043,.031,lower,0,-lower/2,0,sleeves,16)
      cyl(elbow,.035,.034,.045,0,-lower+.009,0,staff?white:sleeves,12)
      const fingers=hand(elbow,skin,-side)
      fingers.palm.position.y=-lower
      fingers.palm.rotation.x=Math.PI
      grip(fingers,.35)
      arm.rotation.z=side*.105
      arms.push(arm)
      joints.push({arm,elbow,fingers,side})
    }
    return {o,body,torso,circle,legs,arms,joints,footShadow,mouth,head,eyes,blinkOffset:index*1351}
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
    torso.position.y=.84+(moving||reduce?0:Math.sin(performance.now()*.002+figure.blinkOffset)*.006)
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
  }
  function dance(figure,time,position){
    const beat=reduce?0:time
    const sway=Math.sin(beat)*.08
    figure.body.rotation.y=sway*2.7
    figure.body.position.x=sway
    figure.torso.rotation.set(.02+Math.sin(beat*.8)*.055,.15+Math.sin(beat)*.31,-sway*1.6)
    figure.legs.forEach(({leg,shin},index)=>{
      const step=Math.sin(beat*1.12+index*Math.PI)
      leg.rotation.set(step*.22,0,(index===0?-1:1)*(.12+step*.055))
      shin.rotation.x=Math.max(0,step*.46)
    })
    figure.torso.updateWorldMatrix(true,false)
    const pole=figure.torso.worldToLocal(v(position.x,figure.o.position.y+1.41+Math.sin(beat*1.3)*.10,position.z))
    reach(figure.joints[0],pole,angle(.04,1.48,-.42),v(1,-.65,.23))
    grip(figure.joints[0].fingers,.88)
    reach(figure.joints[1],v(-.29+Math.sin(beat)*.07,.23+Math.sin(beat*.71)*.30,.16),angle(.24,-.31,-.42),v(-1,-.74,.23))
    grip(figure.joints[1].fingers,.16)
    expression(figure,time*1000,.025,Math.sin(beat)*.14)
  }
  return {avatar,firstPerson,pose,expression,dance}
}

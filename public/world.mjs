import * as T from '/three.module.min.js'
import {createActorRig,gestureAt} from '/actors.mjs'
import {prepareHumans,loadFabrics,loadHeads,loadPortraits} from '/humans.mjs'
import {symbols,pockets,redNumbers,roulettePose,reelStep,cardRanks,cardSuits,reelMs,wheelMs,tau,clamp,mix,seats,slotLayout,barLayout,loungeLayout,buffetLayout,buffetMenu,revueDancers,tableDenominations,feltFields,cardTotal,cabinetGames,cabinetSelection,cabinetPaylines,cabinetWinPayout,cabinetStep,cabinetDisplaySymbol,cloverPrizeColors,cloverJackpotChips,defaultCabinetGame,gestureDuration,validEmote} from '/effects.mjs'

const modelResponse=await fetch('/humans.json')
if(!modelResponse.ok) throw new Error('Menschenmodelle konnten nicht geladen werden.')
const [humanData,fabrics,heads,portraits]=await Promise.all([modelResponse.json(),loadFabrics(),loadHeads(),loadPortraits()])
const makeHuman=prepareHumans(humanData,fabrics,heads,portraits)

export const stations={
  slots:{name:'Slots', x:-6.15,z:-2.3, label:2.72,color:'#f498c9'},
  roulette:{name:'Roulette',x:0,z:-3.85,label:1.9,color:'#f0bf78'},
  blackjack:{name:'Blackjack',x:6.25,z:-2.1,label:2.22,color:'#8ee4be'},
  bar:{name:'Bar',x:barLayout.x,z:barLayout.z+.13,label:2.34,color:'#e9a978'},
  buffet:{name:'Royale Buffet',...buffetLayout,label:2.26,color:'#f3d9a8'},
  lounge:{name:'Velvet Loge',...loungeLayout,label:2.34,color:'#e7b5cf'}
}
export function createWorld(mount,overlay,{onNear,onOpen,onSeatKey,onDancer,onTableAction,onLook,onView,onSmoke,onPosition}) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
  const maxPixelRatio=Math.min(window.devicePixelRatio||1,1.45)
  const minPixelRatio=Math.min(maxPixelRatio,.85)
  let pixelRatio=maxPixelRatio, frameAverage=16.7, nextQualityCheck=0
  renderer.setPixelRatio(pixelRatio)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.13
  renderer.outputColorSpace=T.SRGBColorSpace
  mount.append(renderer.domElement)
  // Opt-in QA telemetry. No gameplay or account changes.
  const qaPanel=new URLSearchParams(location.search).get('qa')==='1'?document.createElement('output'):null
  let frameTimes=[],qaStarted=performance.now(),qaPrevious=qaStarted
  if(qaPanel){
    qaPanel.setAttribute('aria-label','Performance-Messung')
    qaPanel.style.cssText='position:absolute;right:12px;top:12px;z-index:5;font:12px monospace;color:#fff;background:#141018d9;padding:8px;pointer-events:none;white-space:pre'
    qaPanel.textContent='Performance wird gemessen …'
    mount.append(qaPanel)
  }

  const scene=new T.Scene()
  scene.fog=new T.FogExp2(0x191129,.012)
  const camera=new T.PerspectiveCamera(73,1,.035,72)
  const overhead=new T.OrthographicCamera(-3,3,2,-2,.035,32)
  overhead.up.set(0,0,-1)
  let tableTop=false, avatarPreview=false
  const target=new T.Vector3()
  const mouse=new T.Vector2(), ray=new T.Raycaster()
  const keys=new Set(), peers=new Map(), tags=[], clock=new T.Clock()
  const clickable=[], tableActions=[]
  let ownPlayerId=null
  let destination=null, route=[], revueLook=null, near=null, prevNear=null, seated=null, seatBlend=0, guideSeat=null, guideExact=false
  let escort=null, loungeReserved=false
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
  const reducedTouch=age=>reduce?0:Math.min(clamp((age-pressContact)/200),clamp((750-age)/195))
  const signal=new T.Vector3()
  let wheelSpin=null
  let viewYaw=Math.PI, viewPitch=-.045, buzz=null
  let jumpStarted=null
  const jumpMs=650
  const jumpHeight=.78
  let pointerStart=null, dragged=false, lastHover=null
  const touch=matchMedia('(pointer: coarse)')
  const wagerMeshes=new Map(), trays=new Map()
  let chipSelection=25
  const clickMat=new T.MeshBasicMaterial({visible:false})
  const slotSpins=new Map(), classicWins=new Map(), slotStops=slotLayout.map(()=>[2,1,0])
  let blackjackStake=null, controlTouch=null
  const pressContact=235, touchEnd=940
  function clearSlotTouch(){
    if(controlTouch?.lever) controlTouch.lever.rotation.x=0
    for(const [piece,z] of controlTouch?.buttonPieces??[]) piece.position.z=z
    controlTouch=null
  }
  const cabinetPrints=new Map()
  const slotCabinets=new Map()
  let cabinetCredit=1000
  const floor=new T.Group()
  scene.add(floor)
  const mat=(color,metalness=.1,roughness=.65,emissive=0x000000,intensity=0)=>new T.MeshStandardMaterial({color,metalness,roughness,emissive,emissiveIntensity:intensity})
  const glow=(color)=>new T.MeshBasicMaterial({color})
  const gold=mat(0xd0995b,.72,.3,0x854020,.22)
  const pale=mat(0xf7cb84,.55,.31,0xb96525,.45)
  const brass=mat(0x815438,.55,.34,0x68351a,.14)
  const black=mat(0x241d2c,.35,.37)
  const base=mat(0x31233f,.22,.52)
  const aubergine=mat(0x49243e,.14,.53)
  const purple=mat(0x503253,.26,.45)
  const felt=mat(0x16483d,.015,.96)
  const teal=mat(0x299a7e,.28,.5,0x197e59,.32)
  const magenta=glow(0xfe759f), amber=glow(0xffcb82), mint=glow(0x8becc3)
  const white=mat(0xf5dfca,.04,.65,0xa07e60,.11)
  const rouletteRed=mat(0xa73566,.33,.41,0x851930,.2)
  const sameBox=new T.BoxGeometry(1,1,1)
  const mesh=(parent,geometry,material,x,y,z)=>{const o=new T.Mesh(geometry,material);o.position.set(x,y,z);parent.add(o);return o}
  const box=(parent,w,h,d,x,y,z,m)=>{const o=mesh(parent,sameBox,m,x,y,z);o.scale.set(w,h,d);return o}
  const cyl=(parent,r1,r2,h,x,y,z,m,sides=40)=>mesh(parent,new T.CylinderGeometry(r1,r2,h,sides),m,x,y,z)
  const sphere=(parent,r,x,y,z,m)=>mesh(parent,new T.SphereGeometry(r,14,9),m,x,y,z)
  const tor=(parent,r,t,x,y,z,m)=>{const o=mesh(parent,new T.TorusGeometry(r,t,8,56),m,x,y,z);o.rotation.x=-Math.PI/2;return o}
  const group=(parent,x,y,z)=>{const o=new T.Group();o.position.set(x,y,z);parent.add(o);return o}
  const ring=(parent,rx,rz,y,m)=>{const o=mesh(parent,new T.RingGeometry(.985,1,96),m,0,y,0);o.rotation.x=-Math.PI/2;o.scale.set(rx,rz,1);return o}
  const canvasTexture=(w,h,draw)=>{
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
    draw(canvas.getContext('2d'),w,h)
    const tx=new T.CanvasTexture(canvas);tx.colorSpace=T.SRGBColorSpace;tx.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return tx
  }
  let grainSeed=1907
  const grainRandom=()=>{
    grainSeed=(Math.imul(grainSeed,1664525)+1013904223)>>>0
    return grainSeed/4294967296
  }
  const baize=canvasTexture(256,256,(c,w,h)=>{
    const image=c.createImageData(w,h)
    for(let i=0;i<image.data.length;i+=4){
      const weave=(i/4%w+Math.floor(i/4/w))%2
      const shade=171+grainRandom()*65+weave*15
      image.data.set([shade,shade,shade,255],i)
    }
    c.putImageData(image,0,0)
  })
  baize.colorSpace=T.NoColorSpace
  baize.wrapS=baize.wrapT=T.RepeatWrapping
  baize.repeat.set(6,5)
  felt.bumpMap=baize;felt.bumpScale=.009
  const veneer=canvasTexture(512,128,(c,w,h)=>{
    const tone=c.createLinearGradient(0,0,0,h)
    tone.addColorStop(0,'#30201f');tone.addColorStop(.24,'#79503b')
    tone.addColorStop(.60,'#4e3026');tone.addColorStop(1,'#29191b')
    c.fillStyle=tone;c.fillRect(0,0,w,h)
    for(let i=0;i<220;i++){
      const y=grainRandom()*h, a=grainRandom()*7
      c.strokeStyle=i%2?'#9b694534':'#190d0c77'
      c.lineWidth=.15+grainRandom()*1.1
      c.beginPath();c.moveTo(-2,y)
      c.bezierCurveTo(w*.24,y+a,w*.67,y-a,w+2,y)
      c.stroke()
    }
  })
  const walnut=new T.MeshStandardMaterial({map:veneer,roughness:.43,metalness:.08})
  const rail=mat(0x221b23,.03,.77)
  const polished=mat(0xc49360,.69,.27,0x442108,.16)
  const rug=canvasTexture(768,768,(c,w,h)=>{
    c.fillStyle='#422744';c.fillRect(0,0,w,h)
    c.translate(w/2,h/2)
    for(let i=0;i<48;i++){
      c.rotate(Math.PI/24);c.strokeStyle=i%2?'#663a58':'#8c5068';c.lineWidth=2
      c.beginPath();c.moveTo(0,0);c.bezierCurveTo(45,180,-45,265,0,490);c.stroke()
    }
    for(let r=40;r<630;r+=35){c.beginPath();c.strokeStyle=r%2?'#744563':'#56364f';c.arc(0,0,r,0,Math.PI*2);c.stroke()}
    for(let i=0;i<16;i++){
      c.rotate(Math.PI/8);c.fillStyle='#98616c';c.font='27px Georgia';c.fillText('♦',-8,342);c.fillText('•',-5,315)
    }
  })
  const carpet=new T.MeshStandardMaterial({map:rug,roughness:.92,color:0xdfa9ca})
  const rugRadius=3.65
  const shadow=canvasTexture(96,96,(c,w,h)=>{
    const g=c.createRadialGradient(w/2,h/2,4,w/2,h/2,w/2)
    g.addColorStop(0,'rgba(8,4,12,.92)');g.addColorStop(.52,'rgba(8,4,12,.57)');g.addColorStop(1,'rgba(8,4,12,0)')
    c.fillStyle=g;c.fillRect(0,0,w,h)
  })
  const shadowMat=new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1})
  const shade=(parent,x,z,w,d,y=.015)=>{const o=mesh(parent,new T.PlaneGeometry(w,d),shadowMat,x,y,z);o.rotation.x=-Math.PI/2;return o}
  const textTexture=(title,sub,ink)=>{
    return canvasTexture(512,160,(c,w,h)=>{
      c.clearRect(0,0,w,h)
      c.textAlign='center';c.textBaseline='middle'
      c.shadowColor=ink;c.shadowBlur=17;c.fillStyle=ink
      c.font='bold 59px Georgia';c.fillText(title,w/2,63)
      c.shadowBlur=3;c.font='bold 19px sans-serif';c.fillText(sub,w/2,120)
    })
  }
  const sign=(parent,title,subtitle,ink,x,y,z,w,h)=>{
    return mesh(parent,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:textTexture(title,subtitle,ink),transparent:true,depthWrite:false}),x,y,z)
  }
  const hemi=new T.HemisphereLight(0xffeddb,0x3c4259,1.66)
  const key=new T.DirectionalLight(0xffdfca,2.42);key.position.set(-4,12,9)
  const edge=new T.DirectionalLight(0xabb7ff,1.25);edge.position.set(7,6,-6)
  scene.add(hemi,key,edge)
  const lamp=(parent,x,y,z,color,intensity,reach)=>{const o=new T.PointLight(color,intensity,reach,2);o.position.set(x,y,z);parent.add(o)}
  const wood=[0x3c2c45,0x443049,0x392740,0x35283d,0x412d49].map(c=>mat(c,.2,.61))
  box(floor,22.7,.45,16,0,-.26,.15,base)
  box(floor,22.86,.075,16.12,0,-.315,.15,gold)
  box(floor,22.6,.12,15.95,0,-.51,.15,black)
  for(let ix=0;ix<19;ix++) for(let iz=0;iz<13;iz++){
    box(floor,1.173,.028,1.202,(ix-9)*1.185,-.016,(iz-6)*1.215+.15,wood[(ix*11+iz*7+ix*iz)%wood.length])
  }
  for(const z of [-7.58,7.88]) {box(floor,22.2,.027,.035,0,.013,z,pale);box(floor,22.0,.019,.018,0,.012,z*.974,brass)}
  for(const x of [-10.99,10.99]) {box(floor,.039,.025,15.48,x,.014,.15,pale);box(floor,.025,.02,15.42,x*.981,.014,.15,brass)}
  const rugCenter=group(floor,0,.019,3.54)
  const rugMesh=mesh(rugCenter,new T.CircleGeometry(rugRadius,96),carpet,0,0,0)
  rugMesh.rotation.x=-Math.PI/2;rugMesh.scale.y=.74
  ring(rugCenter,rugRadius,rugRadius*.74,.004,pale)
  ring(rugCenter,3.48,2.57,.004,brass)
  const monogram=sign(rugCenter,'VR','', '#f4ad8e',0,.007,0,2.2,.68)
  monogram.rotation.x=-Math.PI/2
  for(const x of [-7.2,7.2]){
    const aisle=group(floor,x,.024,3.72)
    ring(aisle,1.5,1.12,0,brass);ring(aisle,1.38,1.02,0,brass)
    const suit=sign(aisle,x<0?'♣':'♦','','#c38283',0,.004,0,.98,.44);suit.rotation.x=-Math.PI/2
  }
  // Velvet wall panels and the backlit club sign.
  const wall=group(scene,0,0,-7.42)
  box(wall,22.45,3.9,.26,0,1.94,0,black)
  box(wall,22.5,.12,.38,0,3.94,.035,gold)
  box(wall,22.5,.055,.4,0,.25,.07,pale)
  for(let i=-5;i<=5;i++){
    const x=i*2.02
    box(wall,1.81,3.12,.08,x,1.98,.16,i%2?purple:aubergine)
    box(wall,1.59,2.85,.06,x,1.98,.215,base)
    for(const dx of [-.88,.88]) box(wall,.031,3.15,.1,x+dx,1.98,.225,brass)
    box(wall,1.81,.034,.1,x,3.56,.225,brass)
  }
  for(const x of [-10.85,-7.05,-4.05,4.05,7.05,10.85]){
    const p=group(wall,x,0,.31)
    box(p,.33,3.9,.28,0,1.96,0,base);box(p,.42,.13,.36,0,3.8,0,pale);box(p,.43,.14,.37,0,.38,0,brass)
    cyl(p,.12,.17,.28,0,2.45,.25,pale,14)
    sphere(p,.12,0,2.64,.27,amber)
  }
  box(wall,6.65,2.24,.2,0,2.28,.27,brass)
  box(wall,6.52,2.12,.22,0,2.28,.32,black)
  box(wall,6.17,1.86,.1,0,2.28,.46,aubergine)
  sign(wall,'VELVET ROYALE','CASINO CLUB','#ffd18c',0,2.27,.53,5.98,1.83)
  for(const side of [-1,1]){
    const x=side*11.25
    box(scene,.25,3.8,15.2,x,1.9,.15,black)
    box(scene,.27,.12,15.28,x,3.76,.15,brass)
    box(scene,.30,.055,15.25,x,.29,.15,gold)
    for(let i=0;i<7;i++){
      const z=-6.55+i*2.15
      box(scene,.047,3.12,1.96,x-side*.139,1.97,z,i%2?purple:aubergine)
      box(scene,.055,2.79,1.68,x-side*.183,1.97,z,base)
      if(i%2===0){
        cyl(scene,.086,.11,.21,x-side*.23,2.37,z,brass,12)
        sphere(scene,.083,x-side*.26,2.52,z,amber)
      }
    }
  }
  box(scene,22.46,3.75,.25,0,1.875,7.83,black)
  box(scene,22.4,.09,.28,0,3.7,7.78,gold)
  box(scene,4.6,3.3,.15,0,1.65,7.65,aubergine)
  box(scene,4.34,3.05,.17,0,1.515,7.54,purple)
  box(scene,.048,3.06,.04,0,1.52,7.44,pale)
  const entrance=sign(scene,'VELVET ROYALE','CASINO CLUB','#ffd18c',0,2.67,7.42,3.3,.95)
  entrance.rotation.y=Math.PI
  const chandeliers=[]
  for(const x of [-6.4,0,6.4]){
    const fixture=group(scene,x,3.28,-.85)
    chandeliers.push(fixture)
    tor(fixture,.68,.018,0,0,0,gold)
    cyl(fixture,.035,.035,.65,0,.53,0,brass,14)
    for(let i=0;i<8;i++){
      const angle=i*tau/8
      const xx=Math.sin(angle)*.64, zz=Math.cos(angle)*.64
      cyl(fixture,.033,.052,.19,xx,.09,zz,gold,10)
      sphere(fixture,.063,xx,.206,zz,amber)
    }
  }
  const actionBox=(parent,game,action,x,y,z,w,h,d)=>{
    const hit=mesh(parent,new T.BoxGeometry(w,h,d),clickMat,x,y,z)
    hit.userData={game,action}
    tableActions.push(hit)
    return hit
  }
  for(const x of [-7.8,7.8]){
    const s=group(floor,x,0,-6.46)
    for(let i=0;i<3;i++){
      const xx=(i-1)*.84
      box(s,.78,.26,.67,xx,.18,0,black)
      box(s,.78,.23,.7,xx,.37,0,aubergine)
      box(s,.78,.62,.17,xx,.68,-.31,purple)
      box(s,.77,.055,.18,xx,1.01,-.33,brass)
    }
  }
  const platform=(x,z,rx,rz,m)=>{
    const p=group(floor,x,0,z)
    shade(p,0,.15,rx*2.7,rz*2.7)
    const bottom=cyl(p,rx,rx+.06,.13,0,.065,0,black);bottom.scale.z=rz/rx
    const trim=cyl(p,rx-.015,rx-.015,.035,0,.137,0,gold);trim.scale.z=rz/rx
    const top=cyl(p,rx-.1,rx-.1,.04,0,.162,0,m);top.scale.z=rz/rx
    ring(p,rx-.21,rz-.18,.185,brass)
    return p
  }
  const slotStage=group(floor,-6.15,0,-3.38)
  shade(slotStage,0,.1,8.4,5.7)
  box(slotStage,7.86,.13,4.7,0,.065,0,black)
  box(slotStage,7.82,.035,4.66,0,.137,0,gold)
  box(slotStage,7.75,.04,4.59,0,.162,0,aubergine)
  const chips=(p,x,y,z,m,n=3)=>{
    for(let i=0;i<n;i++) cyl(p,.085,.085,.033,x+(i%2)*.011,y+i*.031,z,m,14)
  }
  const seat=(p,x,z,m)=>{
    shade(p,x,z,.98,.84,.194)
    cyl(p,.31,.33,.055,x,.22,z,brass,24)
    cyl(p,.058,.068,.37,x,.426,z,pale,14)
    cyl(p,.34,.29,.12,x,.65,z,m,28)
    tor(p,.313,.018,x,.607,z,gold)
  }
  const makeCabinetScreen=()=>{
    const canvas=document.createElement('canvas')
    canvas.width=820;canvas.height=436
    const screen={ctx:canvas.getContext('2d'),texture:new T.CanvasTexture(canvas)}
    screen.texture.colorSpace=T.SRGBColorSpace
    screen.texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
    return screen
  }
  const animatedReels=slotLayout.map(()=>[])
  const slotLevers=[], slotHeaders=Array(slotLayout.length), slotControls=[]
  const reelPalette=['#397daa','#a82c35','#b37825','#3b3051','#317c61','#873c69']
  const symbolArt=symbols.map((letter,index)=>new T.MeshBasicMaterial({
    map:canvasTexture(192,134,(c,w,h)=>{
      const ink=c.createLinearGradient(0,20,0,h-18)
      ink.addColorStop(0,'#fff2bb');ink.addColorStop(.25,reelPalette[index]);ink.addColorStop(.62,reelPalette[index]);ink.addColorStop(1,'#242132')
      c.textBaseline='middle';c.textAlign='center'
      c.font=`900 ${index===1?101:114}px Georgia`
      c.shadowColor='#443a3944';c.shadowBlur=6;c.shadowOffsetY=3
      c.lineWidth=4;c.strokeStyle='#332433';c.strokeText(letter,w/2,h*.54)
      c.fillStyle=ink;c.fillText(letter,w/2,h*.54)
    }),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  }))
  let cabinetMenuMap
  for(const [machineIndex,layout] of slotLayout.entries()){
    const chair='slots-'+machineIndex
    const cloverMachine=layout.kind==='clover'
    const secretMachine=layout.kind==='select'
    const reelSet=symbols,reelArt=symbolArt,reelCount=3
    const rowX=layout.x-slotStage.position.x
    const rowZ=layout.z-slotStage.position.z
    const s=group(slotStage,rowX,.18,rowZ+(layout.rear?1.03:-1.03)+layout.offset)
    if(layout.rear) s.rotation.y=Math.PI
    const cabinet={kind:layout.kind,id:cloverMachine?'clover':defaultCabinetGame,mode:'game',results:{},stops:{},free:0,creditValue:null}
    if(secretMachine||cloverMachine){
      cabinet.screen=makeCabinetScreen()
      slotCabinets.set(chair,cabinet)
    }
    box(s,1.36,.1,.76,0,.052,0,brass)
    box(s,1.19,.79,.64,0,.48,-.02,black)
    box(s,1.19,1.03,.69,0,1.38,-.045,rail)
    box(s,1.105,.62,.045,0,.51,.309,walnut)
    box(s,1.25,.4,.68,0,2.07,-.04,purple)
    box(s,1.15,.31,.052,0,2.05,.319,aubergine)
    const controls=slotControls[machineIndex]={}
    if(secretMachine){
      box(s,1.19,.385,.079,0,2.043,.328,rail)
      box(s,1.131,.325,.037,0,2.044,.367,polished)
      box(s,1.104,.299,.033,0,2.044,.386,rail)
      cabinet.header=cabinetPanel(s,1.084,.228,0,2.072,.405,['VELVET SELECT'],'#f1deb3')
      box(s,1.072,.009,.009,0,1.898,.405,mint)
      cabinet.credit=cabinetPanel(s,.95,.080,0,1.933,.425,['GUTHABEN  1 000'],'#fae2ac')
      for(const side of [-.566,.566]){
        box(s,.031,1.401,.06,side,1.50,.393,rail)
        box(s,.009,1.378,.014,side,1.50,.431,mint)
      }
    }else if(cloverMachine){
      slotHeaders[machineIndex]=sign(s,'KLEEBLATT','LABOR','#a5edb5',0,2.056,.351,1.08,.334)
      cabinet.cloverStatus=cabinetPanel(s,1.02,.083,0,1.866,.457,['LOCK & WIN'],'#a5edb5')
    }else slotHeaders[machineIndex]=sign(s,'ROYALE','SLOTS','#ffb4db',0,2.056,.351,1.08,.334)
    box(s,1.11,.63,.094,0,1.51,.338,polished)
    box(s,1.01,.55,.10,0,1.51,.388,rail)
    if(cloverMachine){
      cabinet.cloverFrame=box(s,1.09,.633,.041,0,1.51,.407,teal.clone())
      cabinet.cloverDisplay=group(s,0,0,0)
      mesh(cabinet.cloverDisplay,new T.PlaneGeometry(1.025,.545),new T.MeshBasicMaterial({map:cabinet.screen.texture}),0,1.51,.464)
    }

    for(const side of [-.57,.57]){
      box(s,.021,1.36,.028,side,1.57,.324,polished)
      box(s,.009,1.27,.028,side,1.57,.340,secretMachine||cloverMachine?mint:amber)
      box(s,.05,.62,.05,side,.51,.31,brass)
    }
    box(s,1.04,.11,.43,0,.98,.31,walnut)
    box(s,.92,.035,.23,0,1.05,.36,brass)
    if(secretMachine){
      cabinet.frame=box(s,1.09,.633,.041,0,1.51,.407,teal.clone())
      cabinet.game=group(s,0,0,0)
      cabinet.menu=group(s,0,0,0)
      cabinet.info=group(s,0,0,0)
      const display=new T.MeshBasicMaterial({map:cabinet.screen.texture})
      mesh(cabinet.game,new T.PlaneGeometry(1.025,.545),display,0,1.51,.464)
      const cabinetEntries=cabinetSelection
      const menuRows=Math.ceil(cabinetEntries.length/3)
      const menuCanvas=cabinetMenuMap??=canvasTexture(900,480,(c,w,h)=>{
        c.fillStyle='#0c1520';c.fillRect(0,0,w,h)
        cabinetEntries.forEach((id,index)=>{
          const spec=cabinetGames[id]
          const cellW=w/3,cellH=h/menuRows,x=(index%3)*cellW,y=Math.floor(index/3)*cellH
          const shine=c.createRadialGradient(x+cellW*.5,y+cellH*.25,1,x+cellW*.5,y+cellH*.42,cellW*.56)
          shine.addColorStop(0,spec.backdrop);shine.addColorStop(1,'#0e111c')
          c.fillStyle=shine;c.strokeStyle=spec.tone+'99';c.lineWidth=2
          c.beginPath();c.roundRect(x+6,y+5,cellW-12,cellH-10,13);c.fill();c.stroke()
          c.fillStyle=spec.tone;c.textAlign='center';c.textBaseline='middle'
          c.font='700 54px Georgia';c.fillText(spec.mark,x+cellW/2,y+cellH*.34)
          c.fillStyle='#f8eee0';c.font='700 27px system-ui, sans-serif'
          c.fillText(spec.title,x+cellW/2,y+cellH*.71,cellW*.90)
        })
      })
      mesh(cabinet.menu,new T.PlaneGeometry(1.025,.545),new T.MeshBasicMaterial({map:menuCanvas}),0,1.51,.465)
      cabinetEntries.forEach((id,index)=>{
        const cellHeight=.545/menuRows
        const x=(index%3-1)*.342, y=1.51+.545/2-(Math.floor(index/3)+.5)*cellHeight
        Object.assign(actionBox(s,'slots','variant:'+id,x,y,.47,.334,cellHeight-.006,.04).userData,{chair,mode:'menu'})
      })
      box(cabinet.info,1.04,.555,.057,0,1.51,.455,base)
      cabinet.rulePanel=cabinetPanel(cabinet.info,1.02,.535,0,1.51,.49,['GEWINNTABELLE'],'#ffd78e')
      for(const [index,[action,label]] of Object.entries([['games','SPIELE'],['help','INFO'],['bet-next','25 CHIPS'],['spin','START']])){
        const x=(+index-1.5)*.251
        const cap=box(s,.231,.094,.048,x,1.132,.456,action==='spin'?teal:purple)
        const button=cabinetPanel(s,.225,.083,x,1.134,.484,[label],action==='spin'?'#d4ffcf':'#f5dba7')
        if(action==='bet-next') cabinet.bet=button
        if(action==='spin') controls.start=button
        Object.assign(actionBox(s,'slots',action,x,1.132,.487,.236,.103,.071).userData,{chair,face:button,cap})
      }

    }
    for(let j=0;j<reelCount && !secretMachine&&!cloverMachine;j++){
      const offset=j-(reelCount-1)/2
      const spacing=.321
      const band=group(s,offset*spacing,1.51,.43)
      for(let k=0;k<reelSet.length;k++){
        const a=k*tau/reelSet.length
        const tile=group(band,0,-Math.sin(a)*.172,Math.cos(a)*.172)
        tile.rotation.x=a
        const tileWidth=.28
        box(tile,tileWidth,.165,.018,0,0,0,white)
        mesh(tile,new T.PlaneGeometry(tileWidth-.014,.162),reelArt[k],0,0,.01)
      }
      band.rotation.x=-slotStops[machineIndex][j]*tau/reelSet.length
      animatedReels[machineIndex].push(band)
      box(s,.09,.025,.072,offset*spacing,1.079,.407,j===1?magenta:amber)
    }
    cyl(s,.077,.077,.082,.663,.91,.24,polished,20).rotation.z=Math.PI/2
    const lever=group(s,.724,.91,.24)
    cyl(lever,.017,.024,.345,0,.163,0,polished,14).rotation.z=-.12
    const knob=sphere(lever,.056,.021,.34,0,rouletteRed)
    lever.userData.knob=knob
    slotLevers[machineIndex]=lever
    actionBox(s,'slots','lever',.746,1.15,.24,.23,.48,.26).userData.chair='slots-'+machineIndex
    if(!secretMachine){
      const buttons=cloverMachine?[['help','INFO'],['bet-next','25 CHIPS'],['spin','START']]:[['bet-next','25 CHIPS'],['spin','START']]
      buttons.forEach(([action,label],index)=>{
        const x=(index-(buttons.length-1)/2)*.325
        const cap=box(s,.305,.101,.042,x,1.138,.444,action==='spin'?teal:purple)
        const button=cabinetPanel(s,.295,.083,x,1.139,.475,[label],'#ffdeb4')
        if(action==='spin') controls.start=button
        if(action==='bet-next') controls.bet=button
        Object.assign(actionBox(s,'slots',action,x,1.139,.478,.31,.11,.08).userData,{chair:'slots-'+machineIndex,face:button,cap})
      })
    }
    seat(slotStage,rowX,rowZ,aubergine)
  }
  const labelCache=new Map()
  const engraving=(label,color='#ffeac7',ratio=2)=>{
    const key=label+'|'+color+'|'+ratio.toFixed(3)
    if(!labelCache.has(key)){
      const longest=384
      const w=Math.round(longest*Math.min(ratio,1))
      const h=Math.round(longest/Math.max(ratio,1))
      const map=canvasTexture(w,h,(ctx,width,height)=>{
        ctx.textAlign='center';ctx.textBaseline='middle'
        const family='system-ui, sans-serif'
        const target=Math.min(height*.59,width*.81)
        ctx.font=`800 ${target}px ${family}`
        const fitted=target*Math.min(1,width*.88/ctx.measureText(label).width)
        ctx.font=`800 ${fitted}px ${family}`
        ctx.fillStyle=color
        ctx.fillText(label,width/2,height*.515)
      })
      labelCache.set(key,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}))
    }
    return labelCache.get(key)
  }
  const flatLabel=(p,label,w,d,x,y,z,color)=>{
    const o=mesh(p,new T.PlaneGeometry(w,d),engraving(label,color,w/d),x,y,z)
    o.rotation.x=-Math.PI/2
    return o
  }
  const moneyMaterials=[white,rouletteRed,teal,black,mat(0xaf68a0,.25,.5),
    mat(0xe69725),mat(0x3461ac),mat(0x9c5e28),mat(0x726ac4),mat(0xcfd39a)]
  const chipFace=mat(0x21172d,.06,.65)
  function chip(p,value,x,y,z,size=.077,face=true){
    const material=moneyMaterials[tableDenominations.indexOf(value)]??pale
    cyl(p,size,size,.019,x,y,z,material,24)
    if(face){
      cyl(p,size*.81,size*.81,.003,x,y+.010,z,chipFace,26)
      tor(p,size*.84,.004,x,y+.011,z,pale)
      flatLabel(p,value>=1000?value/1000+'K':String(value),size*1.52,size*1.42,x,y+.012,z,'#fff2d6')
    }
    for(let i=0;i<6;i++){
      const a=i*tau/6
      const mark=box(p,size*.223,.018,size*.124,x+Math.sin(a)*size*.93,y,z+Math.cos(a)*size*.93,white)
      mark.rotation.y=a
    }
  }
  function cabinetInk(lines,color,ratio=2){
    const key=JSON.stringify([lines,color,ratio])
    if(!cabinetPrints.has(key)){
      const map=canvasTexture(512,Math.round(512/ratio),(ctx,w,h)=>{
        ctx.textBaseline='middle'
        ctx.textAlign='center'
        const step=h/(lines.length+1)
        lines.forEach((line,i)=>{
          const size=lines.length===1?h*.52:i===0?Math.min(step*.78,54):Math.min(step*.64,42)
          ctx.font=`700 ${size}px system-ui, sans-serif`
          ctx.fillStyle=i===0?color:'#e4e6f4'
          ctx.fillText(line,w/2,lines.length===1?h/2:step*(i+1),w*.94)
        })
      })
      cabinetPrints.set(key,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}))
    }
    return cabinetPrints.get(key)
  }
  function cabinetPanel(parent,w,h,x,y,z,lines,color){
    return mesh(parent,new T.PlaneGeometry(w,h),cabinetInk(lines,color,w/h),x,y,z)
  }
  const cabinetGlyphs=new Map()
  const chipFormat=new Intl.NumberFormat('de-AT')
  function drawCabinetPaytable(c,w,h,id){
    const spec=cabinetGames[id], lines=cabinetPaylines(id)
    c.fillStyle='#101724';c.fillRect(0,0,w,h)
    c.fillStyle=spec.tone;c.textAlign='center';c.textBaseline='middle'
    c.font='800 32px system-ui, sans-serif';c.fillText(`${spec.title} · ${lines.length?lines.length+' GEWINNLINIEN':spec.ways?'243 GEWINNWEGE':'SYMBOLGRUPPEN'}`,w/2,28)
    const x0=22,y0=74,gridW=w*.59,gridH=h*(id==='clover'?.58:.68),cellW=gridW/5,cellH=gridH/3
    c.fillStyle='#0a101a';c.fillRect(x0,y0,gridW,gridH)
    c.strokeStyle='#ffffff45';c.lineWidth=1
    for(let i=0;i<=5;i++){c.beginPath();c.moveTo(x0+i*cellW,y0);c.lineTo(x0+i*cellW,y0+gridH);c.stroke()}
    for(let i=0;i<=3;i++){c.beginPath();c.moveTo(x0,y0+i*cellH);c.lineTo(x0+gridW,y0+i*cellH);c.stroke()}
    const palette=['#ff7777','#ffcf69','#70d4ff','#dc8fff','#8cf0ad','#ff9d67','#a8a6ff','#f2a9d8','#9ce1d4','#fff0a6']
    lines.forEach((line,index)=>{
      c.beginPath()
      line.forEach((row,reel)=>{
        const x=x0+(reel+.5)*cellW,y=y0+(row+.5)*cellH
        if(reel===0)c.moveTo(x,y);else c.lineTo(x,y)
      })
      c.strokeStyle=palette[index];c.lineWidth=4;c.globalAlpha=.88;c.stroke();c.globalAlpha=1
      c.fillStyle=palette[index];c.font='700 18px system-ui, sans-serif'
      c.fillText(String(index+1),x0+11,y0+line[0]*cellH+14)
    })
    if(!lines.length){
      const samples=spec.ways?[0,5,6,11,7,8,13,9,14]:[1,2,6,7,12].slice(0,spec.cluster??4)
      c.font='700 36px system-ui, sans-serif'
      for(const index of samples){
        const x=x0+(index%5)*cellW,y=y0+Math.floor(index/5)*cellH
        c.fillStyle=spec.tone+'40';c.fillRect(x+3,y+3,cellW-6,cellH-6)
        c.fillStyle=spec.tone;c.fillText(spec.mark,x+cellW/2,y+cellH/2)
      }
    }
    const rightX=x0+gridW+22,rightW=w-rightX-14
    if(id!=='vault'&&id!=='clover'){
      c.textAlign='left';c.fillStyle=spec.tone;c.font='800 20px system-ui'
      c.fillText('AUSZAHLUNGEN',rightX,93)
      c.fillStyle='#f8eddb';c.font='600 18px system-ui'
      const payoutLines=spec.payouts?[
        '3 / 4 / 5 passende Symbole',
        `${spec.payouts.join(' / ')}× ${spec.lines===10?'Linieneinsatz':'Einsatz'}`,
        ...Object.entries(spec.symbolPayouts??{}).map(([symbol,values])=>`${symbol}: ${values.join(' / ')}× Linieneinsatz`),
        ...(spec.scatterPay?[`${spec.scatter}: ${spec.scatterPay.join(' / ')}× Einsatz`]:[])
      ]:spec.rules.slice(0,3)
      payoutLines.forEach((text,index)=>c.fillText(text,rightX,128+index*33,rightW))
      return
    }
    c.textAlign='left';c.fillStyle='#f8eddb';c.font='700 20px system-ui, sans-serif'
    c.fillText(id==='vault'?'GEWINNE & BONUSSPIEL':'GEWINNE VON LINKS',rightX,83)
    c.font='600 16px system-ui, sans-serif'
    const highSymbols=(spec.topSymbols??[]).join(' ')
    const lowSymbols=[...new Set(spec.symbols)].filter(symbol=>!spec.topSymbols?.includes(symbol)&&symbol!==spec.scatter&&symbol!==spec.wild).join(' ')
    const formatPays=values=>values.map(value=>Number((value*(spec.payoutScale??1)).toFixed(3))).join(' / ')
    c.fillStyle='#d9e2ef'
    c.fillText(`Hoch ${highSymbols}: ab 2`,rightX,112)
    c.fillText(`2 / 3 / 4 / 5: ${formatPays(spec.twoPayouts??[])}×`,rightX,136)
    c.fillText(`Niedrig ${lowSymbols}: ab 3`,rightX,170)
    c.fillText(`3 / 4 / 5: ${formatPays(spec.payouts)}×`,rightX,194)
    c.fillText('Höchster Gewinn je Linie zählt.',rightX,226)
    c.fillText('Spin-Einsatz / 10 je Linie.',rightX,248)
    if(id==='clover'){
      c.fillText(`♥: ${formatPays(spec.symbolPayouts['♥'])}× Linieneinsatz.`,rightX,268,rightW)
      c.fillText(`7: ${formatPays(spec.twoPayouts)}× Linieneinsatz.`,rightX,332,rightW)
    }
    if(spec.scatter&&spec.scatterPay){
      c.fillStyle=spec.symbolColors?.[spec.scatter]??spec.tone
      c.fillText(`Scatter ${spec.scatter}: ab 3`,rightX,286)
      c.fillStyle='#d9e2ef'
      c.fillText(`${formatPays(spec.scatterPay)}× Einsatz`,rightX,310)
    }else if(id==='clover'){
      c.fillStyle=spec.symbolColors?.[spec.scatter]??spec.tone
      c.fillText('☘: 5+ startet das Feature',rightX,286)
      c.fillStyle='#d9e2ef'
      c.fillText('Unter 5: keine Clover-Auszahlung',rightX,310)
    }
    if(id==='vault'){
      c.fillText('3+ Bücher: 10 Freispiele.',rightX,350)
      c.fillText('Bonussymbol: 2 hohe / 3 niedrige.',rightX,374,rightW)
      c.fillText(`⌬: ${formatPays(spec.symbolPayouts['⌬'])}×`,rightX,398,rightW)
      c.fillText(`✷: ${formatPays(spec.symbolPayouts['✷'])}×`,rightX,422,rightW)
    }else{
      c.fillText('5+ Kleeblätter: Lock & Win.',rightX,350)
      c.fillText('3 Respins · bei 15: Summe ×2',rightX,374)
      c.fillStyle='#d9e2ef';c.font='600 12px system-ui, sans-serif'
      c.fillText(`MINI ${chipFormat.format(cloverJackpotChips.mini)} · MINOR ${chipFormat.format(cloverJackpotChips.minor)} Chips`,rightX,398,rightW)
      c.fillText(`MAJOR ${chipFormat.format(cloverJackpotChips.major)} · GRAND ${chipFormat.format(cloverJackpotChips.grand)} Chips`,rightX,416,rightW)
      c.font='500 11px system-ui, sans-serif'
      c.fillText('Drei rote Kleeblätter lösen den Grand aus.',rightX,432)
    }
    c.textAlign='center'
  }
  const cabinetPaytables=new Map()
  function drawCabinetDetails(c,w,h,id){
    const spec=cabinetGames[id]
    c.fillStyle='#101724';c.fillRect(0,0,w,h)
    c.textAlign='center';c.textBaseline='middle'
    c.fillStyle=spec.tone;c.font='800 28px system-ui'
    c.fillText(spec.title+' · BESONDERHEITEN',w/2,h*.14,w*.92)
    c.font='700 76px Georgia';c.fillText(spec.mark,w/2,h*.35)
    c.fillStyle='#f8eddb';c.font='650 23px system-ui'
    const details=spec.references?[...spec.details,...spec.references]:spec.details
    details.forEach((line,index)=>{
      if(index===spec.details.length){c.fillStyle=spec.tone;c.font='650 19px system-ui'}
      c.fillText(line,w/2,h*.52+index*h*.093,w*.90)
    })
  }
  function cabinetPaytableMaterial(id,mode){
    const key=id+':'+mode
    const draw=mode==='details'?drawCabinetDetails:drawCabinetPaytable
    if(!cabinetPaytables.has(key)){
      const map=canvasTexture(820,436,(c,w,h)=>draw(c,w,h,id))
      cabinetPaytables.set(key,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}))
    }
    return cabinetPaytables.get(key)
  }
  function drawCabinetSymbol(symbol,ink){
    const key=symbol+'|'+ink
    if(!cabinetGlyphs.has(key)){
      const icon=document.createElement('canvas')
      icon.width=icon.height=144
      const c=icon.getContext('2d')
      const metal=c.createLinearGradient(0,20,0,124)
      metal.addColorStop(0,'#fff9e0');metal.addColorStop(.24,ink)
      metal.addColorStop(.66,ink);metal.addColorStop(1,'#655370')
      c.textBaseline='middle';c.textAlign='center';c.font='bold 105px Georgia'
      c.shadowColor=ink+'7a';c.shadowBlur=15
      c.fillStyle=metal
      if(symbol==='☘'){
        c.beginPath()
        c.moveTo(70,87)
        c.bezierCurveTo(49,106,17,92,24,64)
        c.bezierCurveTo(29,48,46,48,57,56)
        c.bezierCurveTo(43,32,55,17,71,18)
        c.bezierCurveTo(91,16,101,36,86,56)
        c.bezierCurveTo(103,46,121,53,122,71)
        c.bezierCurveTo(123,94,96,103,79,88)
        c.quadraticCurveTo(78,108,67,121)
        c.lineTo(59,116)
        c.quadraticCurveTo(69,104,70,87)
        c.closePath()
        c.fill()
        c.shadowBlur=0;c.strokeStyle='#fff7e2bb';c.lineWidth=1.5;c.stroke()
      }else{
        c.fillText(symbol,72,76)
        c.shadowBlur=0;c.lineWidth=1.5;c.strokeStyle='#fff7e2bb';c.strokeText(symbol,72,76)
      }
      cabinetGlyphs.set(key,icon)
    }
    return cabinetGlyphs.get(key)
  }
  function clearClassicWin(machine){
    const show=classicWins.get(machine)
    if(!show) return
    const header=slotHeaders[machine]
    header.material.dispose()
    header.material=show.idle
    classicWins.delete(machine)
  }
  function finishClassic(machine,spin,now){
    slotSpins.delete(machine)
    const result=spin.result
    const stake=Number.isFinite(result?.payout)?result.payout-result.net:0
    const header=slotHeaders[machine]
    if(!header||!Number.isFinite(result?.net)) return
    clearClassicWin(machine)
    const idle=cabinetInk(['ROYALE SLOTS',`AUSZAHLUNG ${chipFormat.format(result.payout)} CHIPS`],'#ffb4db',1.08/.334)
    header.material=idle
    if(result.net<Math.max(200,stake*8)) return
    header.material=cabinetInk(['GROSSER GEWINN','+'+result.net.toLocaleString('de-AT')+' CHIPS'],'#ffe29e',1.08/.334).clone()
    classicWins.set(machine,{started:now,idle})
  }
  function paintCabinetWin(time,cabinet){
    const c=cabinet.screen.ctx, {width:w,height:h}=c.canvas
    const age=time-cabinet.celebration.started
    const strength=reduce?1:Math.min(clamp(age/230),clamp((2550-age)/320))
    if(strength<=0) return
    c.save();c.globalAlpha=strength
    const halo=c.createRadialGradient(w/2,h/2,40,w/2,h/2,w*.56)
    halo.addColorStop(0,'#1f1720ef');halo.addColorStop(.60,'#2f2028cf');halo.addColorStop(1,'#0b1120e0')
    c.fillStyle=halo;c.fillRect(0,0,w,h)
    c.translate(w/2,h/2)
    if(!reduce){
      for(let index=0;index<30;index++){
        const angle=index*2.399
        const progress=(age/1250+index*.081)%1
        const distance=85+progress*440
        const size=2+(1-progress)*5
        c.fillStyle=index%2?'#ffdb7c':'#fff0c1'
        c.globalAlpha=strength*(1-progress)*.83
        const x=Math.cos(angle)*distance, y=Math.sin(angle)*distance*.58
        c.beginPath();c.arc(x,y,size,0,tau);c.fill()
      }
    }
    c.globalAlpha=strength
    c.textAlign='center';c.textBaseline='middle'
    const {awarded,net}=cabinet.celebration
    c.fillStyle='#ffdc8c';c.font='800 44px system-ui';c.fillText(awarded?'FREISPIELE':'GROSSER GEWINN',0,-57)
    c.fillStyle='#fff5d5';c.font='800 82px system-ui';c.fillText('+'+(awarded||net).toLocaleString('de-AT'),0,24)
    c.fillStyle='#f9d99d';c.font='700 31px system-ui';c.fillText(awarded?(net>0?'+'+net.toLocaleString('de-AT')+' CHIPS GEWINN':'BONUS AKTIV'):'CHIPS GEWINN',0,95)
    c.restore()
  }
  function drawBonusTotal(c,w,h,title,total,subtitle){
    c.fillStyle='#101724f2';c.fillRect(0,0,w,h)
    c.strokeStyle='#d9ad64';c.lineWidth=3
    c.beginPath();c.roundRect(w*.08,h*.12,w*.84,h*.76,22);c.stroke()
    c.textAlign='center';c.textBaseline='middle'
    c.fillStyle='#ffdc8c';c.font='800 38px system-ui';c.fillText(title,w/2,h*.30,w*.76)
    c.fillStyle='#fff5d5';c.font='800 76px system-ui';c.fillText(chipFormat.format(total)+' Chips',w/2,h*.52,w*.76)
    c.fillStyle='#fae2ac';c.font='700 25px system-ui';c.fillText(subtitle,w/2,h*.72,w*.76)
  }
  function paintCabinet(t,cabinet){
    const {id,spin}=cabinet
    const spec=cabinetGames[id],result=cabinet.results[id]
    const idle=!spin
    const baseReveal=Boolean(spin?.expansionAt&&t>=spin.reelsDuration&&t<spin.expansionAt)
    const settled=idle||Boolean(spin?.expansionAt&&t>=spin.reelsDuration)
    const displayGrid=baseReveal?result?.baseGrid:result?.grid
    const wins=settled?(result?.wins??[]).filter(win=>result?.baseGrid?baseReveal!==Boolean(win.expandedSymbol):true):[]
    const winning=new Set(wins.flatMap(w=>w.cells))
    const {ctx:c,texture}=cabinet.screen
    const w=c.canvas.width,h=c.canvas.height,pad=13,col=(w-pad*2)/5,row=(h-pad*2)/3
    c.fillStyle='#0c111b';c.fillRect(0,0,w,h)
    for(let lane=0;lane<5;lane++){
      const left=pad+lane*col, center=left+col/2
      const step=settled?(cabinet.stops[id]?.[lane]??lane):cabinetStep(t,lane,spin.from[lane],spin.to[lane],spec.symbols.length,spin.anticipation)
      const stop=Math.floor(step)
      const heldWild=!idle&&id==='fairy'&&result?.previousWilds?.includes(lane)
      const shift=heldWild?0:(step-stop)*row*(id==='reef'&&lane%2===1?-1:1)
      c.save()
      c.beginPath();c.roundRect(left+3,pad,col-6,h-pad*2,9);c.clip()
      c.fillStyle=spec.backdrop;c.fillRect(left,pad,col,h-pad*2)
      const vignette=c.createLinearGradient(left,0,left+col,0)
      vignette.addColorStop(0,'#030612ba');vignette.addColorStop(.48,'#ffffff14');vignette.addColorStop(1,'#030612ba')
      c.fillStyle=vignette;c.fillRect(left,pad,col,h-pad*2)
      for(let cell=-1;cell<4;cell++){
        const index=cell*5+lane
        const cloverValue=id==='clover'&&cell>=0&&cell<3?
          idle?result?.cloverValues?.[index]:result?.cloverLockedBefore?.[index]:undefined
        const cloverKind=id==='clover'&&cell>=0&&cell<3?
          idle?result?.cloverKinds?.[index]:result?.cloverKindsBefore?.[index]:undefined
        const prizeInk=cloverKind?cloverPrizeColors[cloverKind]:null
        const mid=pad+(cell+.5)*row+(cloverValue!=null?0:shift)
        const symbol=heldWild?spec.wild:cloverValue!=null?'☘':cabinetDisplaySymbol(id,lane,stop,cell,settled?displayGrid:null)
        const bright=(winning.has(index)||cloverValue!=null||(id==='fairy'&&(heldWild||idle&&result?.expanded?.includes(lane))))&&cell>=0&&cell<3
        c.strokeStyle=bright?spec.tone:'#f9eddf26';c.lineWidth=bright?3:1.5
        c.beginPath();c.roundRect(left+7,mid-row/2+5,col-14,row-10,13)
        if(bright){c.fillStyle=spec.tone+'40';c.fill()}
        c.stroke()
        const bonus=id==='clover'||id==='fairy'||id==='vault'
        const scatter=bonus&&symbol===spec.scatter
        if(scatter){
          c.fillStyle=prizeInk?prizeInk+'35':'#271946';c.strokeStyle=prizeInk??'#ffde88';c.lineWidth=2.5
          c.beginPath();c.roundRect(center-col*.37,mid-row*.4,col*.74,row*.79,13);c.fill();c.stroke()
        }
        const icon=drawCabinetSymbol(symbol,prizeInk??spec.symbolColors?.[symbol]??(bright?'#ffe89a':spec.tone))
        c.drawImage(icon,center-row*.414,mid-row*.414,row*.828,row*.828)
        if(scatter&&cloverValue==null){
          c.fillStyle='#ffeca9';c.textAlign='center';c.textBaseline='middle';c.font='800 15px system-ui'
          c.fillText(id==='clover'?'LOCK & WIN':'FREISPIELE',center,mid+row*.29,col*.64)
        }
        if(cloverValue!=null){
          if(prizeInk&&cloverKind!=='cash'){
            c.fillStyle=prizeInk;c.textAlign='center';c.textBaseline='middle';c.font='800 16px system-ui'
            c.fillText(cloverKind==='red'?'GRAND':cloverKind.toUpperCase(),center,mid-row*.27,col*.68)
          }
          const labelY=mid+row*.17
          c.fillStyle='#10241a';c.beginPath();c.roundRect(center-col*.38,labelY,col*.76,25,8);c.fill()
          c.fillStyle='#fff4bf';c.textAlign='center';c.textBaseline='middle'
          c.font='700 18px system-ui, sans-serif'
          c.fillText(chipFormat.format(cloverValue)+' Chips',center,labelY+12.5,col*.68)
        }
      }
      const shade=c.createLinearGradient(0,pad,0,h-pad)
      shade.addColorStop(0,'#0305109c');shade.addColorStop(.17,'#03051000')
      shade.addColorStop(.83,'#03051000');shade.addColorStop(1,'#0305109c')
      c.fillStyle=shade;c.fillRect(left,pad,col,h-pad*2)
      c.restore()
    }
    for(const win of wins){
      if(id==='reef'||spec.cluster||win.kind) continue
      c.beginPath()
      win.cells.forEach((value,i)=>{
        const x=pad+(value%5+.5)*col, y=pad+(Math.floor(value/5)+.5)*row
        if(i===0)c.moveTo(x,y)
        else c.lineTo(x,y)
      })
      c.strokeStyle=spec.tone+'a0';c.lineWidth=4;c.stroke()
    }
    if(!idle&&settled&&spin?.expansionAt){
      c.fillStyle='#101724ed';c.fillRect(w*.20,11,w*.60,44)
      c.textBaseline='middle';c.textAlign='center';c.font='800 24px system-ui';c.fillStyle='#ffdc8c'
      const shownPayout=cabinetWinPayout(id,result.bet,wins)
      c.fillText(`${baseReveal?'REGULÄRE LINIEN':'EXPANDIERTER BONUS'} · ${chipFormat.format(shownPayout)} CHIPS`,w/2,33,w*.56)
    }
    if(idle&&result?.featureComplete){
      const subtitle=result.fullBoard?'VOLLES FELD · GESAMTGEWINN ×2':result.grandWon?'GRAND JACKPOT':'GESAMTGEWINN'
      drawBonusTotal(c,w,h,'LOCK & WIN BEENDET',result.featureTotal,subtitle)
    }else if(idle&&result?.freeTotal!=null){
      drawBonusTotal(c,w,h,'FREISPIELE BEENDET',result.freeTotal,'GESAMTGEWINN')
    }else if(cabinet.celebration) paintCabinetWin(performance.now(),cabinet)
    texture.needsUpdate=true
  }
  function updateCabinetHeader(cabinet){
    if(cabinet?.kind!=='select') return
    const {id,mode,free,bonus,spin}=cabinet
    const spec=cabinetGames[id],result=cabinet.results[id]
    const title=mode==='menu'?'VELVET SELECT':spec.title
    const subtitle=mode==='menu'?'SPIEL WÄHLEN':mode==='info'?'GEWINNTABELLE':mode==='details'?'BESONDERHEITEN':
      spin?(free?'FREISPIEL LÄUFT':'SPIEL LÄUFT'):
      bonus?.remaining>0&&id==='vault'?`${bonus.symbol??'BONUS'} · ${bonus.remaining} FREISPIELE`:
      free?free+' FREISPIELE':result?.freeTotal!=null?'BONUS ABGERECHNET':
      result?`AUSZAHLUNG ${chipFormat.format(result.payout)} CHIPS`:spec.label
    cabinet.header.material=cabinetInk([title,subtitle],spec.tone,1.084/.228)
    const credit=cabinet.creditValue==null?'GUTHABEN':`GUTHABEN   ${chipFormat.format(cabinet.creditValue)} CHIPS`
    cabinet.credit.material=cabinetInk([credit],'#fae2ac',.95/.080)
  }
  function cabinetView(cabinet,id,mode){
    if(cabinet.id!==id||mode!=='game') cabinet.celebration=null
    if(cabinet.id!==id) cabinet.spin=null
    cabinet.id=id;cabinet.mode=mode
    const spec=cabinetGames[id]
    if(cabinet.kind==='clover'){
      cabinet.cloverFrame.material.color.set(spec.tone)
      if(mode==='info'||mode==='details'){
        const {ctx,texture}=cabinet.screen
        const draw=mode==='details'?drawCabinetDetails:drawCabinetPaytable
        draw(ctx,ctx.canvas.width,ctx.canvas.height,id)
        texture.needsUpdate=true
        return
      }
    }else{
      cabinet.game.visible=mode==='game'
      cabinet.menu.visible=mode==='menu'
      cabinet.info.visible=mode==='info'||mode==='details'
      cabinet.frame.material.color.set(spec.tone)
      updateCabinetHeader(cabinet)
      if(cabinet.info.visible) cabinet.rulePanel.material=cabinetPaytableMaterial(id,mode)
    }
    if(!cabinet.spin&&mode==='game') paintCabinet(reelMs,cabinet)
  }
  function animateCabinet(result,chair,age){
    const cabinet=slotCabinets.get(chair),id=result.variant
    if(!cabinet||!Object.hasOwn(cabinetGames,id)||!result.stops) return
    if((id==='clover')!==(cabinet.kind==='clover')) return
    cabinet.celebration=null
    const from=cabinet.stops[id]??[0,1,2,3,4]
    cabinetView(cabinet,id,'game')
    cabinet.spin={from,to:result.stops,started:performance.now()-age,frame:-1,anticipation:result.anticipation,duration:result.duration??reelMs,reelsDuration:result.reelsDuration??reelMs,expansionAt:result.expansionAt}
    cabinet.stops[id]=result.stops
    cabinet.results[id]=result
    updateCabinetHeader(cabinet)
  }
  const rouletteStage=platform(0,-3.7,2.88,1.96,base)
  const rouletteTable=group(rouletteStage,0,.18,0)
  for(const x of [-1.22,1.22]) cyl(rouletteTable,.13,.22,.69,x,.38,0,brass)
  const rt=cyl(rouletteTable,2.12,2.09,.22,0,.79,0,walnut);rt.scale.z=.53
  const rtrim=cyl(rouletteTable,2.14,2.14,.056,0,.899,0,rail);rtrim.scale.z=.54
  ring(rouletteTable,2.13,1.15,.924,polished)
  const rfelt=cyl(rouletteTable,2.05,2.05,.025,0,.928,0,felt);rfelt.scale.z=.514
  const wheel=group(rouletteTable,-1.03,.95,.03)
  const lathe=(parent,material,profile)=>mesh(parent,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),96),material,0,0,0)
  lathe(wheel,walnut,[[0,.003],[.672,.003],[.742,.028],[.769,.075],[.776,.143],[.759,.197],[.724,.216],[.705,.194],[.68,.145],[.623,.105],[.50,.083],[0,.083]])
  lathe(wheel,rail,[[.463,.109],[.58,.114],[.639,.155],[.682,.186],[.711,.205],[.730,.203]])
  tor(wheel,.745,.012,0,.206,0,polished)
  tor(wheel,.694,.008,0,.193,0,polished)
  tor(wheel,.638,.005,0,.158,0,brass)
  const rotor=group(wheel,0,.131,0)
  const pocketLight=new T.MeshBasicMaterial({color:0xffe6a4,transparent:true,opacity:.36,depthWrite:false})
  const pocketMarker=group(rotor,0,0,0)
  pocketMarker.visible=false
  for(let i=0;i<37;i++){
    const a=i/37*tau
    const number=pockets[i]
    const slot=group(rotor,0,0,0)
    slot.rotation.y=a
    const tile=mesh(slot,new T.RingGeometry(.416,.629,3,1,Math.PI/2-tau/74+.004,tau/37-.008),number===0?teal:redNumbers.has(number)?rouletteRed:rail,0,.005,0)
    tile.rotation.x=-Math.PI/2
    tile.rotation.z=Math.PI
    flatLabel(slot,String(number),.079,.070,0,.016,.597)
    box(slot,.008,.031,.193,Math.sin(tau/74)*.52,.012,Math.cos(tau/74)*.52,polished).rotation.y=tau/74
  }
  const inset=mesh(pocketMarker,new T.PlaneGeometry(.068,.095),pocketLight,0,.014,.543)
  inset.rotation.x=-Math.PI/2
  lathe(wheel,polished,[[0,.14],[.408,.144],[.377,.166],[.225,.241],[.083,.268],[.037,.313],[.026,.404],[0,.419]])
  tor(wheel,.414,.008,0,.145,0,polished)
  sphere(wheel,.047,0,.422,0,polished)
  const ball=sphere(wheel,.023,0,.22,.547,mat(0xfff6df,.05,.22))
  ball.visible=false
  const grid=group(rouletteTable,.81,.95,-.13)
  const fieldPositions={}
  const fieldMaterials={red:mat(0x802134,.12,.8),black:mat(0x201c2b,.1,.79),zero:mat(0x1b684e,.1,.8),green:mat(0x245044,.06,.83)}
  function fieldTile(id,x,z,w,d){
    const {label,kind}=feltFields[id]
    fieldPositions[id]={x,z}
    box(grid,w,.012,d,x,.005,z,brass)
    box(grid,w-.013,.012,d-.013,x,.012,z,fieldMaterials[kind])
    const labelDepth=id==='zero' ? .163 : d*.87
    flatLabel(grid,label,w-.017,labelDepth,x,.020,z,'#fff1d2')
    actionBox(grid,'roulette',id,x,.025,z,w,.027,d)
  }
  for(let col=0;col<12;col++) for(let row=0;row<3;row++){
    const n=col*3+3-row
    fieldTile('n:'+n,(col-5.5)*.147,(row-1)*.172,.147,.172)
  }
  fieldTile('zero',-.956,0,.147,.516)
  for(let row=0;row<3;row++) fieldTile('column:'+(3-row),.961,(row-1)*.172,.16,.172)
  for(let n=1;n<4;n++) fieldTile('dozen:'+n,(n-2)*.588,.344,.588,.164)
  ;['low','even','red','black','odd','high'].forEach((id,i)=>fieldTile(id,(i-2.5)*.294,.514,.294,.162))
  for(const x of [-1.18,0,1.18]) seat(rouletteStage,x,1.27,purple)
  const bjStage=platform(6.23,-2.0,2.85,1.97,base)
  const bj=group(bjStage,0,.18,0)
  for(const x of [-1.2,1.2]) cyl(bj,.125,.23,.66,x,.39,-.06,brass)
  const btable=cyl(bj,2.05,2.0,.25,0,.77,0,walnut);btable.scale.z=.59
  const btrim=cyl(bj,2.08,2.08,.075,0,.903,0,rail);btrim.scale.z=.59
  ring(bj,2.055,1.20,.943,polished)
  const bfelt=cyl(bj,1.98,1.98,.045,0,.925,0,felt);bfelt.scale.z=.56
  flatLabel(bj,'BLACKJACK',1.22,.192,-1.02,.951,-.39,'#ecd3a3')
  flatLabel(bj,'DEALER STANDS ON 17',.97,.09,-1.02,.952,-.25,'#d7be94')
  for(const x of [-1.12,0,1.12]){
    const bet=group(bj,x+.21,.96,.634)
    ring(bet,.14,.12,0,pale)
    flatLabel(bet,'CHIPS',.175,.107,0,.005,0,'#e7d0a6')
    const hit=actionBox(bet,'blackjack','bet',0,.034,0,.30,.15,.28)
    hit.userData.chair='blackjack-'+Math.round(x/1.12+1)
    seat(bjStage,x*1.28,1.37-Math.abs(x)*.16,teal)
  }
  for(const [id,spot] of Object.entries(seats)){
    if(!['roulette','blackjack'].includes(spot.game)) continue
    const y=spot.game==='roulette'?1.145:1.142
    const tray=group(scene,spot.x,y,spot.z-(spot.game==='roulette'?.34:.24))
    tray.visible=false
    const depth=.415
    box(tray,1.12,.026,depth,0,0,0,brass)
    box(tray,1.10,.024,depth-.020,0,.009,0,black)
    const options=new Map()
    for(const [index,value] of tableDenominations.entries()){
      const x=(index%5-2)*.211
      const z=(Math.floor(index/5)-.5)*.198
      const stack=group(tray,x,0,z)
      stack.visible=value<=1000
      const rim=tor(stack,.098,.008,0,.031,0,amber)
      rim.visible=value===chipSelection
      chip(stack,value,0,.036,0,.085,true)
      const hit=cyl(stack,.091,.091,.05,0,.041,0,clickMat,20)
      hit.userData={chair:id,game:spot.game,action:'chip:'+value,enabled:stack.visible}
      options.set(value,{stack,rim,hit})
      tableActions.push(hit)
    }
    trays.set(id,{tray,options})
  }
  const tableCards=new Map(), cardMaterials=new Map(), sharedStakes=new Map()
  const blackjackButtons=new Map()
  let sharedBJ=null, sharedBJMode=false
  const cardFace=number=>{
    if(!cardMaterials.has(number)){
      const tx=canvasTexture(144,200,(c,w,h)=>{
        const covered=number===null
        c.beginPath();c.roundRect(1,1,w-2,h-2,9)
        c.fillStyle=covered?'#213c49':'#fffaf0';c.fill()
        c.save();c.clip()
        if(covered){
          c.strokeStyle='#bd9a6155';c.lineWidth=1
          for(let offset=-h;offset<w+h;offset+=12){
            c.beginPath();c.moveTo(offset,0);c.lineTo(offset+h,h);c.moveTo(offset,0);c.lineTo(offset-h,h);c.stroke()
          }
        }
        c.restore()
        c.strokeStyle=covered?'#efba84':'#a7885d';c.lineWidth=3;c.strokeRect(6,6,w-12,h-12)
        c.fillStyle=covered?'#f3d9a8':'#17171e'
        if(covered){
          c.textAlign='center';c.font='bold 64px Georgia';c.fillText('✦',w/2,120)
          return
        }
        const suit=cardSuits[Math.floor(number/13)], rank=cardRanks[number%13]
        if(['♥','♦'].includes(suit)) c.fillStyle='#aa233d'
        c.font='900 41px system-ui, sans-serif';c.fillText(rank,14,53)
        c.font='bold 75px Georgia';c.textAlign='center';c.fillText(suit,w/2,130)
        c.save();c.translate(w,h);c.rotate(Math.PI);c.textAlign='left';c.font='900 41px system-ui, sans-serif';c.fillText(rank,14,53);c.restore()
      })
      cardMaterials.set(number,new T.MeshBasicMaterial({map:tx,alphaTest:.5}))
    }
    return cardMaterials.get(number)
  }
  const shoe=group(bj,.91,.955,-.405)
  box(shoe,.43,.053,.31,0,.023,0,rail)
  for(const x of [-.202,.202]) box(shoe,.035,.126,.31,x,.07,0,walnut)
  box(shoe,.37,.088,.25,0,.065,-.028,white).rotation.x=.20
  box(shoe,.426,.089,.056,0,.087,-.138,polished)
  for(const [index,[action,label]] of Object.entries([['hit','ZIEHEN'],['stand','HALTEN'],['split','SPLIT'],['double','DOUBLE']])){
    const x=(+index-1.5)*.515
    const labelMat=mat(action==='hit'?0x2d4556:0x523641,.18,.47)
    const frame=box(bj,.48,.023,.20,x,.956,.143,polished)
    const buttonTop=box(bj,.461,.024,.181,x,.966,.143,labelMat)
    const marker=flatLabel(bj,label,.442,.160,x,.981,.143,'#fff0d3')
    const hit=actionBox(bj,'blackjack',action,x,1.01,.143,.48,.128,.20)
    blackjackButtons.set(action,{frame,buttonTop,marker,hit})
    if(action==='split'||action==='double'){
      frame.visible=buttonTop.visible=marker.visible=false
      hit.userData.enabled=false
    }
  }
  const barWall=group(scene,barLayout.x,0,7.46)
  box(barWall,6.11,3.54,.20,0,1.77,0,rail)
  box(barWall,6.12,.044,.055,0,3.44,-.112,polished)
  box(barWall,6.07,.06,.044,0,.25,-.113,brass)
  for(const x of [-2.64,-1.32,0,1.32,2.64]){
    box(barWall,1.23,3.01,.026,x,1.83,-.109,aubergine)
    box(barWall,.023,3.03,.026,x-.62,1.83,-.129,brass)
  }
  const bar=platform(barLayout.x,barLayout.z,2.52,1.51,aubergine)
  bar.rotation.y=barLayout.yaw
  box(bar,4.16,.83,.57,0,.62,-.13,base)
  box(bar,4.28,.13,.69,0,1.07,-.13,gold)
  box(bar,4.19,.079,.62,0,1.16,-.13,aubergine)
  box(bar,4.02,.054,.04,0,.68,.175,amber)
  for(let i=-1;i<=1;i++) seat(bar,i*1.37,1.07,purple)
  const barBack=group(bar,0,0,-1.12)
  box(barBack,4.5,1.59,.23,0,.978,0,aubergine)
  box(barBack,4.34,1.4,.17,0,.98,.14,black)
  for(const y of [.60,.99,1.37]){
    box(barBack,4.24,.056,.34,0,y,.27,gold)
    for(let i=-5;i<=5;i++){
      const x=i*.34, m=[teal,rouletteRed,pale][(i+5+Math.round(y*10))%3]
      cyl(barBack,.05,.071,.18,x,y+.136,.25,m,10)
      cyl(barBack,.03,.035,.077,x,y+.259,.25,m,10)
      cyl(barBack,.032,.034,.027,x,y+.305,.25,pale,10)
    }
  }
  box(barBack,4.52,.3,.28,0,1.94,.04,aubergine)
  sign(barBack,'VELVET BAR','GETRÄNKE','#ffb981',0,1.98,.202,2.8,.56)
  for(const [i,[id,label,m]] of Object.entries([['beer','BIER',pale],['spritz','SPRITZ',rouletteRed],['whiskey','WHISKEY',brass]])){
    const x=(+i-1)*1.12
    const baseGlass=group(bar,x,1.21,.04)
    cyl(baseGlass,.117,.086,.221,0,.12,0,m,16)
    tor(baseGlass,.116,.012,0,.232,0,white)
    box(bar,.76,.022,.19,x,1.209,.181,black)
    const tag=sign(bar,label,'','#ffd995',x,1.224,.199,.83,.134)
    tag.rotation.x=-Math.PI/2
    actionBox(bar,'bar',id,x,1.34,.097,.85,.39,.42)
  }
  const buffet=platform(buffetLayout.x,buffetLayout.z,2.18,.85,aubergine)
  box(buffet,4.14,.77,.71,0,.43,0,walnut)
  box(buffet,4.23,.081,.79,0,.85,0,polished)
  box(buffet,4.16,.025,.75,0,.90,0,rail)
  box(buffet,4.00,.035,.021,0,.774,-.366,brass)
  const buffetBoard=sign(scene,'ROYALE BUFFET','SPEISEN & GETRÄNKE','#ffe5b4',buffetLayout.x,2.31,7.44,3.8,.66)
  buffetBoard.rotation.y=Math.PI
  const porcelain=mat(0xe4ddca,.11,.31)
  const crust=mat(0xd0a457,.04,.57), filling=mat(0x578745,0,.62), tomato=mat(0xaf392c,0,.59)
  const pasta=mat(0xe6b657,0,.53), chocolate=mat(0x4d251f,.04,.51)
  const icing=mat(0x934135,.04,.48), cream=mat(0xe4bd85,0,.61)
  const glass=new T.MeshPhysicalMaterial({color:0xb8deef,transparent:true,opacity:.27,roughness:.19,metalness:.06,side:T.DoubleSide,depthWrite:false})
  for(const [index,[id,dish]] of Object.entries(Object.entries(buffetMenu))){
    const x=(+index-2.5)*.686
    const tray=group(buffet,x,.925,.055)
    if(dish.food){
      cyl(tray,.203,.179,.038,0,.018,0,porcelain,32)
      tor(tray,.180,.012,0,.045,0,porcelain)
    }
    if(id==='salad'){
      for(let i=0;i<16;i++){
        const a=i*2.39, r=.036+(i%5)*.024
        const leaf=sphere(tray,.052,Math.cos(a)*r,.062+Math.sin(i)*.011,Math.sin(a)*r,filling)
        leaf.scale.set(1,.23,.62);leaf.rotation.y=a
        if(i%4===0) sphere(tray,.025,Math.cos(a)*r,.084,Math.sin(a)*r,tomato)
      }
    }else if(id==='sandwich'){
      const sandwich=group(tray,0,.071,0);sandwich.rotation.y=.23
      box(sandwich,.24,.046,.16,0,0,0,crust)
      box(sandwich,.247,.015,.169,0,.029,0,filling)
      box(sandwich,.235,.013,.157,0,.041,0,tomato)
      box(sandwich,.242,.043,.162,0,.065,0,crust)
    }else if(id==='pasta'){
      for(let i=0;i<14;i++){
        const a=i*2.39, r=.026+(i%6)*.023
        const noodle=tor(tray,.044,.009,Math.cos(a)*r,.066+(i%3)*.008,Math.sin(a)*r,pasta)
        noodle.rotation.z=a
      }
      sphere(tray,.043,0,.087,0,tomato).scale.set(1,.31,.89)
    }else if(id==='cake'){
      for(let i=0;i<5;i++) box(tray,.15,.022,.16,0,.052+i*.020,0,i===4?icing:i%2?cream:chocolate)
      sphere(tray,.021,0,.158,0,tomato)
    }else{
      const paleDrink=mat(id==='beer'?0xbf7c28:0x751c34,.12,.23)
      cyl(tray,.065,.052,.149,0,.085,0,glass,24)
      cyl(tray,.059,.047,.107,0,.068,0,paleDrink,24)
      tor(tray,.065,.004,0,.161,0,white)
      if(id==='beer') cyl(tray,.058,.056,.025,0,.127,0,cream,24)
      else{
        cyl(tray,.017,.024,.044,0,-.013,0,glass,16)
        cyl(tray,.058,.058,.009,0,-.035,0,glass,24)
      }
    }
    const label=flatLabel(buffet,dish.name.toUpperCase(),.59,.131,x,.918,-.236,'#fff0cc')
    label.rotateZ(Math.PI)
    actionBox(buffet,'buffet',id,x,1.043,-.012,.633,.25,.58)
  }
  for(const [id,spot] of Object.entries(seats)) if(id.startsWith('buffet-')) seat(scene,spot.x,spot.z,purple)
  const actors=createActorRig({group,mesh,cyl,box,sphere,shade,tor,mat,glow,canvasTexture,pale,brass,mint,amber,white,black},scene,camera,reduce,onSmoke,makeHuman)
  const {avatar}=actors
  const blackjackDealer=avatar(6.23,-3.28,0x197e67,false,true)
  const rouletteDealer=avatar(-1.07,-4.60,0x925941,false,true)
  const bartender=avatar(barLayout.x,barLayout.z+.55,0x743a59,false,true)
  bartender.o.rotation.y=barLayout.yaw
  const buffetHost=avatar(buffetLayout.x,7.06,0x405e60,false,true,'guest')
  buffetHost.o.rotation.y=Math.PI
  buffetHost.circle.visible=false
  let servedAt=-Infinity
  for(const dealer of [blackjackDealer,rouletteDealer,bartender]){
    dealer.circle.visible=false
    dealer.o.position.y=.12
  }
  const revue=platform(7.05,4.72,2.34,1.29,aubergine)
  revue.rotation.y=Math.PI/2
  box(scene,.09,2.17,4.48,8.05,1.22,4.72,rail)
  box(scene,.10,.018,4.48,8.002,2.30,4.72,pale)
  const dancers=[]
  const revueFloor=.185, poleRadius=.034
  const revueStarted=performance.now()
  for(const [index,dancer] of revueDancers.entries()){
    const {name,model,color}=dancer
    const x=7.02, z=3.34+index*1.38
    cyl(scene,poleRadius,poleRadius,2.64,x,.19+1.32,z,polished,18)
    cyl(scene,.139,.160,.034,x,.207,z,polished,24)
    tor(scene,.50,.017,x,.204,z,mat(color,.11,.42,color,.32))
    const figure=avatar(x+.09,z-.35,color,false,false,model)
    figure.o.position.y=revueFloor
    figure.o.rotation.y=-Math.PI/2
    figure.circle.visible=false
    const label=document.createElement('button')
    label.className='world-tag revue-name';label.textContent=name;label.style.setProperty('--tag','#e7b5cf')
    label.hidden=true
    label.addEventListener('click',()=>onDancer(index))
    overlay.append(label)
    dancers.push({figure,pole:new T.Vector3(x,0,z),label,anchor:new T.Vector3(x-.63,1.56,z)})
    lamp(scene,x-.36,2.73,z,[0xffa4c6,0xc0e9df,0xffdb9c][index],4,4)
  }
  sign(scene,'VELVET REVUE','BÜHNE','#f8c5c6',7.99,2.63,4.72,3.10,.66).rotation.y=-Math.PI/2
  const lounge=platform(loungeLayout.x,loungeLayout.z,1.07,1.35,aubergine)
  box(lounge,2.18,2.25,.12,0,1.22,1.30,rail)
  for(const x of [-1.04,1.04]){
    box(lounge,.09,2.20,2.56,x,1.24,.05,rail)
    box(lounge,.23,2.04,.21,x,1.21,-1.13,purple)
  }
  box(lounge,2.12,.093,.15,0,2.35,1.21,brass)
  sign(lounge,'VELVET LOGE','PRIVATE SHOW','#f3c7d9',0,2.02,1.22,1.77,.41).rotation.y=Math.PI
  // The return wall conceals the booth from the casino aisle.
  box(scene,.13,2.18,1.21,8.36,1.09,2.45,rail)
  box(scene,.15,.035,1.20,8.36,2.19,2.45,brass)
  const hostSeat=seats['lounge-0']
  seat(scene,hostSeat.x,hostSeat.z,aubergine)
  const loungePole=new T.Vector3(loungeLayout.x,0,loungeLayout.z+.09)
  cyl(scene,poleRadius,poleRadius,2.14,loungePole.x,1.25,loungePole.z,polished,18)
  cyl(scene,.146,.165,.035,loungePole.x,.208,loungePole.z,polished,24)
  lamp(lounge,-.33,2.34,-.53,0xffc7cf,5,4)
  const routeMarker=document.createElement('span')
  routeMarker.className='world-tag revue-guide';routeMarker.style.setProperty('--tag','#d6a86f')
  routeMarker.hidden=true
  overlay.append(routeMarker)
  const markerPos=new T.Vector3()
  let loungeVisit=null
  const player=avatar(0,4.52,0xa14675)
  player.o.visible=false
  const studio=new T.Scene()
  studio.background=new T.Color(0x21172c)
  const previewCamera=new T.PerspectiveCamera(42,1,.04,12)
  const previewModel=avatar(0,0,0xa14675,false,false,'staff',studio,false)
  previewModel.circle.visible=false
  const platformTop=mat(0x453747,.12,.63)
  cyl(studio,.79,.84,.12,0,-.061,0,platformTop,48)
  const studioKey=new T.DirectionalLight(0xffe6d3,2.65)
  const studioRim=new T.DirectionalLight(0xd1bbff,1.65)
  studioKey.position.set(-2.2,3.1,3)
  studioRim.position.set(1,2,-2.5)
  studio.add(studioKey,studioRim,new T.HemisphereLight(0xffecdf,0x645677,1.57))
  const accentLights=[[-6,-2.3,0xf06abd],[0,-3.85,0xf2a452],[6,-2.2,0x6fd4aa]]
  for(const [x,z,c] of accentLights) lamp(scene,x,2.8,z+.5,c,12,9)
  for(const [x,z] of [[-9.6,2.5],[10.28,2.52],[-10.15,-5.7],[10.15,-5.7]]){
    cyl(floor,.31,.35,.5,x,.25,z,base,14)
    tor(floor,.296,.024,x,.51,z,gold)
    const stem=group(floor,x,.49,z)
    for(let i=0;i<13;i++){
      const a=i*2.4
      const leaf=mesh(stem,new T.SphereGeometry(.14,8,6),i%2?felt:teal,Math.cos(a)*.18,.27+(i%4)*.1,Math.sin(a)*.18)
      leaf.scale.set(.55,2.4,.8);leaf.rotation.z=Math.sin(a)*.75;leaf.rotation.x=Math.cos(a)*.65
    }
  }
  for(const [x,z] of [[-3.1,5.97],[3.1,5.97],[8.75,4.9]]){
    cyl(floor,.18,.21,.045,x,.036,z,brass,18)
    cyl(floor,.036,.053,.54,x,.31,z,gold,12)
    sphere(floor,.092,x,.62,z,amber)
  }
  for(const [id,s] of Object.entries(stations)){
    if(id==='lounge') continue
    const el=document.createElement('button')
    el.className='world-tag';el.textContent=s.name;el.style.setProperty('--tag',s.color)
    el.addEventListener('click',()=>onOpen(id))
    overlay.append(el)
    tags.push({el,pos:new T.Vector3(s.x,s.label,s.z)})
    const area=mesh(scene,new T.BoxGeometry(id==='slots'?5.2:4.15,id==='slots'?2.4:1.2,2.1),clickMat,s.x,id==='slots'?1.17:.66,s.z)
    area.userData.station=id;clickable.push(area)
  }
  const activeCamera=()=>tableTop?overhead:camera
  function aimOverhead(){
    const game=seats[seated]?.game
    if(game!=='roulette'&&game!=='blackjack') return
    const x=game==='roulette'?0:6.23, z=game==='roulette'?-3.50:-1.84
    const width=Math.max(5.04,camera.aspect*3.35)
    const height=width/camera.aspect
    overhead.left=-width/2;overhead.right=width/2
    overhead.top=height/2;overhead.bottom=-height/2
    overhead.position.set(x,7.3,z)
    overhead.lookAt(x,0,z)
    overhead.updateProjectionMatrix()
    overhead.updateMatrixWorld()
  }
  const resize=()=>{
    const w=mount.clientWidth,h=mount.clientHeight
    if(!w||!h) return
    renderer.setSize(w,h,false);camera.aspect=w/h;previewCamera.aspect=w/h;previewCamera.updateProjectionMatrix()
    camera.updateProjectionMatrix()
    if(tableTop) aimOverhead()
  }
  new ResizeObserver(resize).observe(mount)
  resize()
  const canvas=renderer.domElement
  const modalOpen=()=>Boolean(document.querySelector('dialog:modal'))
  const tableNarrow=()=>clamp((1.45-camera.aspect)/.64)
  const tableBack=()=>.63+tableNarrow()*.34
  const orientSeat=()=>{
    if(!seated) return
    const spot=seats[seated], station=stations[spot.game]
    if(spot.game==='roulette'||spot.game==='blackjack'){
      const eyeX=spot.x+(station.x-spot.x)*.13, eyeZ=spot.z+tableBack()
      const trayZ=spot.z-(spot.game==='roulette'?.34:.24)
      const points=[[spot.x-.53,trayZ],[spot.x+.53,trayZ]]
      if(spot.game==='roulette') points.push([-1.79,-3.66],[1.76,-3.47])
      else points.push([5.51,-1.84],[6.95,-1.84],[6.23,-3.28])
      const angles=points.map(([x,z])=>Math.atan2(eyeX-x,eyeZ-z))
      viewYaw=Math.PI+(Math.min(...angles)+Math.max(...angles))/2
      viewPitch=spot.game==='roulette'?-.50:-.435
    }else{
      viewYaw=spot.game==='slots'?(spot.rear?0:Math.PI):Math.atan2(station.x-spot.x,station.z-spot.z+(['bar','lounge','buffet'].includes(spot.game)?.20:-.28))
      viewPitch=spot.game==='slots'?.10:-.26
    }
  }
  const mouseLook=(dx,dy)=>{
    viewYaw-=dx*.0032
    viewPitch=clamp(viewPitch-dy*.0031,-1.08,.64)
  }
  window.addEventListener('keydown',e=>{
    if(e.target instanceof HTMLElement && e.target.closest('input,textarea') || modalOpen()) return
    const k=e.key.toLowerCase()
    if(k==='escape'&&document.pointerLockElement!==canvas) releaseLook()
    if(e.code==='Space'&&!seated&&!(e.target instanceof HTMLElement&&e.target.closest('button,a,select,[contenteditable="true"]'))){
      e.preventDefault()
      if(!e.repeat&&jumpStarted===null) jumpStarted=performance.now()
      return
    }
    if(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'].includes(k)){
      e.preventDefault();keys.add(k);destination=null;route=[];guideSeat=null;revueLook=null
      if(escort&&['w','a','s','d','arrowup','arrowdown'].includes(k)) escort.follow=false
    }
    if(k==='e' && (near||seated) && !e.repeat){e.preventDefault();onSeatKey(seated??near)}
  })
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()))
  window.addEventListener('blur',()=>keys.clear())
  function updateRay(e){
    const rect=canvas.getBoundingClientRect()
    if(document.pointerLockElement===canvas) mouse.set(0,0)
    else mouse.set((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1)
    ray.setFromCamera(mouse,activeCamera())
  }
  function tableHit(e){
    if(avatarPreview) return null
    updateRay(e)
    const game=seats[seated].game
    return ray.intersectObjects(tableActions).find(i=>{
      const target=i.object.userData
      return i.distance<(tableTop?9:3.6) && target.game===game && (!target.chair||target.chair===seated)
        && (!target.mode||target.mode===slotCabinets.get(seated)?.mode) && target.enabled!==false
    })
  }
  const pick=e=>{
    if(seated){
      const hit=tableHit(e)
      if(hit){
        const {game,action,chair,face,cap}=hit.object.userData
        const mode=slotCabinets.get(chair)?.mode
        const infoControl=action==='spin'&&(mode==='info'||mode==='details')
        const command=action==='lever'?'spin':infoControl?'more':action
        if(game==='slots'){
          if(controlTouch?.dispatch) return
          clearSlotTouch()
          const lever=action==='lever'?slotLevers[Number(chair.at(-1))]:null
          const dispatch=command==='spin'&&!reduce?()=>onTableAction(game,command):null
          controlTouch={point:hit.point.clone(),lever,face,buttonPieces:face?[[face,face.position.z],[cap,cap.position.z]]:[],dispatch,started:performance.now()}
          if(dispatch) return
        }
        onTableAction(game,command)
      }
      return
    }
    updateRay(e)
    const hit=ray.intersectObjects(clickable)[0]
    if(hit && hit.distance<4.4){onOpen(hit.object.userData.station);return}
    lockLook()
  }
  function lockLook(){
    if(seated||document.pointerLockElement||touch.matches) return
    canvas.classList.add('look-captured')
    onLook(false,false,true)
    try{canvas.requestPointerLock?.()?.catch(()=>{})}catch{}
  }
  function releaseLook(){
    keys.clear()
    lastHover=null
    canvas.classList.remove('look-captured')
    if(document.pointerLockElement===canvas) document.exitPointerLock()
    else onLook(false,Boolean(seated))
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0) return
    pointerStart={x:e.clientX,y:e.clientY,originX:e.clientX,originY:e.clientY};dragged=false
    if(document.pointerLockElement!==canvas) canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove',e=>{
    if(modalOpen()) return
    if(document.pointerLockElement===canvas){
      if(!seated&&Math.abs(e.movementX)<105&&Math.abs(e.movementY)<105) mouseLook(e.movementX,e.movementY)
      return
    }
    if(!seated&&!touch.matches){
      if(!destination&&lastHover){
        const dx=e.clientX-lastHover.x, dy=e.clientY-lastHover.y
        if(Math.abs(dx)<105&&Math.abs(dy)<105) mouseLook(dx,dy)
      }
      lastHover={x:e.clientX,y:e.clientY}
      return
    }
    if(!pointerStart){
      canvas.style.cursor=seated&&tableHit(e)?'pointer':''
      return
    }
    const dx=e.clientX-pointerStart.x,dy=e.clientY-pointerStart.y
    if(!dragged&&Math.hypot(dx,dy)<4) return
    dragged=true
    if(!tableTop){
      if(seated) canvas.style.cursor='grabbing'
      mouseLook(dx,dy)
    }
    pointerStart.x=e.clientX;pointerStart.y=e.clientY
  })
  canvas.addEventListener('pointerleave',()=>{lastHover=null})
  const stopDrag=()=>{pointerStart=null;dragged=false;lastHover=null;canvas.style.cursor=''}
  canvas.addEventListener('pointerup',e=>{
    if(pointerStart){
      const traveled=Math.hypot(e.clientX-pointerStart.originX,e.clientY-pointerStart.originY)
      if(!dragged&&traveled<4) pick(e)
      else if(seated&&!tableTop) mouseLook(e.clientX-pointerStart.x,e.clientY-pointerStart.y)
    }
    stopDrag()
  })
  canvas.addEventListener('pointercancel',stopDrag)
  canvas.addEventListener('lostpointercapture',stopDrag)
  document.addEventListener('pointerlockchange',()=>{
    canvas.classList.remove('look-captured')
    if(seated&&document.pointerLockElement===canvas) document.exitPointerLock()
    onLook(document.pointerLockElement===canvas&&!seated,Boolean(seated))
  })
  function canTalkTo(index){
    const dancer=dancers[index]
    const p=player.o.position
    return Boolean(dancer&&!seated&&!escort&&p.x<6.88&&Math.hypot(p.x-dancer.anchor.x,p.z-dancer.anchor.z)<1.9)
  }
  function escortPath(index){
    const dancer=dancers[index]
    const entrance=loungeLayout.entrance
    return [
      new T.Vector3(6.10,0,dancer.pole.z),
      new T.Vector3(6.10,0,entrance),
      new T.Vector3(loungeLayout.x,0,entrance),
      new T.Vector3(loungeLayout.x,0,hostSeat.z+.42)
    ]
  }
  function advanceEscort(dt){
    if(!escort) return
    const {figure}=dancers[escort.index]
    const p=figure.o.position
    const next=escort.path[0]
    const playerDistance=Math.hypot(p.x-player.o.position.x,p.z-player.o.position.z)
    let walking=false,facing=escort.facing
    if(next){
      const dx=next.x-p.x,dz=next.z-p.z, gap=Math.hypot(dx,dz)
      if(gap<.035) escort.path.shift()
      else if(playerDistance<3.0){
        const distance=Math.min(gap,dt*1.63)
        p.x+=dx/gap*distance;p.z+=dz/gap*distance
        facing=Math.atan2(dx,dz)
        walking=true
      }
      p.y=mix(p.y,0,Math.min(1,dt*10))
    }else{
      facing=Math.atan2(player.o.position.x-p.x,player.o.position.z-p.z)
    }
    escort.facing=facing
    articulated(figure,walking,facing,dt)
    actors.expression(figure,performance.now())
    markerPos.set(p.x,p.y+figure.human.height+.14,p.z)
    routeMarker.textContent=next?revueDancers[escort.index].name+' · Folge mir':revueDancers[escort.index].name+' · Hier ist die Loge'
    if(seated) routeMarker.hidden=true
    else project(routeMarker,markerPos)
  }
  function playerAtBlackjack(person){
    if(sharedBJ?.phase==='settled') return true
    return person.id===ownPlayerId?seated===person.seat:peers.get(person.id)?.seat===person.seat
  }
  function acceptEmote(figure,gesture){
    if(!validEmote(gesture)||figure.emote?.id===gesture.id) return
    const age=gesture.age??0
    if(!Number.isFinite(age)||age<0||age>=gestureDuration(gesture.name)) return
    figure.emote={id:gesture.id,name:gesture.name,started:performance.now()-age}
  }
  const viewPos=new T.Vector3()
  const articulated=(figure,moving,facing,dt,sitting=0)=>{
    figure.footShadow.position.y=.015-figure.o.position.y
    figure.circle.position.y=.032-figure.o.position.y
    return actors.locomotion(figure,moving,facing,dt,sitting)
  }
  const project=(el,p)=>{
    viewPos.copy(p).project(activeCamera())
    el.style.left=`${(viewPos.x+1)*50}%`;el.style.top=`${(1-viewPos.y)*50}%`
    el.hidden=viewPos.z< -1 || viewPos.z>1 || Math.abs(viewPos.x)>1 || Math.abs(viewPos.y)>1
  }
  for(const cabinet of slotCabinets.values()) cabinetView(cabinet,cabinet.id,'game')
  let elapsed=0
  function move(peer,p,stamp){
    const t=(stamp-peer.received)/1000
    peer.vx=t>.006&&t<1.3?clamp((p.x-peer.x)/t,-4.45,4.45):0
    peer.vz=t>.006&&t<1.3?clamp((p.z-peer.z)/t,-4.45,4.45):0
    peer.received=stamp
    Object.assign(peer,{x:p.x,z:p.z,heading:p.heading,moving:p.moving,jump:p.jump??0})
  }
  function blackjackControls(canDeal,canPlay,own,bankroll){
    for(const hit of tableActions) if(hit.userData.game==='blackjack'&&hit.userData.action==='bet') hit.userData.enabled=canDeal
    for(const [action,{frame,buttonTop,marker,hit}] of blackjackButtons){
      const optional=action==='split'||action==='double'
      const available=Boolean(canPlay&&(!optional||
        bankroll>=own?.extraStake&&(action==='split'?own.canSplit:own.canDouble)))
      frame.visible=buttonTop.visible=marker.visible=!optional||available
      buttonTop.material.emissive.set(available?'#6c5344':'#090911')
      buttonTop.material.emissiveIntensity=available?.32:.07
      marker.material=engraving({hit:'ZIEHEN',stand:'HALTEN',split:'SPLIT',double:'DOUBLE'}[action],
        available?'#fff0d3':'#b4aaa5',.442/.160)
      hit.userData.enabled=available
    }
  }
  let blackjackView=[[],[]], liveHand=false, lastSoloResult=null
  let sharedClearRound=null, sharedClearAt=null, clearedSharedRound=null
  let soloClearResult=null, soloClearAt=null, clearedSoloResult=null
  const clearingCards=[], clearingStakes=[]
  let blackjackChipRevealAt=0
  function removeCard(key,card,immediate=false){
    tableCards.delete(key)
    if(immediate||reduce||!card.mesh.visible){
      bj.remove(card.mesh);card.face.geometry.dispose();return
    }
    clearingCards.push({card,started:performance.now(),from:card.mesh.position.clone(),rotation:card.mesh.rotation.clone()})
  }
  function clearStake(stake,immediate=false){
    if(immediate||reduce){bj.remove(stake.group);return}
    clearingStakes.push({stake,started:performance.now(),from:stake.group.position.clone()})
  }
  const handPlaques=new Map()
  function paintHandPlaques(layouts){
    const active=new Set()
    for(const {id,cards,x,z} of layouts){
      if(!cards.some(card=>card!==null)) continue
      active.add(id)
      let plaque=handPlaques.get(id)
      if(!plaque){
        const base=group(bj,0,.962,0)
        box(base,.22,.012,.105,0,0,0,rail)
        const label=flatLabel(base,'',.205,.093,0,.012,0,'#ffe9b0')
        plaque={base,label}
        handPlaques.set(id,plaque)
      }
      plaque.base.position.set(x,.962,z-.226)
      plaque.label.material=engraving(String(cardTotal(cards)),'#ffe9b0',.205/.093)
    }
    for(const [id,plaque] of handPlaques) if(!active.has(id)){
      bj.remove(plaque.base);handPlaques.delete(id)
    }
  }
  function paintTableCards(immediate=false){
    const keep=new Set()
    const ownIndex=seated?.startsWith('blackjack')?Number(seated.at(-1)):null
    const sharedCleared=sharedBJ?.phase==='settled'&&clearedSharedRound===sharedBJ.id
    const soloCleared=!sharedBJMode&&clearedSoloResult!==null&&clearedSoloResult===lastSoloResult
    const layouts=sharedBJMode&&!sharedCleared?(sharedBJ?.players??[]).filter(playerAtBlackjack).flatMap(p=>(p.hands??[p]).map((hand,i)=>({
      id:sharedBJ.id+':'+p.id+':'+i,cards:hand.cards,x:(Number(p.seat.at(-1))-1)*1.1,z:p.hands?.length>1?.30+i*.31:.398
    }))):[]
    if(!sharedBJMode&&ownIndex!==null) layouts.push({id:'player',cards:soloCleared?[]:blackjackView[0],x:(ownIndex-1)*1.1,z:.398})
    layouts.push({id:sharedBJMode?'house:'+sharedBJ?.id:'house',
      cards:sharedBJMode?(sharedCleared?[]:sharedBJ?.dealer??[]):ownIndex===null||soloCleared?[]:blackjackView[1],x:0,z:-.45})
    paintHandPlaques(layouts)
    const deal=[]
    for(const layout of layouts){
      for(const [index,number] of layout.cards.entries()){
        const key=layout.id+':'+index
        keep.add(key)
        const x=layout.x+(index-(layout.cards.length-1)/2)*.18
        const existing=tableCards.get(key)
        if(existing){
          existing.x=x;existing.z=layout.z
          if(existing.number!==number){existing.number=number;existing.flip=performance.now()}
          continue
        }
        deal.push({index,key,number,x,z:layout.z})
      }
    }
    deal.sort((a,b)=>a.index-b.index)
    const handoff=performance.now()
    deal.forEach(({index,key,number,x,z},order)=>{
      const card=group(bj,.91,1.07,-.30)
      card.rotation.x=-Math.PI/2
      const geometry=new T.PlaneGeometry(.211,.294)
      const pivot=group(card,0,0,0)
      const face=mesh(pivot,geometry,cardFace(number),0,0,.001)
      mesh(pivot,geometry,cardFace(null),0,0,-.001).rotation.y=Math.PI
      const started=handoff+order*159
      card.visible=false
      tableCards.set(key,{number,mesh:card,face,pivot,started,x,z,angle:(index%3-1)*.055})
    })
    for(const [key,card] of tableCards) if(!keep.has(key)){
      removeCard(key,card,immediate)
    }
  }
  function paintBlackjackStakes(immediate=false){
    const active=new Set()
    const cleared=sharedBJ?.phase==='settled'&&clearedSharedRound===sharedBJ.id
    for(const player of (cleared?[]:sharedBJ?.players??[]).filter(playerAtBlackjack)){
      active.add(player.id)
      let stake=sharedStakes.get(player.id)
      if(!stake || stake.bet!==player.bet || stake.round!==sharedBJ.id){
        if(stake){
          if(stake.round!==sharedBJ.id) clearStake(stake)
          else bj.remove(stake.group)
        }
        const x=(Number(player.seat.at(-1))-1)*1.1
        const revealAt=stake?.round===sharedBJ.id?stake.revealAt:blackjackChipRevealAt
        const base=group(bj,x+.21,.965,.634)
        const halo=tor(base,.131,.011,0,.008,0,pale.clone())
        for(let layer=0;layer<3;layer++) chip(base,player.bet,0,.023+layer*.019,0,.071,layer===2)
        const panel=box(base,.34,.012,.068,0,0,-.116,black)
        panel.position.y=.008
        flatLabel(base,player.name,.32,.060,0,.017,-.116,'#f8e3bf')
        base.visible=performance.now()>=revealAt
        stake={group:base,halo,bet:player.bet,round:sharedBJ.id,revealAt}
        sharedStakes.set(player.id,stake)
      }
      const turn=sharedBJ.turn===player.id
      stake.halo.visible=turn||sharedBJ.phase==='settled'&&player.net>0
      stake.halo.material.color.set(turn?'#fff095':'#78efbb')
    }
    for(const [id,stake] of sharedStakes) if(!active.has(id)){
      clearStake(stake,immediate);sharedStakes.delete(id)
    }
  }
  const cameraFrustum=new T.Frustum(), viewProjection=new T.Matrix4()
  const dancerBounds=new T.Sphere(new T.Vector3(),1.42)
  renderer.setAnimationLoop(()=>{
    const frame=clock.getDelta()
    const dt=Math.min(.045,frame);elapsed+=dt
    const {o,circle}=player
    const now=performance.now()
    if(frame>0&&!document.hidden) frameAverage+=(Math.min(frame*1000,100)-frameAverage)*.06
    if(now>=nextQualityCheck){
      const adjusted=frameAverage>25?Math.max(minPixelRatio,pixelRatio-.15):
        frameAverage<17.5?Math.min(maxPixelRatio,pixelRatio+.075):pixelRatio
      if(adjusted!==pixelRatio){
        pixelRatio=adjusted
        renderer.setPixelRatio(pixelRatio)
      }
      nextQualityCheck=now+1400
    }
    const modal=modalOpen()
    if(!modal&&!tableTop){
      if(keys.has('arrowleft')) viewYaw+=dt*1.8
      if(keys.has('arrowright')) viewYaw-=dt*1.8
    }
    let x=0,z=0
    if(!seated&&!modal){
      const forward=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'))
      const strafe=Number(keys.has('d'))-Number(keys.has('a'))
      x=Math.sin(viewYaw)*forward-Math.cos(viewYaw)*strafe
      z=Math.cos(viewYaw)*forward+Math.sin(viewYaw)*strafe
      if(escort?.follow){
        const leader=dancers[escort.index].figure.o.position
        const followPoint=escort.path.length?leader:new T.Vector3(hostSeat.x,0,hostSeat.approach)
        x=followPoint.x-o.position.x;z=followPoint.z-o.position.z
        const gap=Math.hypot(x,z)
        if(gap>.13){
          const desired=Math.atan2(leader.x-o.position.x,leader.z-o.position.z)
          const turn=Math.atan2(Math.sin(desired-viewYaw),Math.cos(desired-viewYaw))
          viewYaw+=turn*Math.min(1,dt*5)
          viewPitch=mix(viewPitch,-.09,Math.min(1,dt*5))
        }
        if(gap<(escort.path.length?1.14:.16)) x=z=0
      }else if(destination){
        x=destination.x-o.position.x;z=destination.z-o.position.z
        if(Math.hypot(x,z)<.105){destination=route.shift()??null;x=z=0}
        else {
          const desired=revueLook&&!route.length&&Math.hypot(x,z)<.8?
            Math.atan2(revueLook.x-o.position.x,revueLook.z-o.position.z):Math.atan2(x,z)
          const turn=Math.atan2(Math.sin(desired-viewYaw),Math.cos(desired-viewYaw))
          viewYaw+=turn*Math.min(1,dt*8)
        }
      }
    }
    if(!destination&&revueLook){
      const desired=Math.atan2(revueLook.x-o.position.x,revueLook.z-o.position.z)
      const turn=Math.atan2(Math.sin(desired-viewYaw),Math.cos(desired-viewYaw))
      viewYaw+=turn*(1-Math.exp(-dt*11))
      viewPitch=mix(viewPitch,-.04,1-Math.exp(-dt*11))
      if(Math.abs(turn)<.012&&Math.abs(viewPitch+.04)<.009) revueLook=null
    }
    const length=Math.hypot(x,z)
    const previousX=o.position.x, previousZ=o.position.z
    if(length>.01){
      x/=length;z/=length
      let nx=T.MathUtils.clamp(o.position.x+x*dt*(escort?.follow?2.54:4.45),-10.56,10.56)
      let nz=T.MathUtils.clamp(o.position.z+z*dt*(escort?.follow?2.54:4.45),-6.05,7.25)
      for(const s of Object.values(stations)){
        const old=(o.position.x-s.x)**2/5.4+(o.position.z-s.z)**2/1.26
        const next=(nx-s.x)**2/5.4+(nz-s.z)**2/1.26
        if(next<1 && next<old){
          const xOnly=(nx-s.x)**2/5.4+(o.position.z-s.z)**2/1.26
          if(xOnly>old) nz=o.position.z
          else {
            const zOnly=(o.position.x-s.x)**2/5.4+(nz-s.z)**2/1.26
            nx=o.position.x
            if(zOnly<=old) nz=o.position.z
          }
        }
      }
      o.position.x=nx;o.position.z=nz
    }
    let jumpProgress=jumpStarted===null?1:clamp((now-jumpStarted)/jumpMs)
    if(seated||jumpProgress>=1){jumpStarted=null;jumpProgress=1}
    const height=jumpHeight*4*jumpProgress*(1-jumpProgress)
    o.position.y=height
    const moving=!seated && Math.hypot(o.position.x-previousX,o.position.z-previousZ)>.001
    if(seated){
      const spot=seats[seated]
      o.position.x=mix(o.position.x,spot.x,1-Math.exp(-dt*13))
      o.position.z=mix(o.position.z,spot.z,1-Math.exp(-dt*13))
    }
    seatBlend=mix(seatBlend,Number(Boolean(seated)),1-Math.exp(-dt*11))
    const spot=seats[seated]
    const fullTable=spot?.game==='roulette'||spot?.game==='blackjack'
    const narrow=tableNarrow()
    const back=fullTable?tableBack():spot?.game==='slots'?.50:.295
    const lift=fullTable ? .10-narrow*.006 : -.15
    const fov=mix(73,fullTable?78+narrow*12:73,seatBlend)
    if(Math.abs(camera.fov-fov)>.06){
      camera.fov=fov;camera.updateProjectionMatrix()
    }
    const bob=moving&&!reduce&&!height?Math.sin(elapsed*13)*.026:0
    const timeLeft=buzz?buzz.until-Date.now():0
    const intox=timeLeft>0&&!reduce?buzz.level*clamp(timeLeft/4200):0
    const roll=Math.sin(elapsed*2.9)*intox*.018
    const yaw=viewYaw+Math.sin(elapsed*2.2)*intox*.012
    const gesture=gestureAt(player.emote,now)
    const bow=(gesture?.bow??0)*(reduce?.56:1)
    const pitch=viewPitch+Math.cos(elapsed*1.8)*intox*.012-bow*.53
    const shift=fullTable?(stations[spot.game].x-spot.x)*.13:0
    camera.position.set(o.position.x+shift*seatBlend+Math.sin(yaw)*bow*.14,
      1.61+lift*seatBlend+height+bob-bow*.19,
      o.position.z+(spot?.rear||['bar','lounge','buffet'].includes(spot?.game)?-back:back)*seatBlend+Math.cos(yaw)*bow*.14)
    target.set(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch))
    camera.lookAt(target)
    camera.rotateZ(roll)
    onPosition(o.position.x,o.position.z,Math.atan2(Math.sin(viewYaw),Math.cos(viewYaw)),moving,height)
    near=null
    let nearest=.97
    if(!seated){
      for(const [id,spot] of Object.entries(seats)){
        if(id==='lounge-0'&&(!loungeReserved||escort?.path.length)) continue
        const distance=Math.hypot(o.position.x-spot.x,o.position.z-spot.approach)
        if(distance<nearest && (!guideSeat||id===guideSeat) && !Array.from(peers.values()).some(peer=>peer.seat===id)){near=id;nearest=distance}
      }
    }
    if(!seated&&!near){
      if(escort?.path.length) near='lounge-follow'
      else{
        let distance=Infinity
        for(const [index,dancer] of dancers.entries()){
          const gap=Math.hypot(o.position.x-dancer.anchor.x,o.position.z-dancer.anchor.z)
          if(gap<distance&&canTalkTo(index)){near='revue-'+index;distance=gap}
        }
      }
    }
    if(prevNear!==near){onNear(near);prevNear=near}
    if(wheelSpin){
      const t=now-wheelSpin.started
      const pose=roulettePose(reduce?wheelMs:t,wheelSpin.number)
      rotor.rotation.y=pose.rotor+wheelSpin.offset
      const bearing=pose.ball+wheelSpin.offset
      ball.visible=reduce||t>355
      const radius=pose.radius*.745
      ball.position.set(Math.sin(bearing)*radius,.153+(radius-.54)*.59+pose.bounce,Math.cos(bearing)*radius)
      pocketMarker.visible=t>=wheelMs||reduce
      pocketMarker.rotation.y=pockets.indexOf(wheelSpin.number)*tau/pockets.length
      pocketLight.opacity=reduce?.45:.38+Math.sin(elapsed*3.2)*.10
      const push=reduce?0:Math.sin(clamp(t/730)*Math.PI)
      rouletteDealer.arms[1].rotation.set(-push*1.35,push*-.29,push*.27)
      rouletteDealer.torso.rotation.set(push*.21,-push*.24,0)
      const release=reduce?0:Math.sin(clamp((t-205)/530)*Math.PI)
      rouletteDealer.arms[0].rotation.set(-release*1.44,release*.29,-release*.13)
      rouletteDealer.joints[0].elbow.rotation.x=-release*.57
      rouletteDealer.joints[1].elbow.rotation.x=-push*.43
    }
    for(const [machine,spin] of slotSpins){
      const t=reduce?reelMs:now-spin.started
      animatedReels[machine].forEach((band,index)=>{
        const reelSize=symbols.length
        band.rotation.x=-reelStep(t,index,spin.from[index],spin.to[index],reelSize)*tau/reelSize
      })

      if(t>=reelMs) finishClassic(machine,spin,now)
    }
    for(const [machine,{started}] of classicWins){
      const age=now-started, header=slotHeaders[machine]
      if(age>=2400) clearClassicWin(machine)
      else header.material.opacity=reduce?1:.76+Math.sin(age*.012)*.23
    }
    for(const cabinet of slotCabinets.values()){
      const {id,spin,celebration}=cabinet
      if(spin){
        const t=reduce?spin.duration:now-spin.started
        const frame=Math.floor(t/24)
        if(t>=spin.duration){
          cabinet.spin=null
          const result=cabinet.results[id]
          const stake=(result?.payout??0)-(result?.net??0)
          if(!result?.featureComplete&&result?.freeTotal==null&&(result?.awarded||result?.net>=Math.max(200,stake*8)))
            cabinet.celebration={awarded:result.awarded,net:result.net,started:now,frame:-1}
          paintCabinet(reelMs,cabinet)
          updateCabinetHeader(cabinet)
        }else if(frame!==spin.frame){
          spin.frame=frame
          paintCabinet(t,cabinet)
        }
      }else if(celebration){
        const age=now-celebration.started,frame=Math.floor(age/32)
        if(age>=2550){cabinet.celebration=null;paintCabinet(reelMs,cabinet)}
        else if(frame!==celebration.frame){celebration.frame=frame;paintCabinet(reelMs,cabinet)}
      }
    }
    if(sharedClearAt!==null&&now>=sharedClearAt&&clearedSharedRound!==sharedClearRound){
      clearedSharedRound=sharedClearRound
      paintTableCards(true);paintBlackjackStakes(true)
    }
    if(soloClearAt!==null&&now>=soloClearAt&&clearedSoloResult!==soloClearResult){
      clearedSoloResult=soloClearResult
      paintTableCards(true)
    }
    let reach=0, slide=0
    for(let i=clearingCards.length-1;i>=0;i--){
      const {card,started,from,rotation}=clearingCards[i]
      const progress=clamp((now-started)/520), ease=progress*progress*(3-2*progress)
      const arc=Math.sin(progress*Math.PI)
      card.mesh.position.set(mix(from.x,.91,ease),mix(from.y,1.075,ease)+arc*.055,mix(from.z,-.30,ease))
      card.mesh.rotation.set(rotation.x-arc*.12,rotation.y,rotation.z)
      card.mesh.scale.setScalar(1-ease*.65)
      reach=Math.max(reach,arc*.78);slide=Math.max(slide,arc)
      if(progress>=1){bj.remove(card.mesh);card.face.geometry.dispose();clearingCards.splice(i,1)}
    }
    for(let i=clearingStakes.length-1;i>=0;i--){
      const {stake,started,from}=clearingStakes[i]
      const p=clamp((now-started)/430), ease=p*p*(3-2*p)
      stake.group.position.set(mix(from.x,.91,ease),from.y+Math.sin(p*Math.PI)*.07,mix(from.z,-.30,ease))
      stake.group.scale.setScalar(1-ease*.8)
      if(p>=1){bj.remove(stake.group);clearingStakes.splice(i,1)}
    }
    for(const stake of sharedStakes.values()){
      if(!stake.group.visible&&now>=stake.revealAt) stake.group.visible=true
    }
    tableCards.forEach(card=>{
      const age=now-card.started
      card.mesh.visible=reduce||age>=0
      if(!card.mesh.visible) return
      const progress=reduce?1:clamp(age/435)
      const travel=1-(1-progress)**2.4
      const arc=Math.sin(progress*Math.PI)
      reach=Math.max(reach,Math.sin(Math.PI*clamp(age/285)))
      slide=Math.max(slide,arc)
      const targetX=mix(.91,card.x,travel), targetZ=mix(-.30,card.z,travel)
      const smooth=reduce||progress<1?1:1-Math.exp(-dt*17)
      card.mesh.position.set(mix(card.mesh.position.x,targetX,smooth),mix(1.075,.982,travel)+arc*.055,mix(card.mesh.position.z,targetZ,smooth))
      card.mesh.rotation.set(-Math.PI/2+arc*.12,arc*.10,mix(.22,card.angle,travel))
      if(card.flip){
        const flip=reduce?1:clamp((now-card.flip)/440)
        card.pivot.rotation.y=Math.PI*(1-flip*flip*(3-2*flip))
        card.mesh.position.y+=Math.sin(flip*Math.PI)*.084
        if(flip>=.5) card.face.material=cardFace(card.number)
        if(flip>=1) card.flip=null
        reach=Math.max(reach,Math.sin(flip*Math.PI)*.42)
      }
    })
    blackjackDealer.arms[0].rotation.set(-reach*1.05,-slide*.31,slide*.22)
    blackjackDealer.joints[0].elbow.rotation.x=-reach*.76
    blackjackDealer.torso.rotation.set(reach*.29,-slide*.18,0)
    const sip=reduce?0:Math.sin(clamp((now-servedAt)/760)*Math.PI)
    bartender.arms[1].rotation.x=-sip*1.56
    bartender.joints[1].elbow.rotation.x=-sip*.49
    bartender.torso.rotation.x=sip*.17
    actors.expression(blackjackDealer,now,slide*.19,seated?.startsWith('blackjack')?clamp((o.position.x-6.23)*.13,-.25,.25):0)
    actors.expression(rouletteDealer,now,wheelSpin&&now-wheelSpin.started<wheelMs ? .16 : 0,.08)
    actors.expression(buffetHost,now,.02,clamp((o.position.x-buffetLayout.x)*.15,-.28,.28))
    actors.expression(bartender,now,sip*.20,seated?.startsWith('bar')?clamp((barLayout.x-o.position.x)*.17,-.27,.27):0)
    for(const record of wagerMeshes.values()){
      const t=reduce?1:clamp((now-record.at)/170)
      record.o.position.set(mix(record.originX,record.x,t),record.y+Math.sin(t*Math.PI)*.074,mix(record.originZ,record.z,t))
    }
    for(const {el,pos} of tags){
      if(seated) el.hidden=true
      else project(el,pos)
    }
    for(const peer of peers.values()){
      const p=peer.o.position
      const seat=seats[peer.seat]
      const gait=!seat && peer.moving && now-peer.received<760
      const prediction=gait?Math.min((now-peer.received)/1000,.105):0
      const px=seat?.x??clamp(peer.x+peer.vx*prediction,-10.56,10.56)
      const pz=seat?.z??clamp(peer.z+peer.vz*prediction,-6.05,7.25)
      const py=seat||now-peer.received>900?0:peer.jump??0
      if(Math.hypot(px-p.x,pz-p.z)>5) p.set(peer.x,py,peer.z)
      const follow=1-Math.exp(-dt*23)
      p.x=mix(p.x,px,follow);p.z=mix(p.z,pz,follow)
      p.y=mix(p.y,py,1-Math.exp(-dt*24))
      peer.sitting=mix(peer.sitting,Number(Boolean(seat)),1-Math.exp(-dt*11))
      peer.circle.visible=!seat
      const gesture=articulated(peer,gait,seat?(seat.rear||['bar','lounge','buffet'].includes(seat.game)?0:Math.PI):peer.heading,dt,peer.sitting)
      actors.expression(peer,now)
      const label=gesture?peer.name+' '+gesture:peer.name
      if(peer.el.textContent!==label) peer.el.textContent=label
      peer.el.classList.toggle('has-emote',Boolean(gesture))
      if(seated && seat?.game!==seats[seated].game && Math.hypot(p.x-o.position.x,p.z-o.position.z)>4) peer.el.hidden=true
      else project(peer.el,signal.set(p.x,p.y+peer.human.height+.14-peer.sitting*.18,p.z))
    }
    if(tableTop){articulated(player,false,Math.PI,dt,seatBlend);actors.expression(player,now)}
    let interaction=null
    if(controlTouch&&seats[seated]?.game==='slots'){
      const {lever,point,face,started,buttonPieces}=controlTouch
      const age=now-started
      const press=reducedTouch(age)
      if(lever) lever.rotation.x=press*1.08
      for(const [piece,z] of buttonPieces) piece.position.z=z-press*.016
      if(controlTouch.dispatch&&age>=pressContact){
        const dispatch=controlTouch.dispatch
        controlTouch.dispatch=null
        dispatch()
      }
      if(age<touchEnd){
        const contact=lever?lever.userData.knob.getWorldPosition(signal):face?face.getWorldPosition(signal):point
        interaction={age,point:contact,lever:Boolean(lever)}
      }else clearSlotTouch()
    }
    actors.firstPerson(gesture,tableTop,interaction)
    const view=activeCamera()
    view.updateMatrixWorld()
    cameraFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse))
    dancers.forEach(({figure,pole,label,anchor},index)=>{
      if(index===loungeVisit?.index) label.hidden=true
      else if(index!==escort?.index){
        dancerBounds.center.set(pole.x,1.08,pole.z)
        figure.o.visible=!avatarPreview&&cameraFrustum.intersectsSphere(dancerBounds)
        if(!figure.o.visible){label.hidden=true;return}
        figure.body.rotation.y=0;figure.gait=null
        actors.dance(figure,(now-revueStarted)/1000,pole,revueFloor,index,poleRadius)
        if(canTalkTo(index)) project(label,anchor)
        else label.hidden=true
      }else label.hidden=true
    })
    if(escort) advanceEscort(dt)
    else routeMarker.hidden=true
    if(loungeVisit){
      const seconds=Math.max(0,now-loungeVisit.started)/1000
      const {figure}=dancers[loungeVisit.index]
      figure.o.visible=seconds*1000<loungeVisit.duration
      if(figure.o.visible){
        const walkIn=loungeVisit.entry?1.12:0
        const age=Math.max(0,seconds-walkIn)
        const poleTime=loungeVisit.offer==='company'?Math.min(age,8):age
        if(seconds<walkIn){
          const {entry}=loungeVisit
          if(!loungeVisit.destination){
            const entryYaw=figure.o.rotation.y+figure.body.rotation.y
            figure.body.rotation.y=0
            actors.dance(figure,0,loungePole,revueFloor,loungeVisit.index,poleRadius,false)
            loungeVisit.destination=figure.o.position.clone()
            figure.o.position.copy(entry)
            figure.o.rotation.y=0
            figure.body.rotation.y=entryYaw
            figure.gait=null
          }
          const end=loungeVisit.destination
          const progress=seconds/walkIn
          const stride=progress*progress*(3-2*progress)
          const facing=Math.atan2(end.x-entry.x,end.z-entry.z)
          figure.o.position.copy(entry).lerp(end,stride)
          articulated(figure,progress>.06&&progress<.88,facing,dt)
          actors.expression(figure,now)
        }else{
          figure.body.rotation.y=0
          actors.dance(figure,poleTime,loungePole,revueFloor,loungeVisit.index,poleRadius,age<=8||loungeVisit.offer==='dance')
          if(loungeVisit.offer==='company'&&age>8) actors.privateDance(figure,age-8,loungePole,revueFloor)
        }
      }
    }
    if(avatarPreview){
      const orbit=reduce?.37:.56+Math.sin(now*.0014)*.43
      const zoom=Math.max(2.78,1.68/previewCamera.aspect)
      previewCamera.position.set(Math.sin(orbit)*zoom,1.13,Math.cos(orbit)*zoom)
      previewCamera.lookAt(0,.92,0)
      actors.pose(previewModel,null,false,0,0)
      actors.expression(previewModel,now,.015,-.09)
      renderer.render(studio,previewCamera)
    }else renderer.render(scene,activeCamera())
    if(qaPanel){
      const timestamp=performance.now()
      const delay=timestamp-qaPrevious
      qaPrevious=timestamp
      if(delay>0&&delay<1000) frameTimes.push(delay)
      if(timestamp-qaStarted>=5000&&frameTimes.length){
        const sorted=frameTimes.slice().sort((a,b)=>a-b)
        const sum=frameTimes.reduce((a,b)=>a+b,0)
        const p95=sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]
        qaPanel.textContent=`${(1000*frameTimes.length/sum).toFixed(1)} FPS · P95 ${p95.toFixed(1)} ms\n${renderer.info.render.calls} Drawcalls · ${renderer.info.render.triangles.toLocaleString('de-DE')} Tri.\n${renderer.domElement.width}×${renderer.domElement.height} px`
        qaStarted=timestamp;frameTimes=[]
      }
    }

  })
  function walkToStation(game,chair){
    if(seated||escort) return false
    const requested=seats[chair]
    const kind=game==='slots'?requested?.cabinet??'classic':null
    const free=Object.entries(seats).filter(([id,spot])=>spot.game===game&&
      (kind?spot.cabinet===kind:!chair||id===chair)&&!Array.from(peers.values()).some(peer=>peer.seat===id))
    if(!free.length) return false
    const {x,z}=player.o.position
    free.sort(([a,first],[b,second])=>Number(b===chair)-Number(a===chair)||
      Math.hypot(first.x-x,first.approach-z)-Math.hypot(second.x-x,second.approach-z))
    const [id,spot]=(game==='buffet'&&free.find(([id])=>id==='buffet-1'))||free[0]
    revueLook=null
    guideSeat=id;guideExact=Boolean(chair&&!kind)
    near=null;prevNear=null;onNear(null)
    const approach=new T.Vector3(spot.x,0,spot.approach)
    const aisleZ=['bar','buffet'].includes(game)?Math.min(spot.approach,3.9):2.1
    if(game==='slots'&&(spot.z<-2||z<-2.9)){
      const aisleX=-3.05
      route=[new T.Vector3(aisleX,0,z<-2.9?z:2.1),new T.Vector3(aisleX,0,spot.approach),approach]
    }else{
      const exit=z<-2.9&&x<-3?[new T.Vector3(-3.05,0,z),new T.Vector3(-3.05,0,2.1)]:[]
      route=z<1.6?(exit.length?[...exit,new T.Vector3(spot.x,0,aisleZ),approach]:[new T.Vector3(x,0,2.1),new T.Vector3(spot.x,0,aisleZ),approach]):[approach]
    }
    destination=route.shift()
    return true
  }
  function walkToRevue(){
    if(seated||escort) return false
    const p=player.o.position
    const approach=new T.Vector3(5.22,0,4.72)
    revueLook=revue.position
    route=p.z<1.6?[new T.Vector3(p.x,0,1.7),new T.Vector3(5.22,0,1.7),approach]:[approach]
    destination=route.shift()
    return true
  }
  function startEscort(index){
    if(!dancers[index]||seated||escort) return false
    revueLook=null
    const {figure,pole}=dancers[index]
    // A resumed booking starts at the entrance if the guest already reached it.
    const p=player.o.position
    const inside=p.x>8.66&&p.z>=loungeLayout.entrance
    escort={index,path:inside?[new T.Vector3(hostSeat.x,0,hostSeat.z+.42)]:escortPath(index),
      facing:inside?0:figure.o.rotation.y,follow:true}
    if(inside) figure.o.position.set(p.x,0,Math.min(p.z+.55,hostSeat.z+.42))
    else if(Math.hypot(p.x-pole.x,p.z-pole.z)>2.7) escort.follow=false
    figure.o.rotation.y=0
    figure.gait=null
    destination=null;route=[];guideSeat=null
    return true
  }
  return {
    lockLook,
    releaseLook,
    canTalkTo,
    walkToRevue,
    startEscort,
    followEscort(){
      if(escort) escort.follow=true
    },
    reserveLounge(visit){
      loungeReserved=visit
      if(!visit) escort=null
    },
    toggleTableView(){
      if(!['roulette','blackjack'].includes(seats[seated]?.game)) return
      keys.clear();stopDrag()
      if(document.pointerLockElement===canvas) document.exitPointerLock()
      tableTop=!tableTop
      for(const fixture of chandeliers) fixture.visible=!tableTop
      if(tableTop) aimOverhead()
      onView(tableTop)
    },
    previewAvatar(enabled){avatarPreview=Boolean(enabled)&&seats[seated]?.game==='buffet'},
    setBodyShape(value){
      player.human.setBody(value)
      previewModel.human.setBody(value)
      actors.setBody(value)
    },
    setBuzz(effect){buzz=effect},
    setLounge(visit,offset){
      if(!visit){loungeVisit=null;return}
      if(loungeVisit?.booking===visit.started) return
      const index=visit.dancer??0
      const entry=escort?.index===index?dancers[index].figure.o.position.clone():null
      escort=null
      loungeVisit={index,entry,booking:visit.started,offer:visit.offer,duration:visit.until-visit.started,
        started:performance.now()-Math.max(0,Date.now()+offset-visit.started)}
    },
    serveDrink(){servedAt=performance.now()},
    setChip(value){
      chipSelection=value
      for(const {options} of trays.values()) for(const [bet,{rim}] of options) rim.visible=bet===value
    },
    setTableFunds(chair,funds){
      const entry=trays.get(chair)
      if(!entry||entry.funds===funds) return
      entry.funds=funds
      for(const [value,{stack,hit}] of entry.options){
        stack.visible=value<=funds
        hit.userData.enabled=stack.visible
      }
    },
    blackjackChip(value){
      if(blackjackStake){bj.remove(blackjackStake);blackjackStake=null}
      if(!value||!seated?.startsWith('blackjack')) return
      blackjackStake=group(bj,(Number(seated.at(-1))-1)*1.12+.21,.984,.634)
      for(let layer=0;layer<3;layer++) chip(blackjackStake,value,0,layer*.019,0,.071,layer===2)
    },
    rouletteChips(bets){
      const visible=new Map()
      for(const entry of bets){
        const stack=visible.get(entry.choice)??[]
        if(stack.length===5) stack.shift()
        stack.push(entry)
        visible.set(entry.choice,stack)
      }
      const groups=Array.from(visible.values()).flatMap(stack=>stack.map((entry,count)=>({...entry,count})))
      for(const [index,entry] of groups.entries()){
        const {choice,bet,count}=entry, target=fieldPositions[choice]
        if(!target) continue
        const current=wagerMeshes.get(index)
        if(current?.choice===choice&&current.bet===bet) continue
        if(current) grid.remove(current.o)
        const o=group(grid,0,.039,0)
        chip(o,bet,0,0,0,.058)
        const origin=seats[seated]
        wagerMeshes.set(index,{o,choice,bet,at:performance.now(),
          x:target.x+(count%2)*.016,z:target.z+count%3*.009,y:.044+count*.02,
          originX:(origin?.x??0)-grid.position.x,originZ:1.0})
      }
      for(const [key,record] of wagerMeshes) if(key>=groups.length){grid.remove(record.o);wagerMeshes.delete(key)}
    },
    walkToStation,
    setSeat(id){
      if(seated&&seated!==id){
        const previousCabinet=slotCabinets.get(seated)
        if(previousCabinet){previousCabinet.creditValue=null;updateCabinetHeader(previousCabinet)}
      }
      if(seated&&!id){
        const spot=seats[seated]
        if(spot.game==='roulette') this.rouletteChips([])
        player.o.position.set(spot.x,0,spot.approach)
      }
      if(blackjackStake&&!id){bj.remove(blackjackStake);blackjackStake=null}
      clearSlotTouch()
      seated=id
      avatarPreview=false
      tableTop=false
      for(const fixture of chandeliers) fixture.visible=true
      onView(false)
      stopDrag()
      if(id) releaseLook()
      onLook(false,Boolean(id))
      near=null;prevNear=null;onNear(null)
      for(const [chair,{tray}] of trays) tray.visible=chair===id
      paintTableCards()
      paintBlackjackStakes()
      if(id) orientSeat()
      destination=null;route=[];guideSeat=null;keys.clear()
    },
    setIdentity(person,groupCode,spawn=false){
      ownPlayerId=person?.id??null
      if(spawn && groupCode && person){
        const lane=parseInt(person.id.slice(0,6),16)%9
        player.o.position.set((lane-4)*.69,0,4.15+((lane%3)*.65))
      }
    },
    spinWheel(number,age=0){wheelSpin={number,offset:rotor.rotation.y%tau,started:performance.now()-age}},
    setCabinet(id,mode,result=null){
      const cabinet=slotCabinets.get(seated)
      if(!cabinet) return
      if(result?.variant===id&&result.stops&&!cabinet.spin){
        cabinet.stops[id]=result.stops
        cabinet.results[id]=result
      }
      cabinet.creditValue=cabinetCredit
      cabinetView(cabinet,id,mode)
    },
    setCabinetCredit(value){
      if(value===cabinetCredit) return
      cabinetCredit=value
      const cabinet=slotCabinets.get(seated)
      if(cabinet){cabinet.creditValue=value;updateCabinetHeader(cabinet)}
    },
    setSlotControls(chair,value,canReset){
      const controls=slotControls[Number(chair.at(-1))]
      if(!controls) return
      const {kind,mode}=slotCabinets.get(chair)??{}
      const label=mode==='info'?'MEHR':mode==='details'?'GEWINNE':canReset?'NEUSTART':'START'
      const ratio=kind==='select'?.225/.083:.295/.083
      controls.start.material=cabinetInk([label],'#d4ffcf',ratio)
      if(controls.bet&&kind!=='clover') controls.bet.material=cabinetInk([chipFormat.format(value)+' CHIPS'],'#ffdeb4',ratio)
    },
    setCabinetBet(value,free,bonus){
      const cabinet=slotCabinets.get(seated)
      if(!cabinet) return
      if(cabinet.kind==='clover'){
        const result=cabinet.results.clover
        const held=Object.values(bonus?.values??{}).reduce((sum,value)=>sum+value,0)
        const label=cabinet.spin?'WALZEN DREHEN':free?`LOCK & WIN · ${free} RESPINS · ${chipFormat.format(held)} CHIPS`:
          result&&!result.featureComplete?`AUSZAHLUNG ${chipFormat.format(result.payout)} CHIPS`:'LOCK & WIN'
        cabinet.cloverStatus.material=cabinetInk([label],'#a5edb5',1.02/.083)
        slotControls[Number(seated.at(-1))].bet.material=cabinetInk([free?`${free} RESPINS`:chipFormat.format(value)+' CHIPS'],'#ffdeb4',.295/.083)
        return
      }
      cabinet.bonus=bonus
      cabinet.bet.material=cabinetInk([free?`${bonus?.remaining??free} FREI`:chipFormat.format(value)+' CHIPS'],'#f5dba7',2.71)
      if(free!==cabinet.free){
        cabinet.free=free
        updateCabinetHeader(cabinet)
      }
    },
    spinSlots(result,chair=seated,age=0){
      const machine=Number(chair?.slice(-1)??1)
      if(result.variant&&result.stops){
        animateCabinet(result,chair,age)
      }else if(animatedReels[machine]?.length){
        const to=result.reels.map(symbol=>symbols.indexOf(symbol))
        clearClassicWin(machine)
        slotSpins.set(machine,{from:slotStops[machine],to,started:performance.now()-age,result})
        slotStops[machine]=to
      }
    },
    showSharedBlackjack(table,enabled,serverTime,bankroll){
      if(!reduce&&sharedBJ?.phase==='settled'&&table?.phase==='betting'&&table.id!==sharedBJ.id){
        blackjackChipRevealAt=performance.now()+430
      }
      sharedBJMode=enabled
      sharedBJ=table
      const settled=table?.phase==='settled'?table.id:null
      if(settled!==sharedClearRound){
        sharedClearRound=settled
        sharedClearAt=settled===null?null:performance.now()+2000
        clearedSharedRound=null
      }
      if(enabled){
        const own=table?.players.find(person=>person.seat===seated)
        const canDeal=!table||table.phase==='betting'&&table.endsAt>serverTime||table.phase==='settled'
        blackjackControls(canDeal,table?.phase==='turn'&&table.turn===own?.id,own,bankroll)
      }
      if(enabled&&blackjackStake){bj.remove(blackjackStake);blackjackStake=null}
      paintTableCards()
      paintBlackjackStakes()
    },
    showBlackjack(hand,last){
      const detail=last?.game==='blackjack'?last:null
      const resultId=detail?.at??null
      const newDeal=!liveHand&&(Boolean(hand)||resultId!==null&&resultId!==lastSoloResult)
      if(hand){
        soloClearResult=null;soloClearAt=null;clearedSoloResult=null
      }else if(resultId!==null&&resultId!==soloClearResult){
        soloClearResult=resultId;soloClearAt=performance.now()+2000;clearedSoloResult=null
      }
      if(newDeal) for(const [key,card] of tableCards) removeCard(key,card)
      liveHand=Boolean(hand)
      lastSoloResult=resultId
      blackjackControls(false,Boolean(hand))
      blackjackView=hand?[hand.player,[...hand.dealer,null]]:[detail?.player??[],detail?.dealer??[]]
      paintTableCards()
    },
    playEmote(gesture){acceptEmote(player,gesture)},
    relayPeers(samples){
      const now=performance.now()
      for(const sample of samples){
        const peer=peers.get(sample.id)
        if(!peer||sample.at<=(peer.motionAt??0)||now-(peer.rtcAt??-Infinity)<450) continue
        peer.motionAt=sample.at
        move(peer,{...sample,moving:Boolean(sample.moving)},now)
      }
    },
    movePeer(id,position){
      const peer=peers.get(id)
      if(!peer) return
      peer.rtcAt=performance.now()
      move(peer,position,peer.rtcAt)
      acceptEmote(peer,position.emote)
    },
    updatePeers(players){
      let cardsChanged=false
      let chairsChanged=false
      const active=new Set(players.map(p=>p.id))
      for(const [id,peer] of peers) if(!active.has(id)){
        if(peer.seat?.startsWith('blackjack')) chairsChanged=true
        scene.remove(peer.o);peer.human.dispose();peer.el.remove();peers.delete(id)
        if(peer.cards?.length) cardsChanged=true
      }
      for(const p of players){
        if(!peers.has(p.id)){
          const palette=[0x389e95,0x5c628e,0x9a683f,0x5b8b51,0x984d62]
          const color=palette[parseInt(p.id.slice(0,6),16)%palette.length]
          const character=avatar(p.x,p.z,color,true)
          const el=document.createElement('span');el.className='world-tag avatar-tag';overlay.append(el)
          peers.set(p.id,{...character,el,heading:p.heading||0,sitting:0})
        }
        const peer=peers.get(p.id)
        const now=performance.now()
        if(p.at>(peer.motionAt??0)&&now-(peer.rtcAt??-Infinity)>450){
          peer.motionAt=p.at
          move(peer,{...p,moving:Boolean(p.moving)},now)
        }
        const cardsKey=JSON.stringify(p.cards??[])
        if(peer.cardsKey!==cardsKey||peer.seat!==p.seat){
          cardsChanged=true
          peer.cardsKey=cardsKey;peer.cards=p.cards
        }
        if(p.slotResult&&p.slotResult.at!==peer.slotAt){
          if(p.seat!==seated&&seats[p.seat]?.game==='slots') this.spinSlots(p.slotResult,p.seat,p.slotResult.age)
          peer.slotAt=p.slotResult.at
        }
        peer.human.setBody(clamp(Number(p.body)||0))
        peer.name=p.name;peer.seat=p.seat;peer.at=p.at
        acceptEmote(peer,p.emote)
      }
      if(cardsChanged||chairsChanged){paintTableCards();paintBlackjackStakes()}
      if(guideSeat&&!seated&&players.some(p=>p.seat===guideSeat)){
        const station=seats[guideSeat].game
        if(guideExact||!walkToStation(station,station==='slots'?guideSeat:undefined)){
          guideSeat=null;destination=null;route=[]
          near=null;prevNear=null;onNear(null)
        }
      }
    }
  }

}

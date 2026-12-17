import * as T from '/three.module.min.js'
import {symbols,pockets,redNumbers,roulettePose,reelStep,cardRanks,cardSuits,reelMs,wheelMs,tau,clamp,mix,seats,denominations,feltFields,cabinetGames,cabinetStep,cabinetSymbol,defaultCabinetGame,gestureDuration,emotes,validEmote,smokePuffs} from '/effects.mjs'

export const stations={
  slots:{name:'Slots', x:-6.15,z:-2.3, label:2.72,color:'#f498c9'},
  roulette:{name:'Roulette',x:0,z:-3.85,label:1.9,color:'#f0bf78'},
  blackjack:{name:'Blackjack',x:6.25,z:-2.1,label:2.22,color:'#8ee4be'},
  bar:{name:'Bar',x:-7.65,z:4.71,label:2.32,color:'#e9a978'}
}
export function createWorld(mount,overlay,{onNear,onOpen,onSeatKey,onTableAction,onLook,onView,onSmoke,onPosition}) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.65))
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.3
  renderer.outputColorSpace=T.SRGBColorSpace
  mount.append(renderer.domElement)
  const scene=new T.Scene()
  scene.fog=new T.FogExp2(0x191129,.012)
  const camera=new T.PerspectiveCamera(73,1,.035,72)
  const overhead=new T.OrthographicCamera(-3,3,2,-2,.035,32)
  overhead.up.set(0,0,-1)
  let tableTop=false
  const target=new T.Vector3()
  const mouse=new T.Vector2(), ray=new T.Raycaster()
  const keys=new Set(), peers=new Map(), tags=[], clock=new T.Clock()
  const clickable=[], tableActions=[]
  let destination=null, route=[], near=null, prevNear=null, seated=null, seatBlend=0, guideSeat=null, guideExact=false
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
  const signal=new T.Vector3()
  let wheelSpin=null
  let viewYaw=Math.PI, viewPitch=-.045, buzz=null
  let jumpStarted=null
  const jumpMs=650
  const jumpHeight=.78
  let pointerStart=null, dragged=false
  const touch=matchMedia('(pointer: coarse)')
  const wagerMeshes=new Map(), trays=new Map()
  let chipSelection=25
  const clickMat=new T.MeshBasicMaterial({visible:false})
  const slotSpins=new Map(), slotStops=Array.from({length:3},()=>[2,1,0])
  let cabinetSpin=null, blackjackStake=null
  let cabinetGame=defaultCabinetGame, cabinetMode='game'
  const cabinetStops=Object.fromEntries(Object.keys(cabinetGames).map(id=>[id,[0,1,2,3,4]]))
  const cabinetResults={}, cabinetPrints=new Map(), cabinetTiles=[]
  const cabinet={game:null,menu:null,info:null,header:null,frame:null,bet:null}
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
  const felt=mat(0x275550,.04,.86,0x17603c,.11)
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
  const hemi=new T.HemisphereLight(0xffd5ec,0x524460,2.1)
  const key=new T.DirectionalLight(0xffd4bd,2.75);key.position.set(-4,12,9)
  const edge=new T.DirectionalLight(0xc385ff,1.55);edge.position.set(7,6,-6)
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
  const slotStage=platform(-6.15,-2.53,3.02,1.78,aubergine)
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
  const animatedReels=Array.from({length:3},()=>[])
  const symbolArt=symbols.map(letter=>new T.MeshBasicMaterial({
    map:textTexture(letter,'','#85254b'),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  }))
  for(let i=-1;i<=1;i++){
    const s=group(slotStage,i*1.72,.18,-.34+Math.abs(i)*.27)
    s.rotation.y=i*-.10
    box(s,1.36,.1,.76,0,.052,0,brass)
    box(s,1.19,.79,.64,0,.48,-.02,black)
    box(s,1.19,1.03,.69,0,1.38,-.045,base)
    box(s,1.25,.4,.68,0,2.07,-.04,purple)
    box(s,1.15,.31,.052,0,2.05,.319,aubergine)
    const secretMachine=i===1
    if(secretMachine) cabinet.header=sign(s,'STERNENGRUFT','SLOT CLUB','#ffd88a',0,2.056,.351,1.08,.334)
    else sign(s,'ROYALE','SLOTS','#ffb4db',0,2.056,.351,1.08,.334)
    box(s,1.08,.61,.09,0,1.51,.338,gold)
    box(s,1.0,.51,.1,0,1.51,.388,aubergine)
    if(!secretMachine){
      actionBox(s,'slots','spin',0,1.23,.38,1.56,1.32,.81).userData.chair='slots-'+(i+1)
    }
    for(const side of [-.57,.57]){
      box(s,.028,1.36,.028,side,1.57,.324,magenta)
      box(s,.05,.62,.05,side,.51,.31,brass)
    }
    box(s,1.04,.11,.43,0,.98,.31,purple)
    box(s,.92,.035,.23,0,1.05,.36,brass)
    if(secretMachine){
      cabinet.frame=box(s,1.09,.633,.041,0,1.51,.407,teal.clone())
      cabinet.game=group(s,0,0,0)
      cabinet.menu=group(s,0,0,0)
      cabinet.info=group(s,0,0,0)
      for(let lane=0;lane<5;lane++){
        const cells=[]
        for(let row=0;row<3;row++){
          const cell=group(cabinet.game,(lane-2)*.204,1.51+(1-row)*.161,.437)
          const base=box(cell,.184,.146,.039,0,0,0,black.clone())
          const symbol=mesh(cell,new T.PlaneGeometry(.315,.18),new T.MeshBasicMaterial({transparent:true,depthWrite:false}),0,-.013,.024)
          cells.push({base,symbol})
        }
        cabinetTiles.push(cells)
      }
      Object.entries(cabinetGames).forEach(([id,game],index)=>{
        const y=1.69-index*.181
        const base=mat(game.backdrop,.18,.52)
        box(cabinet.menu,1.014,.158,.066,0,y,.453,base)
        box(cabinet.menu,.016,.143,.027,-.491,y,.500,glow(game.tone))
        const banner=cabinetPanel(cabinet.menu,1.0,.144,0,y,.491,[game.mark+'    '+game.title,game.label],game.tone)
        banner.renderOrder=3
        Object.assign(actionBox(s,'slots','variant:'+id,0,y,.496,1.02,.16,.056).userData,{chair:'slots-2',mode:'menu'})
      })
      box(cabinet.info,1.04,.555,.057,0,1.51,.455,base)
      cabinet.rulePanel=cabinetPanel(cabinet.info,1.02,.535,0,1.51,.49,['GEWINNTABELLE'],'#ffd78e')
      for(const [index,[action,label]] of Object.entries([['games','SPIELE'],['help','INFO'],['bet-next','25 CHIPS'],['spin','START']])){
        const x=(+index-1.5)*.251
        box(s,.231,.094,.048,x,1.132,.456,action==='spin'?teal:purple)
        const button=cabinetPanel(s,.225,.083,x,1.134,.484,[label],action==='spin'?'#d4ffcf':'#f5dba7')
        if(action==='bet-next') cabinet.bet=button
        actionBox(s,'slots',action,x,1.132,.487,.236,.103,.071).userData.chair='slots-2'
      }
      actionBox(s,'slots','spin',.72,1.16,.22,.21,.53,.27).userData.chair='slots-2'
    }
    for(let j=-1;j<=1 && !secretMachine;j++){
      const band=group(s,j*.321,1.51,.43)
      for(let k=0;k<symbols.length;k++){
        const a=k*tau/symbols.length
        const tile=group(band,0,-Math.sin(a)*.172,Math.cos(a)*.172)
        tile.rotation.x=a
        box(tile,.28,.165,.018,0,0,0,white)
        mesh(tile,new T.PlaneGeometry(.61,.195),symbolArt[k],0,0,.01)
      }
      band.rotation.x=-slotStops[i+1][j+1]*tau/symbols.length
      animatedReels[i+1].push(band)
      box(s,.11,.025,.072,j*.223,1.079,.407,j===1?magenta:amber)
    }
    cyl(s,.024,.024,.37,.681,1.074,.12,pale,10).rotation.z=-.42
    sphere(s,.072,.756,1.25,.12,magenta)
    seat(slotStage,i*1.72,1.03,aubergine)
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
  const moneyMaterials=[white,rouletteRed,teal,black,mat(0xaf68a0,.25,.5)]
  const chipFace=mat(0x21172d,.06,.65)
  function chip(p,value,x,y,z,size=.077,face=true){
    const material=moneyMaterials[denominations.indexOf(value)]??pale
    cyl(p,size,size,.019,x,y,z,material,24)
    if(face){
      cyl(p,size*.81,size*.81,.003,x,y+.010,z,chipFace,26)
      tor(p,size*.84,.004,x,y+.011,z,pale)
      flatLabel(p,String(value),size*1.52,size*1.42,x,y+.012,z,'#fff2d6')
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
  function paintCabinet(t){
    const spec=cabinetGames[cabinetGame]
    const result=cabinetResults[cabinetGame]
    const idle=!cabinetSpin||t>=reelMs
    const winning=new Set(idle?result?.wins?.flatMap(w=>w.cells)??[]:[])
    for(const [lane,tiles] of cabinetTiles.entries()){
      const step=cabinetSpin?cabinetStep(t,lane,cabinetSpin.from[lane],cabinetSpin.to[lane],spec.symbols.length):cabinetStops[cabinetGame][lane]
      for(const [row,{base,symbol}] of tiles.entries()){
        const highlighted=winning.has(row*5+lane)
        symbol.material=engraving(cabinetSymbol(cabinetGame,lane,Math.round(step),row),highlighted?'#fff5b8':spec.tone)
        symbol.position.y=-.011+(step-Math.round(step))*.10
        base.material.color.set(highlighted?'#755330':spec.backdrop)
        base.material.emissive.set(highlighted?'#472305':'#080619')
        base.material.emissiveIntensity=highlighted?.73:.17
      }
    }
  }
  function cabinetView(id,mode){
    if(cabinetGame!==id) cabinetSpin=null
    cabinetGame=id;cabinetMode=mode
    const spec=cabinetGames[id]
    cabinet.game.visible=mode==='game'
    cabinet.menu.visible=mode==='menu'
    cabinet.info.visible=mode==='info'
    cabinet.frame.material.color.set(spec.tone)
    cabinet.header.material=cabinetInk([mode==='menu'?'SLOT CLUB':spec.title,mode==='menu'?'SPIEL WÄHLEN':spec.label],spec.tone,3.2)
    if(mode==='info') cabinet.rulePanel.material=cabinetInk(['GEWINNTABELLE',...spec.rules],spec.tone,1.91)
    paintCabinet(reelMs)
  }
  function animateCabinet(result,age){
    const id=result.variant
    if(!Object.hasOwn(cabinetGames,id)||!result.stops) return
    cabinetView(id,'game')
    cabinetSpin={from:cabinetStops[id],to:result.stops,started:performance.now()-age}
    cabinetStops[id]=result.stops
    cabinetResults[id]=result
  }
  const rouletteStage=platform(0,-3.7,2.88,1.96,base)
  const rouletteTable=group(rouletteStage,0,.18,0)
  for(const x of [-1.22,1.22]) cyl(rouletteTable,.13,.22,.69,x,.38,0,brass)
  const rt=cyl(rouletteTable,2.12,2.09,.22,0,.79,0,black);rt.scale.z=.53
  const rtrim=cyl(rouletteTable,2.14,2.14,.049,0,.901,0,pale);rtrim.scale.z=.54
  const rfelt=cyl(rouletteTable,2.05,2.05,.025,0,.928,0,felt);rfelt.scale.z=.514
  const wheel=group(rouletteTable,-1.03,.95,.03)
  cyl(wheel,.76,.66,.15,0,.065,0,brass)
  cyl(wheel,.70,.70,.03,0,.145,0,black)
  tor(wheel,.711,.027,0,.16,0,pale)
  tor(wheel,.68,.013,0,.185,0,brass)
  tor(wheel,.404,.013,0,.183,0,pale)
  const rotor=group(wheel,0,.16,0)
  for(let i=0;i<37;i++){
    const a=i/37*Math.PI*2
    const number=pockets[i]
    const tile=box(rotor,.074,.019,.20,Math.sin(a)*.56,0,Math.cos(a)*.56,number===0?teal:redNumbers.has(number)?rouletteRed:black)
    tile.rotation.y=a
    const text=flatLabel(rotor,String(number),.067,.095,Math.sin(a)*.598,.012,Math.cos(a)*.598)
    text.rotation.z=-a
    const divider=(i+.5)*tau/37
    box(rotor,.011,.029,.193,Math.sin(divider)*.56,.014,Math.cos(divider)*.56,brass).rotation.y=divider
  }
  cyl(wheel,.265,.4,.11,0,.186,0,gold)
  cyl(wheel,.027,.052,.28,0,.29,0,pale)
  sphere(wheel,.054,0,.443,0,amber)
  const ball=sphere(wheel,.04,0,.218,.545,white)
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
  const rouletteOpen=group(rouletteTable,-1.03,1.08,.03)
  actionBox(rouletteOpen,'roulette','spin',0,.19,0,1.46,.36,1.43)
  for(const x of [-1.18,0,1.18]) seat(rouletteStage,x,1.27,purple)
  const bjStage=platform(6.23,-2.0,2.85,1.97,base)
  const bj=group(bjStage,0,.18,0)
  for(const x of [-1.2,1.2]) cyl(bj,.125,.23,.66,x,.39,-.06,brass)
  const btable=cyl(bj,2.05,2.0,.25,0,.77,0,black);btable.scale.z=.59
  const btrim=cyl(bj,2.08,2.08,.047,0,.905,0,pale);btrim.scale.z=.59
  const bfelt=cyl(bj,1.98,1.98,.045,0,.925,0,felt);bfelt.scale.z=.56
  const feltArt=sign(bj,'BLACKJACK','DEALER STANDS ON 17','#e6b98d',-1.08,.95,-.36,1.56,.36)
  feltArt.rotation.x=-Math.PI/2
  for(const x of [-1.12,0,1.12]){
    const bet=group(bj,x,.96,.47)
    ring(bet,.19,.15,0,pale)
    seat(bjStage,x*1.28,1.37-Math.abs(x)*.16,teal)
  }
  for(const [id,spot] of Object.entries(seats)){
    if(!['roulette','blackjack'].includes(spot.game)) continue
    const y=spot.game==='roulette'?1.145:1.142
    const tray=group(scene,spot.x,y,spot.z-(spot.game==='roulette'?.34:.40))
    tray.visible=false
    box(tray,1.12,.026,.217,0,0,0,brass)
    box(tray,1.10,.024,.197,0,.009,0,black)
    const rings=new Map()
    for(const [index,value] of denominations.entries()){
      const x=(index-2)*.211
      const rim=tor(tray,.098,.008,x,.031,0,amber)
      rim.visible=value===chipSelection
      rings.set(value,rim)
      const layers=index%3+1
      for(let layer=0;layer<=layers;layer++) chip(tray,value,x,.036+layer*.019,0,.085,layer===layers)
      const hit=cyl(tray,.091,.091,.03+layers*.019,x,.041+layers*.0095,0,clickMat,20)
      hit.userData={chair:id,game:spot.game,action:'chip:'+value}
      tableActions.push(hit)
    }
    trays.set(id,{tray,rings})
  }
  const tableCards=new Map(), cardMaterials=new Map(), sharedStakes=new Map()
  const blackjackButtons=new Map()
  let sharedBJ=null, sharedBJMode=false
  const cardFace=number=>{
    if(!cardMaterials.has(number)){
      const tx=canvasTexture(144,200,(c,w,h)=>{
        const covered=number===null
        c.fillStyle=covered?'#673452':'#fff4df';c.fillRect(0,0,w,h)
        c.strokeStyle=covered?'#efba84':'#a7885d';c.lineWidth=3;c.strokeRect(6,6,w-12,h-12)
        c.fillStyle=covered?'#f6d29b':'#261827'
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
      cardMaterials.set(number,new T.MeshBasicMaterial({map:tx}))
    }
    return cardMaterials.get(number)
  }
  box(bj,.44,.17,.29,.9,1,-.35,black)
  for(const [index,[action,label]] of Object.entries([['deal','GEBEN'],['hit','ZIEHEN'],['stand','HALTEN']])){
    const x=(+index-1)*.48
    const buttonTop=box(bj,.44,.028,.18,x,.96,.16,(action==='stand'?aubergine:base).clone())
    const marker=flatLabel(bj,label,.42,.144,x,.978,.17,'#ffe1a3')
    blackjackButtons.set(action,{buttonTop,marker})
    actionBox(bj,'blackjack',action,x,1.01,.16,.44,.128,.2)
  }
  actionBox(bj,'blackjack','shoe',.9,1.06,-.35,.49,.23,.33)
  const bar=platform(-7.65,4.8,2.52,1.51,aubergine)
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
  const avatar=(x,z,color,other=false,dealing=false)=>{
    const o=group(scene,x,0,z)
    const cloth=mat(color,.18,.48)
    const skin=mat(other?0xd4a08c:0xedb99e,.01,.59)
    const footShadow=shade(o,0,.06,1.12,.82)
    const circle=tor(o,.39,.016,0,.032,0,other?mint:amber)
    const body=group(o,0,0,0)
    const legs=[], arms=[]
    for(const side of [-1,1]){
      const leg=group(body,side*.12,.43,0)
      cyl(leg,.091,.074,.207,0,-.092,0,black,10)
      const shin=group(leg,0,-.191,0)
      cyl(shin,.073,.06,.20,0,-.082,0,black,10)
      box(shin,.15,.106,.222,0,-.188,.044,black)
      legs.push({leg,shin})
    }
    cyl(body,.19,.145,.42,0,.61,0,cloth,12).scale.z=.8
    for(const side of [-1,1]){
      const arm=group(body,side*.196,.756,0)
      arm.rotation.z=side*.16
      cyl(arm,.059,.044,.33,0,-.153,0,cloth,10)
      sphere(arm,.047,0,-.328,0,skin)
      arms.push(arm)
    }
    cyl(body,.068,.07,.07,0,.845,0,skin,10)
    sphere(body,.133,0,.966,0,skin)
    if(dealing){
      sphere(body,.128,0,1.032,-.039,black).scale.set(1,.58,.77)
      for(const eye of [-.044,.044]) sphere(body,.012,eye,.974,.118,black)
      sphere(body,.025,0,.944,.126,skin)
      box(body,.124,.23,.015,0,.663,.153,white)
      box(body,.108,.038,.023,0,.771,.166,black)
      box(body,.049,.025,.021,-.11,.708,.151,pale)
    }else{
      cyl(body,.149,.17,.031,0,1.054,.013,black,20)
      cyl(body,.104,.116,.135,0,1.105,0,black,18)
      cyl(body,.115,.118,.023,0,1.058,0,pale,18)
    }
    return {o,body,circle,legs,arms,footShadow}
  }
  const blackjackDealer=avatar(6.23,-3.28,0x197e67,false,true)
  const rouletteDealer=avatar(-1.07,-4.60,0x925941,false,true)
  const bartender=avatar(-7.65,4.25,0x743a59,false,true)
  let servedAt=-Infinity
  for(const dealer of [blackjackDealer,rouletteDealer,bartender]){
    dealer.circle.visible=false
    dealer.o.position.y=.19
    dealer.o.scale.setScalar(1.43)
  }
  const player=avatar(0,4.52,0xa14675)
  player.o.visible=false
  const tobacco=mat(0xc9894f,.02,.78), paper=mat(0xffefda,.02,.72)
  const lighterShell=mat(0x337f75,.48,.33)
  const skinProp=mat(0xd79c83,.03,.62)
  const sleeve=mat(0xb04777,.12,.58)
  function cigarette(parent){
    const piece=group(parent,0,0,0)
    cyl(piece,.014,.014,.128,-.100,0,0,paper,14).rotation.z=Math.PI/2
    cyl(piece,.014,.014,.048,-.015,0,0,tobacco,14).rotation.z=Math.PI/2
    const ember=sphere(piece,.014,-.167,0,0,glow(0xff531e))
    ember.visible=false
    return {piece,ember}
  }
  function lighter(parent){
    const piece=group(parent,0,0,0)
    box(piece,.056,.091,.032,0,0,0,lighterShell)
    box(piece,.056,.023,.032,0,.05,0,brass)
    const wheel=cyl(piece,.013,.013,.026,.008,.069,0,black,13)
    wheel.rotation.x=Math.PI/2
    const flame=group(piece,-.012,.094,0)
    const outer=mesh(flame,new T.ConeGeometry(.019,.065,14),glow(0xff8627),0,.005,0)
    sphere(flame,.013,0,-.013,0,glow(0xffe6a3))
    outer.rotation.z=-.12
    flame.visible=false
    return {piece,flame}
  }
  const firstHands=group(camera,0,0,0)
  firstHands.visible=false
  scene.add(camera)
  function handProp(side){
    const part=group(firstHands,0,0,0)
    const forearm=cyl(part,.054,.084,.25,side*.084,-.103,.067,sleeve,16)
    forearm.rotation.set(.46,0,side*.49)
    const palm=sphere(part,.056,0,0,0,skinProp)
    palm.scale.set(1.05,.71,.83)
    for(let i=0;i<4;i++){
      const finger=cyl(part,.013,.016,.063,(i-1.6)*.022,.032,-.014-(i%2)*.007,skinProp,10)
      finger.rotation.x=.52
    }
    const thumb=cyl(part,.015,.017,.056,side*-.046,-.002,-.018,skinProp,10)
    thumb.rotation.z=side*-.78
    return part
  }
  const leftHand=handProp(-1), rightHand=handProp(1)
  const firstSmoke=cigarette(rightHand)
  firstSmoke.piece.position.set(-.007,.054,-.032)
  const firstFlame=lighter(leftHand)
  firstFlame.piece.position.set(.007,.042,-.030)
  const smokeTexture=canvasTexture(96,96,(ctx,w,h)=>{
    const fade=ctx.createRadialGradient(w/2,h/2,1,w/2,h/2,w/2)
    fade.addColorStop(0,'rgba(249,231,236,.68)')
    fade.addColorStop(.58,'rgba(213,199,225,.28)')
    fade.addColorStop(1,'rgba(213,199,225,0)')
    ctx.fillStyle=fade;ctx.fillRect(0,0,w,h)
  })
  const smokeSprites=Array.from({length:6},()=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({map:smokeTexture,transparent:true,depthWrite:false,opacity:0}))
    firstHands.add(sprite)
    return sprite
  })
  const litEnd=new T.Vector3(), flameTip=new T.Vector3()
  let lastSmokeStage=-1
  function smokingTime(gesture,stamp){
    return gesture?.name==='smoke'?stamp-gesture.started:Infinity
  }
  function smokeIntensity(t){
    return smokePuffs.reduce((peak,start)=>Math.max(peak,Math.sin(Math.PI*clamp((t-start)/775))),0)
  }
  function drawFirstSmoke(t){
    const active=t>=0&&t<gestureDuration('smoke')
    firstHands.visible=active&&!tableTop
    let stage=-1
    if(active) stage=smokePuffs.filter(start=>t>=start).length
    if(stage!==lastSmokeStage){lastSmokeStage=stage;onSmoke(stage)}
    if(!firstHands.visible) return
    const lift=clamp(t/420)*clamp((gestureDuration('smoke')-t)/530)
    const lighting=Math.sin(Math.PI*clamp((t-390)/1250))
    const pull=smokeIntensity(t)
    const reach=lighting*.78+pull*.88
    rightHand.position.set(mix(.32,.078,reach),mix(-.44,-.12,lift)*(.99+lighting*.035)+pull*.046,-.64+pull*.16)
    rightHand.rotation.set(-.17-pull*.22, -.19-pull*.28,.14+reach*.22)
    const leftLift=lift*clamp((1860-t)/340)
    leftHand.position.set(mix(-.29,-.06,lighting),mix(-.68,-.168,leftLift)+lighting*.075,-.64+lighting*.04)
    leftHand.rotation.set(.13,-.29, -.23+lighting*.32)
    leftHand.visible=t<1880
    firstFlame.flame.visible=t>=680&&t<1410
    firstFlame.flame.scale.setScalar(reduce?1:1+Math.sin(t*.071)*.14)
    const contact=clamp((t-510)/250)*clamp((1590-t)/225)
    if(contact>0){
      firstHands.worldToLocal(firstSmoke.ember.getWorldPosition(litEnd))
      firstHands.worldToLocal(firstFlame.flame.localToWorld(flameTip.set(0,.026,0)))
      leftHand.position.addScaledVector(litEnd.sub(flameTip),contact)
    }
    firstSmoke.ember.visible=t>=1030&&t<7440
    firstSmoke.ember.scale.setScalar(.77+pull*.30)
    firstSmoke.piece.scale.x=mix(1,.70,stage/3)
    const exhale=smokePuffs.find(start=>t>=start+520&&t<start+1660)
    smokeSprites.forEach((sprite,index)=>{
      const progress=exhale==null?-1:(t-exhale-520-index*92)/790
      sprite.visible=progress>=0&&progress<1
      if(!sprite.visible) return
      const spread=.066+progress*.21
      sprite.position.set(-.13-progress*.19+index*.019,-.105+progress*.21,-.37-progress*.24)
      sprite.scale.set(spread,spread*1.17,1)
      sprite.material.opacity=Math.sin(progress*Math.PI)*.44
    })
  }
  const accentLights=[[-6,-2.3,0xf06abd],[0,-3.85,0xf2a452],[6,-2.2,0x6fd4aa]]
  for(const [x,z,c] of accentLights) lamp(scene,x,2.8,z+.5,c,12,9)
  for(const [x,z] of [[-9.6,2.5],[9.6,2.5],[-10.15,-5.7],[10.15,-5.7]]){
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
    renderer.setSize(w,h,false);camera.aspect=w/h
    camera.updateProjectionMatrix()
    if(tableTop) aimOverhead()
  }
  new ResizeObserver(resize).observe(mount)
  resize()
  const canvas=renderer.domElement
  const modalOpen=()=>Boolean(document.querySelector('dialog:modal'))
  const tableNarrow=()=>clamp((1.45-camera.aspect)/.64)
  const tableBack=()=>.63+tableNarrow()*.25
  const orientSeat=()=>{
    if(!seated) return
    const spot=seats[seated], station=stations[spot.game]
    if(spot.game==='roulette'||spot.game==='blackjack'){
      const eyeX=spot.x+(station.x-spot.x)*.13, eyeZ=spot.z+tableBack()
      const trayZ=spot.z-(spot.game==='roulette'?.34:.40)
      const points=[[spot.x-.53,trayZ],[spot.x+.53,trayZ]]
      if(spot.game==='roulette') points.push([-1.79,-3.66],[1.76,-3.47])
      else points.push([5.51,-1.84],[6.95,-1.84],[6.23,-3.28])
      const angles=points.map(([x,z])=>Math.atan2(eyeX-x,eyeZ-z))
      viewYaw=Math.PI+(Math.min(...angles)+Math.max(...angles))/2
      viewPitch=-.48
    }else{
      viewYaw=Math.atan2(spot.game==='slots'?0:station.x-spot.x,station.z-spot.z-.28)
      viewPitch=spot.game==='slots'?.03:-.26
    }
  }
  const mouseLook=(dx,dy)=>{
    viewYaw-=dx*.0032
    viewPitch=clamp(viewPitch-dy*.0031,-1.08,.64)
  }
  window.addEventListener('keydown',e=>{
    if(e.target instanceof HTMLElement && e.target.closest('input,textarea') || modalOpen()) return
    const k=e.key.toLowerCase()
    if(e.code==='Space'&&!seated&&!(e.target instanceof HTMLElement&&e.target.closest('button,a,select,[contenteditable="true"]'))){
      e.preventDefault()
      if(!e.repeat&&jumpStarted===null) jumpStarted=performance.now()
      return
    }
    if(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'].includes(k)){
      e.preventDefault();keys.add(k);destination=null;route=[];guideSeat=null
    }
    if(k==='e' && (near||seated) && !e.repeat){e.preventDefault();onSeatKey(seated??near)}
  })
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()))
  window.addEventListener('blur',()=>keys.clear())
  const pick=e=>{
    const rect=canvas.getBoundingClientRect()
    if(document.pointerLockElement===canvas) mouse.set(0,0)
    else mouse.set((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1)
    ray.setFromCamera(mouse,activeCamera())
    if(seated){
      const game=seats[seated].game
      const hit=ray.intersectObjects(tableActions).find(i=>{
        const target=i.object.userData
        return i.distance<(tableTop?9:3.6) && target.game===game && (!target.chair||target.chair===seated)
          && (!target.mode||target.mode===cabinetMode)
      })
      if(hit) onTableAction(game,hit.object.userData.action)
      return
    }else{
      const hit=ray.intersectObjects(clickable)[0]
      if(hit && hit.distance<4.4){onOpen(hit.object.userData.station);return}
    }
    if(!document.pointerLockElement && !touch.matches && canvas.requestPointerLock){
      try{canvas.requestPointerLock()?.catch(()=>{})}catch{}
    }
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0) return
    pointerStart={x:e.clientX,y:e.clientY};dragged=false
    if(document.pointerLockElement!==canvas) canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove',e=>{
    if(document.pointerLockElement===canvas){
      if(Math.abs(e.movementX)<105&&Math.abs(e.movementY)<105) mouseLook(e.movementX,e.movementY)
      return
    }
    if(!pointerStart) return
    const dx=e.clientX-pointerStart.x,dy=e.clientY-pointerStart.y
    if(!dragged && Math.hypot(dx,dy)<4) return
    dragged=true
    if(!tableTop){
      if(seated) canvas.style.cursor='grabbing'
      mouseLook(dx,dy)
    }
    pointerStart={x:e.clientX,y:e.clientY}
  })
  const stopDrag=()=>{pointerStart=null;dragged=false;canvas.style.cursor=''}
  canvas.addEventListener('pointerup',e=>{if(pointerStart&&!dragged) pick(e);stopDrag()})
  canvas.addEventListener('pointercancel',stopDrag)
  canvas.addEventListener('lostpointercapture',stopDrag)
  document.addEventListener('pointerlockchange',()=>{
    if(seated&&document.pointerLockElement===canvas) document.exitPointerLock()
    onLook(document.pointerLockElement===canvas&&!seated,Boolean(seated))
  })
  function acceptEmote(figure,gesture){
    if(!validEmote(gesture)||figure.emote?.id===gesture.id) return
    const age=gesture.age??0
    if(!Number.isFinite(age)||age<0||age>=gestureDuration(gesture.name)) return
    figure.emote={id:gesture.id,name:gesture.name,started:performance.now()-age}
  }
  function emotePose(figure,clock,sitting){
    const gesture=figure.emote
    if(!gesture) return ''
    const smoke=smokingTime(gesture,clock)
    if(smoke<gestureDuration('smoke')){
      const [left,right]=figure.arms
      if(!figure.smokeProps){
        const cig=cigarette(right), flame=lighter(left)
        cig.piece.position.set(0,-.315,.026)
        cig.piece.scale.setScalar(.62)
        flame.piece.position.set(0,-.335,.015)
        flame.piece.scale.setScalar(.66)
        figure.smokeProps={cig,flame}
      }
      const {cig,flame}=figure.smokeProps
      const ignite=Math.sin(Math.PI*clamp((smoke-390)/1250))
      const pull=smokeIntensity(smoke)
      right.rotation.x=-.69-ignite*.54-pull*.77
      right.rotation.z=.16-ignite*.26-pull*.18
      left.rotation.x=-ignite*1.29
      left.rotation.z=-.16+ignite*.24
      cig.piece.visible=true; cig.ember.visible=smoke>=1030
      flame.piece.visible=smoke<1880; flame.flame.visible=smoke>=680&&smoke<1410
      return emotes.smoke.icon
    }
    if(figure.smokeProps){figure.smokeProps.cig.piece.visible=false;figure.smokeProps.flame.piece.visible=false}
    const phase=(clock-gesture.started)/gestureDuration(gesture.name)
    if(phase<0||phase>=1) return ''
    const lift=Math.sin(Math.PI*phase)
    const repeat=reduce?0:Math.sin(phase*Math.PI*16)
    const [left,right]=figure.arms
    if(gesture.name==='wave'){
      right.rotation.z=.16+lift*(2.18+.26*repeat)
      right.rotation.x=-lift*.45
    }else if(gesture.name==='cheer'){
      right.rotation.z=.16+lift*(2.49+.08*repeat)
      left.rotation.z=-right.rotation.z
      figure.body.position.y+=(1-sitting)*Math.abs(repeat)*lift*.10
    }else if(gesture.name==='clap'){
      left.rotation.x=right.rotation.x=-lift*1.6
      left.rotation.z=.09+lift*(.72+.24*repeat)
      right.rotation.z=-left.rotation.z
    }else if(gesture.name==='bow'){
      figure.body.rotation.x=lift*.85
      left.rotation.x=right.rotation.x=lift*.18
    }
    return emotes[gesture.name].icon
  }
  const viewPos=new T.Vector3()
  const articulated=(figure,moving,facing,dt,sitting=0)=>{
    const turn=Math.atan2(Math.sin(facing-figure.body.rotation.y),Math.cos(facing-figure.body.rotation.y))
    figure.body.rotation.y+=turn*Math.min(1,dt*19)
    const stride=moving?Math.sin(elapsed*13)*.52:0
    figure.legs.forEach(({leg,shin},i)=>{
      const step=i===0?stride:-stride
      leg.rotation.x=mix(step,-1.47,sitting)
      shin.rotation.x=mix(Math.max(0,-step*.46),1.49,sitting)
      figure.arms[i].rotation.x=mix(-step*.53,-.45,sitting)
      figure.arms[i].rotation.z=i===0?-.16:.16
    })
    figure.body.rotation.x=0
    figure.body.position.y=(moving?Math.abs(stride)*.054:0)+sitting*.26
    figure.footShadow.position.y=.015-figure.o.position.y
    figure.circle.position.y=.032-figure.o.position.y
    return emotePose(figure,performance.now(),sitting)
  }
  const project=(el,p)=>{
    viewPos.copy(p).project(activeCamera())
    el.style.left=`${(viewPos.x+1)*50}%`;el.style.top=`${(1-viewPos.y)*50}%`
    el.hidden=viewPos.z< -1 || viewPos.z>1 || Math.abs(viewPos.x)>1 || Math.abs(viewPos.y)>1
  }
  cabinetView(defaultCabinetGame,'game')
  let elapsed=0
  function move(peer,p,stamp){
    const t=(stamp-peer.received)/1000
    peer.vx=t>.006&&t<1.3?clamp((p.x-peer.x)/t,-4.45,4.45):0
    peer.vz=t>.006&&t<1.3?clamp((p.z-peer.z)/t,-4.45,4.45):0
    peer.received=stamp
    Object.assign(peer,{x:p.x,z:p.z,heading:p.heading,moving:p.moving,jump:p.jump??0})
  }
  let blackjackView=[[],[]]
  function paintTableCards(){
    const keep=new Set()
    const ownIndex=seated?.startsWith('blackjack')?Number(seated.at(-1)):null
    const layouts=sharedBJMode
      ?[{id:'house',cards:sharedBJ?.dealer??[],x:0,z:-.45},...(sharedBJ?.players??[]).map(p=>({
        id:p.id,cards:p.cards,x:(Number(p.seat.at(-1))-1)*1.1,z:.48
      }))]
      :[{id:'house',cards:ownIndex===null?[]:blackjackView[1],x:0,z:-.45}]
    if(!sharedBJMode&&ownIndex!==null) layouts.push({id:'player',cards:blackjackView[0],x:(ownIndex-1)*1.1,z:.48})
    let stagger=0
    for(const layout of layouts){
      for(const [index,number] of layout.cards.entries()){
        const key=layout.id+':'+index
        keep.add(key)
        const x=layout.x+(index-(layout.cards.length-1)/2)*.18
        const existing=tableCards.get(key)
        if(existing){
          existing.x=x
          if(existing.number!==number){existing.number=number;existing.flip=performance.now()}
          continue
        }
        const plane=mesh(bj,new T.PlaneGeometry(.21,.29),cardFace(number),.9,.975,-.35)
        plane.rotation.x=-Math.PI/2
        const started=performance.now()+stagger++*184
        tableCards.set(key,{number,mesh:plane,started,x,z:layout.z,angle:(index%3-1)*.08})
      }
    }
    for(const [key,card] of tableCards) if(!keep.has(key)){
      bj.remove(card.mesh);card.mesh.geometry.dispose();tableCards.delete(key)
    }
  }
  function paintBlackjackStakes(){
    const active=new Set()
    for(const player of sharedBJ?.players??[]){
      active.add(player.id)
      let stake=sharedStakes.get(player.id)
      if(!stake || stake.bet!==player.bet || stake.round!==sharedBJ.id){
        if(stake) bj.remove(stake.group)
        const x=(Number(player.seat.at(-1))-1)*1.1
        const base=group(bj,x,.965,.68)
        const halo=tor(base,.131,.011,0,.008,0,pale.clone())
        for(let layer=0;layer<3;layer++) chip(base,player.bet,0,.023+layer*.019,0,.071,layer===2)
        const panel=box(base,.453,.012,.09,0,0,.111,black)
        panel.position.y=.008
        flatLabel(base,player.name,.423,.083,0,.017,.111,'#f8e3bf')
        stake={group:base,halo,bet:player.bet,round:sharedBJ.id}
        sharedStakes.set(player.id,stake)
      }
      const turn=sharedBJ.turn===player.id
      stake.halo.visible=turn||sharedBJ.phase==='settled'&&player.net>0
      stake.halo.material.color.set(turn?'#fff095':'#78efbb')
    }
    for(const [id,stake] of sharedStakes) if(!active.has(id)){
      bj.remove(stake.group);sharedStakes.delete(id)
    }
  }
  renderer.setAnimationLoop(()=>{
    const dt=Math.min(.045,clock.getDelta());elapsed+=dt
    const {o,circle}=player
    const now=performance.now()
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
      if(destination){
        x=destination.x-o.position.x;z=destination.z-o.position.z
        if(Math.hypot(x,z)<.105){destination=route.shift()??null;x=z=0}
        else {
          const desired=Math.atan2(x,z)
          const turn=Math.atan2(Math.sin(desired-viewYaw),Math.cos(desired-viewYaw))
          viewYaw+=turn*Math.min(1,dt*8)
        }
      }
    }
    const length=Math.hypot(x,z)
    const previousX=o.position.x, previousZ=o.position.z
    if(length>.01){
      x/=length;z/=length
      let nx=T.MathUtils.clamp(o.position.x+x*dt*4.45,-10.56,10.56)
      let nz=T.MathUtils.clamp(o.position.z+z*dt*4.45,-6.05,7.25)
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
    const back=fullTable ? tableBack() : .295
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
    const pitch=viewPitch+Math.cos(elapsed*1.8)*intox*.012
    const shift=fullTable?(stations[spot.game].x-spot.x)*.13:0
    camera.position.set(o.position.x+shift*seatBlend,1.61+lift*seatBlend+height+bob,o.position.z+back*seatBlend)
    target.set(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch))
    camera.lookAt(target)
    camera.rotateZ(roll)
    onPosition(o.position.x,o.position.z,Math.atan2(Math.sin(viewYaw),Math.cos(viewYaw)),moving,height)
    near=null
    let nearest=.97
    if(!seated){
      for(const [id,spot] of Object.entries(seats)){
        const distance=Math.hypot(o.position.x-spot.x,o.position.z-spot.approach)
        if(distance<nearest && (!guideSeat||id===guideSeat) && !Array.from(peers.values()).some(peer=>peer.seat===id)){near=id;nearest=distance}
      }
    }
    if(prevNear!==near){onNear(near);prevNear=near}
    if(wheelSpin){
      const t=now-wheelSpin.started
      const pose=roulettePose(reduce?wheelMs:t,wheelSpin.number)
      rotor.rotation.y=pose.rotor
      ball.visible=true
      ball.position.set(Math.sin(pose.ball)*pose.radius*.75,.219+pose.bounce,Math.cos(pose.ball)*pose.radius*.75)
      const push=Math.sin(clamp(t/820)*Math.PI)
      rouletteDealer.arms[0].rotation.x=-push*1.68
      rouletteDealer.body.rotation.x=push*.32
      rouletteDealer.arms[1].rotation.x=-Math.sin(clamp((t-250)/740)*Math.PI)*1.29
    }else{
      rouletteDealer.arms[0].rotation.x=Math.sin(elapsed*1.6)*.035
    }
    for(const [machine,spin] of slotSpins){
      const t=reduce?reelMs:now-spin.started
      animatedReels[machine].forEach((band,index)=>{
        band.rotation.x=-reelStep(t,index,spin.from[index],spin.to[index])*tau/symbols.length
      })
      if(t>=reelMs) slotSpins.delete(machine)
    }
    if(cabinetSpin){
      const t=reduce?reelMs:now-cabinetSpin.started
      paintCabinet(t)
      if(t>=reelMs) cabinetSpin=null
    }
    let reach=0
    tableCards.forEach(card=>{
      const progress=reduce?1:clamp((now-card.started)/460)
      const ease=1-(1-progress)**2.1
      reach=Math.max(reach,Math.sin(progress*Math.PI))
      card.mesh.position.set(mix(.9,card.x,ease),.974+Math.sin(progress*Math.PI)*.16,mix(-.35,card.z,ease))
      card.mesh.rotation.z=mix(.27,card.angle,ease)
      if(card.flip){
        const flip=reduce?1:clamp((now-card.flip)/470)
        card.mesh.rotation.y=Math.sin(flip*Math.PI)*1.3
        card.mesh.position.y+=Math.sin(flip*Math.PI)*.105
        if(flip>=.5) card.mesh.material=cardFace(card.number)
        if(flip>=1) card.flip=null
        reach=Math.max(reach,Math.sin(flip*Math.PI))
      }
    })
    blackjackDealer.arms[1].rotation.x=-reach*1.65
    blackjackDealer.body.rotation.x=reach*.24
    const sip=clamp((now-servedAt)/760)
    bartender.arms[1].rotation.x=-Math.sin(sip*Math.PI)*1.56
    bartender.body.rotation.x=Math.sin(sip*Math.PI)*.17
    for(const record of wagerMeshes.values()){
      const t=reduce?1:clamp((now-record.at)/480)
      record.o.position.set(mix(record.originX,record.x,t),record.y+Math.sin(t*Math.PI)*.17,mix(record.originZ,record.z,t))
    }
    for(const {el,pos} of tags){
      if(seated) el.hidden=true
      else project(el,pos)
    }
    for(const peer of peers.values()){
      const p=peer.o.position
      const seat=seats[peer.seat]
      const gait=!seat && peer.moving && now-peer.received<760
      const prediction=gait ? Math.min((now-peer.received)/1000,.19)*3.1 : 0
      const px=seat?.x??clamp(peer.x+peer.vx*prediction,-10.56,10.56)
      const pz=seat?.z??clamp(peer.z+peer.vz*prediction,-6.05,7.25)
      const py=seat||now-peer.received>900?0:peer.jump??0
      if(Math.hypot(px-p.x,pz-p.z)>5) p.set(peer.x,py,peer.z)
      p.x=mix(p.x,px,1-Math.exp(-dt*13));p.z=mix(p.z,pz,1-Math.exp(-dt*13))
      p.y=mix(p.y,py,1-Math.exp(-dt*24))
      peer.sitting=mix(peer.sitting,Number(Boolean(seat)),1-Math.exp(-dt*11))
      peer.circle.visible=!seat
      const gesture=articulated(peer,gait,seat?Math.PI:peer.heading,dt,peer.sitting)
      const label=gesture?peer.name+' '+gesture:peer.name
      if(peer.el.textContent!==label) peer.el.textContent=label
      peer.el.classList.toggle('has-emote',Boolean(gesture))
      if(seated && seat?.game!==seats[seated].game && Math.hypot(p.x-o.position.x,p.z-o.position.z)>4) peer.el.hidden=true
      else project(peer.el,signal.set(p.x,p.y+1.57+peer.sitting*.23,p.z))
    }
    player.o.visible=tableTop
    if(tableTop) articulated(player,false,Math.PI,dt,seatBlend)
    drawFirstSmoke(smokingTime(player.emote,now))
    renderer.render(scene,activeCamera())
  })
  function walkToStation(game,chair){
    if(seated) return false
    const free=Object.entries(seats).filter(([id,spot])=>spot.game===game&&(!chair||id===chair) && !Array.from(peers.values()).some(peer=>peer.seat===id))
    if(!free.length) return false
    free.sort((a,b)=>Math.abs(a[1].x-player.o.position.x)-Math.abs(b[1].x-player.o.position.x))
    const [id,spot]=free[0]
    guideSeat=id;guideExact=Boolean(chair)
    near=null;prevNear=null;onNear(null)
    const {x,z}=player.o.position
    const approach=new T.Vector3(spot.x,0,spot.approach)
    if(game==='bar') route=z<5.7?[new T.Vector3(Math.max(x,-4.7),0,Math.min(z,2.1)),new T.Vector3(Math.max(x,-4.7),0,6.9),new T.Vector3(spot.x,0,6.9),approach]:[new T.Vector3(spot.x,0,6.9),approach]
    else if(x<-5.4&&z>5.6) route=[new T.Vector3(-4.65,0,6.8),new T.Vector3(-4.55,0,2.1),approach]
    else route=z<1.6?[new T.Vector3(x,0,2.1),new T.Vector3(spot.x,0,2.1),approach]:[approach]
    destination=route.shift()
    return true
  }
  return {
    releaseLook(){
      keys.clear()
      if(document.pointerLockElement===canvas) document.exitPointerLock()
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
    setBuzz(effect){buzz=effect},
    serveDrink(){servedAt=performance.now()},
    setChip(value){
      chipSelection=value
      for(const {rings} of trays.values()) for(const [bet,rim] of rings) rim.visible=bet===value
    },
    blackjackChip(value){
      if(blackjackStake){bj.remove(blackjackStake);blackjackStake=null}
      if(!value||!seated?.startsWith('blackjack')) return
      blackjackStake=group(bj,(Number(seated.at(-1))-1)*1.12,.984,.47)
      for(let layer=0;layer<3;layer++) chip(blackjackStake,value,0,layer*.019,0,.071,layer===2)
    },
    rouletteChips(bets){
      const groups=Array.isArray(bets)?bets:[]
      for(const [index,entry] of groups.entries()){
        const {choice,bet}=entry, target=fieldPositions[choice]
        if(!target) continue
        const current=wagerMeshes.get(index)
        if(current?.choice===choice&&current.bet===bet) continue
        if(current) grid.remove(current.o)
        const o=group(grid,0,.039,0)
        chip(o,bet,0,0,0,.058)
        const count=groups.slice(0,index).filter(w=>w.choice===choice).length
        const origin=seats[seated]
        wagerMeshes.set(index,{o,choice,bet,at:performance.now(),
          x:target.x+(count%2)*.016,z:target.z+count%3*.009,y:.044+count*.02,
          originX:(origin?.x??0)-grid.position.x,originZ:1.0})
      }
      for(const [key,record] of wagerMeshes) if(key>=groups.length){grid.remove(record.o);wagerMeshes.delete(key)}
    },
    walkToStation,
    setSeat(id){
      if(seated&&!id){
        const spot=seats[seated]
        player.o.position.set(spot.x,0,spot.approach)
      }
      if(blackjackStake&&!id){bj.remove(blackjackStake);blackjackStake=null}
      seated=id
      tableTop=false
      for(const fixture of chandeliers) fixture.visible=true
      onView(false)
      stopDrag()
      if(id&&document.pointerLockElement===canvas) document.exitPointerLock()
      onLook(false,Boolean(id))
      near=null;prevNear=null;onNear(null)
      for(const [chair,{tray}] of trays) tray.visible=chair===id
      if(!id) paintTableCards()
      if(id) orientSeat()
      destination=null;route=[];guideSeat=null;keys.clear()
    },
    setIdentity(person,groupCode,spawn=false){
      if(spawn && groupCode && person){
        const lane=parseInt(person.id.slice(0,6),16)%9
        player.o.position.set((lane-4)*.69,0,4.15+((lane%3)*.65))
      }
    },
    spinWheel(number,age=0){wheelSpin={number,started:performance.now()-age}},
    setCabinet(id,mode,result=null){
      if(result?.variant===id&&result.stops&&!cabinetSpin){
        cabinetStops[id]=result.stops
        cabinetResults[id]=result
      }
      cabinetView(id,mode)
    },
    setCabinetBet(value,free){
      cabinet.bet.material=cabinetInk([free?'FREISPIEL':value+' CHIPS'],'#f5dba7',2.71)
    },
    spinSlots(result,chair=seated,age=0){
      const machine=Number(chair?.slice(-1)??1)
      if(result.variant&&result.stops){
        animateCabinet(result,age)
      }else{
        const to=result.reels.map(symbol=>symbols.indexOf(symbol))
        slotSpins.set(machine,{from:slotStops[machine],to,started:performance.now()-age})
        slotStops[machine]=to
      }
    },
    showSharedBlackjack(table,enabled){
      sharedBJMode=enabled
      sharedBJ=table
      blackjackButtons.get('deal').marker.material=engraving(enabled?'SETZEN':'GEBEN','#ffe1a3',.42/.144)
      for(const [action,{buttonTop}] of blackjackButtons){
        const enabledNow=!enabled||(action==='deal'?table?.phase!=='turn'&&table?.phase!=='dealer':table?.phase==='turn')
        buttonTop.material.emissive.set(enabledNow?'#5c3158':'#140e18')
        buttonTop.material.emissiveIntensity=enabledNow?.38:.12
      }
      if(enabled&&blackjackStake){bj.remove(blackjackStake);blackjackStake=null}
      paintTableCards()
      paintBlackjackStakes()
    },
    showBlackjack(hand,last){
      const detail=last?.game==='blackjack'?last:null
      blackjackView=hand?[hand.player,[...hand.dealer,null]]:[detail?.player??[],detail?.dealer??[]]
      paintTableCards()
    },
    playEmote(gesture){acceptEmote(player,gesture)},
    movePeer(id,position){
      const peer=peers.get(id)
      if(!peer) return
      peer.rtcAt=performance.now()
      move(peer,position,peer.rtcAt)
      acceptEmote(peer,position.emote)
    },
    updatePeers(players){
      let cardsChanged=false
      const active=new Set(players.map(p=>p.id))
      for(const [id,peer] of peers) if(!active.has(id)){
        scene.remove(peer.o);peer.el.remove();peers.delete(id)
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
        if(peer.at!==p.at && (!peer.rtcAt||now-peer.rtcAt>680)) move(peer,p,now)
        const cardsKey=JSON.stringify(p.cards??[])
        if(peer.cardsKey!==cardsKey||peer.seat!==p.seat){
          cardsChanged=true
          peer.cardsKey=cardsKey;peer.cards=p.cards
        }
        if(p.slotResult && p.slotResult.at!==peer.slotAt){
          const machine=Number(p.seat?.slice(-1)??1)
          if(p.slotResult.variant&&p.slotResult.stops){
            if(seated!=='slots-2') animateCabinet(p.slotResult,p.slotResult.age)
          }else{
            const to=p.slotResult.reels.map(v=>symbols.indexOf(v))
            slotSpins.set(machine,{from:slotStops[machine],to,started:performance.now()-p.slotResult.age})
            slotStops[machine]=to
          }
          peer.slotAt=p.slotResult.at
        }
        peer.name=p.name;peer.seat=p.seat;peer.at=p.at
        acceptEmote(peer,p.emote)
      }
      if(cardsChanged) paintTableCards()
      if(guideSeat&&!seated&&players.some(p=>p.seat===guideSeat)){
        const station=seats[guideSeat].game
        if(guideExact||!walkToStation(station)){
          guideSeat=null;destination=null;route=[]
          near=null;prevNear=null;onNear(null)
        }
      }
    }
  }

}

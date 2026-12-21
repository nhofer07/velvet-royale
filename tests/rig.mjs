import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import * as T from '../public/three.module.min.js'
registerHooks({resolve(specifier,context,nextResolve){
  if(/^\/(three\.module\.min\.js|humans\.mjs|avatar-body\.mjs|effects\.mjs)$/.test(specifier)) return nextResolve(new URL('../public'+specifier,import.meta.url).href,context)
  return nextResolve(specifier,context)
}})
const {prepareHumans,fitPortraitVertex,portraitExpressionPoint}=await import('../public/humans.mjs')
const {createActorRig,faceExpressionAt,gazeAt}=await import('../public/actors.mjs')
const {revueDancers}=await import('../public/effects.mjs')
const models=JSON.parse(await readFile(new URL('../public/humans.json',import.meta.url),'utf8'))
const headData=JSON.parse(await readFile(new URL('../public/heads.json',import.meta.url),'utf8'))
for(const body of Object.values(headData)) body.textures=body.images.map(()=>new T.Texture())
// The original topology remains intact in both template meshes.
for(const [name,template] of Object.entries(headData)){
  const body=template.body
  const indices=Buffer.from(body.index,'base64')
  const positions=Buffer.from(body.position,'base64')
  assert.ok(indices.length/6>79000,name+' full body triangle count')
  assert.ok(positions.length/6>40000,name+' full body vertices')
}
const portraitData=JSON.parse(await readFile(new URL('../public/portraits.json',import.meta.url),'utf8'))
for(const [name,portrait] of Object.entries(portraitData)){
  portrait.map=new T.Texture();portrait.eyeMap=new T.Texture()
  const packed=Buffer.from(portrait.position,'base64')
  const vertices=new Int16Array(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength))
  const b=Buffer.from(portrait.indices,'base64')
  const ind=new Uint16Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))
  assert.ok(ind.length/3>15000,name+' full scan triangle budget')
  for(let i=0;i<ind.length;i+=3){
    const [a,b,c]=[ind[i],ind[i+1],ind[i+2]].map(index=>{
      assert.ok(index*3+2<vertices.length,name+' valid portrait index')
      return new T.Vector3().fromArray(vertices,index*3)
    })
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>0,name+' degenerate portrait triangle')
  }
}
// Validate the neck deformation against independent finite differences.
// A transported normal must be perpendicular to both deformed tangents.
const sourceNormal=new T.Vector3(.2,.7,.5).normalize()
const tangentA=new T.Vector3().crossVectors(sourceNormal,new T.Vector3(1,0,0)).normalize()
const tangentB=new T.Vector3().crossVectors(sourceNormal,tangentA).normalize()
const fit=(p,n=new T.Vector3())=>{
  const result=new T.Vector3()
  fitPortraitVertex(...p.toArray(),...sourceNormal.toArray(),.151,.193,.117,1.43,.04,result,n)
  return result
}
for(const y of [.01,.069,.07,.09,.19,.32,.38,.381,.7]){
  for(const x of [-.3,0,.3]){
    const p=new T.Vector3(x,y,.23), n=new T.Vector3()
    fit(p,n)
    assert.ok(Math.abs(n.length()-1)<1e-10)
    for(const tangent of [tangentA,tangentB]){
      const a=fit(p.clone().addScaledVector(tangent,1e-6))
      const b=fit(p.clone().addScaledVector(tangent,-1e-6))
      assert.ok(Math.abs(a.sub(b).normalize().dot(n))<1e-5,'Portrait normal is not perpendicular to deformed tangent')
    }
  }
}
// Mesh-space landmark checks: the aperture must become considerably
// smaller without flipping either lid, and the mouth corners lift.
for(const name of Object.keys(portraitData)){
  const [x,y,lo,hi,mx,my]={asian:[.214,.142,.041,.045,.157,-.284],short:[.212,.171,.039,.045,.151,-.220],european:[.221,.198,.037,.044,.158,-.216],man:[.196,.230,.029,.035,.145,-.212]}[name]
  const upper=portraitExpressionPoint(name,'blink',x,y+hi,.55,new T.Vector3())
  const lower=portraitExpressionPoint(name,'blink',x,y-lo,.55,new T.Vector3())
  assert.ok(upper.y>lower.y&&upper.y-lower.y<(lo+hi)*.08,name+' blink aperture')
  const mouth=portraitExpressionPoint(name,'smile',mx,my,.55,new T.Vector3())
  assert.ok(mouth.y-my>.018,name+' mouth corner lift')
  assert.deepEqual(portraitExpressionPoint(name,'blink',x,.7,.1,new T.Vector3()).toArray(),[x,.7,.1])
}
let blinkFrames=0
for(let time=0;time<60000;time+=10){
  const a=faceExpressionAt(time,1213,true), b=faceExpressionAt(time,924,true)
  assert.ok(a.blink>=0&&a.blink<=1&&a.smile>=0&&a.smile<=1)
  if(a.blink>.9) blinkFrames++
  assert.deepEqual(faceExpressionAt(time,1213,true,true),{blink:0,smile:0})
  if(time>0) assert.ok(Math.abs(a.blink-faceExpressionAt(time-10,1213,true).blink)<.3)
}
assert.ok(blinkFrames>10&&blinkFrames<100)
const neutralGaze=gazeAt(1234,333,0,0,1.2,true)
assert.deepEqual(neutralGaze,{brow:0,lx:0,ly:0,rx:0,ry:0})
const nearGaze=gazeAt(1234,333,.5,.3,1)
assert.ok(nearGaze.lx>nearGaze.rx&&nearGaze.rx>0,'near focus converges')
const gazeSamples=Array.from({length:1500},(_,i)=>gazeAt(i*20,42))
assert.ok(gazeSamples.some(v=>v.lx<-.01)&&gazeSamples.some(v=>v.lx>.01),'saccades go both directions')
for(let i=1;i<gazeSamples.length;i++) assert.ok(Math.abs(gazeSamples[i].lx-gazeSamples[i-1].lx)<.015)
const {dancerSilhouette}=await import('../public/avatar-body.mjs')
for(const variant of ['amber','jade','rose']){
  const delta=new T.Vector3()
  dancerSilhouette(new T.Vector3(.07,1.205,.10),variant,delta)
  assert.ok(delta.z>.02&&delta.z<.05)
  dancerSilhouette(new T.Vector3(.09,.875,-.125),variant,delta)
  assert.ok(delta.z<-.018&&delta.z>-.05)
  dancerSilhouette(new T.Vector3(.50,1.32,-.02),variant,delta)
  assert.ok(delta.length()<.001)
}

const makeHuman=prepareHumans(models,{},headData,portraitData)
const scene=new T.Scene(),camera=new T.PerspectiveCamera()
function attach(parent,obj,x=0,y=0,z=0){obj.position.set(x,y,z);parent.add(obj);return obj}
const group=(parent,x,y,z)=>attach(parent,new T.Group(),x,y,z)
const mesh=(parent,geometry,material,x,y,z)=>attach(parent,new T.Mesh(geometry,material),x,y,z)
const mat=color=>new T.MeshStandardMaterial({color})
const tools={group,mesh,mat,glow:mat,white:mat(0xffffff),black:mat(0),brass:mat(0xc0a049),mint:mat(0x99ffaa),amber:mat(0xffcc88),
  shade:parent=>group(parent,0,0,0),tor:parent=>group(parent,0,0,0),canvasTexture:()=>new T.Texture(),
  box:(parent,w,h,d,x,y,z,m)=>mesh(parent,new T.BoxGeometry(w,h,d),m,x,y,z),
  cyl:(parent,r1,r2,h,x,y,z,m)=>mesh(parent,new T.CylinderGeometry(r1,r2,h),m,x,y,z),
}
const actors=createActorRig(tools,scene,camera,false,()=>{},makeHuman)
for(const [index,dancer] of revueDancers.entries()){
  const figure=actors.avatar(7.11,3.34+index*1.38-.35,dancer.color,false,false,dancer.model)
  const {mesh:skin}=figure.human
  const clothing=skin.children.find(child=>child.isSkinnedMesh)
  assert.equal(skin.frustumCulled,false)
  assert.equal(clothing.frustumCulled,false)
  if(dancer.model){
    assert.equal(skin.layers.mask,0)
    assert.equal(clothing.layers.mask,0)
    assert.equal(skin.children.filter(child=>child.isMesh&&!child.isSkinnedMesh).length,2)
  }
  assert.ok(skin.geometry.hasAttribute('uv'))
  assert.equal(skin.material[0].map,headData.female.textures[0])
  const expectedComplexion={amber:0xa57153,jade:0x85543e,rose:0xe0ac91}[dancer.model]
  assert.equal(skin.material[0].color.getHex(),expectedComplexion,dancer.name+' body complexion')
  const otherOutfit=makeHuman(dancer.color+1,dancer.model,(index+1)%5)
  assert.equal(otherOutfit.mesh.material[0].color.getHex(),expectedComplexion,dancer.name+' complexion changed with clothing')
  otherOutfit.dispose()
  assert.ok(clothing.material[1].bumpMap.isDataTexture)
  const trim=clothing.geometry.attributes.stageTrim
  assert.ok(trim&&trim.array.some(v=>v>.9)&&trim.array.some(v=>v===0))
  assert.ok(trim.array.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
  assert.ok(skin.geometry.index.count>0&&clothing.geometry.index.count>0)
  assert.ok(skin.geometry.attributes.position.count>5000)
  for(const entry of [skin,clothing]) assert.ok(entry.geometry.attributes.position.array.every(Number.isFinite))
  const pole=new T.Vector3(7.02,0,3.34+index*1.38)
  let gripFrames=0, dualGripFrames=0
  const radial=point=>Math.hypot(point.x-pole.x,point.z-pole.z)
  for(let frame=0;frame<1500;frame++){
    actors.dance(figure,frame/30,pole,.185,index,.034)
    scene.updateMatrixWorld(true)
    skin.skeleton.update()
    if(frame%90===0){
      const bounds=new T.Box3()
      for(let j=0;j<skin.geometry.index.count;j+=132){
        const id=skin.geometry.index.getX(j)
        const point=skin.getVertexPosition(id,new T.Vector3())
        assert.ok(point.toArray().every(Number.isFinite),dancer.name+' '+frame+' vertex '+id)
        bounds.expandByPoint(skin.localToWorld(point))
      }
      assert.ok(bounds.max.y-bounds.min.y>.8 && bounds.max.y<2.4, dancer.name+' collapsed or displaced geometry')
      assert.ok(bounds.min.distanceTo(pole)<2.5 && bounds.max.distanceTo(pole)<3, dancer.name+' geometry outside stage')
      if(dancer.model){
        figure.human.updateCpuSkin(frame/30*1000,true)
        const visible=skin.children.filter(child=>child.isMesh&&!child.isSkinnedMesh)
        for(const surface of visible){
          const position=surface.geometry.attributes.position
          const cpu=new T.Vector3().fromBufferAttribute(position,surface.geometry.index.getX(120))
          assert.ok(cpu.toArray().every(Number.isFinite))
          const gpu=skin.getVertexPosition(surface.geometry.index.getX(120),new T.Vector3())
          assert.ok(cpu.distanceTo(gpu)<.0001,'CPU surface drift')
        }
      }
    }
    assert.ok(skin.skeleton.boneMatrices.every(Number.isFinite),dancer.name+' '+frame)
    assert.ok(skin.morphTargetInfluences.every(Number.isFinite),dancer.name+' morph')
    for(const arm of figure.human.arms) assert.ok(arm.wrist.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite))
    let gripping=0
    for(const [h,arm] of figure.human.arms.entries()){
      if(!(figure.joints[h].fingers.poleContact>=.999)) continue
      gripping++
      gripFrames++
      // Cylinder radius is 34 mm; check the real skinned bone positions
      // rather than the synthetic IK targets used by the animation.
      for(const finger of arm.bones.slice(1)){
        for(const joint of finger.slice(1)){
          const d=radial(joint.getWorldPosition(new T.Vector3()))
          assert.ok(d>=.035&&d<=.052,dancer.name+' grip joint '+frame+' radius '+d)
        }
      }
      const thumb=radial(arm.bones[0][2].getWorldPosition(new T.Vector3()))
      assert.ok(thumb>=.034&&thumb<=.048,dancer.name+' thumb grip '+frame+' radius '+thumb)
    }
    if(gripping===2) dualGripFrames++

  }
  assert.ok(gripFrames>800 && dualGripFrames>25,dancer.name+' grip coverage')
  console.log('PASS:',dancer.name,'skin and clothing topology; 1500 animation frames; '+gripFrames+' gripping hands, '+dualGripFrames+' two-hand frames')
}

// Exercise movement transitions using the same rig as the escort and remote players.
const walker=actors.avatar(0,0,0xa14675,true,false,'guest')
let plantedFrames=0, maxContactError=0
for(let frame=0;frame<540;frame++){
  const dt=1/60
  const moving=frame>=30&&frame<240
  const yaw=frame<135?0:Math.PI/2
  if(moving){walker.o.position.x+=Math.sin(yaw)*1.6*dt;walker.o.position.z+=Math.cos(yaw)*1.6*dt}
  walker.o.position.y=frame>=270&&frame<330?.65*Math.sin((frame-270)/60*Math.PI):0
  const sitting=frame>=390&&frame<450?Math.min(1,(frame-390)/20):frame>=450?Math.max(0,1-(frame-450)/20):0
  const previous=walker.gait?.feet.map(f=>f&&{position:f.position.clone(),swing:f.swing})
  actors.locomotion(walker,moving,yaw,dt,sitting)
  actors.expression(walker,frame*1000/60)
  scene.updateMatrixWorld(true)
  walker.human.mesh.skeleton.update()
  assert.ok(walker.human.mesh.skeleton.boneMatrices.every(Number.isFinite),'Locomotion frame '+frame)
  if(moving&&previous){
    for(const [index,foot] of walker.gait.feet.entries()){
      if(previous[index]&&!previous[index].swing&&!foot.swing&&!foot.recovering){
        assert.ok(foot.position.distanceTo(previous[index].position)<1e-8,'Stance contact target moved')
        const actual=walker.human.legs[index].foot.getWorldPosition(new T.Vector3())
        maxContactError=Math.max(maxContactError,actual.distanceTo(foot.position))
        plantedFrames++
      }
    }
  }
}
assert.ok(plantedFrames>80)
assert.ok(maxContactError<.02,'Unreachable stance target: '+maxContactError)
for(const [variant,speed] of [['staff',1.6],['guest',1.6],['staff',3.4],['guest',3.4]]){
  const actor=actors.avatar(0,0,0x752248,true,false,variant)
  let samples=0,maxError=0,releases=0
  for(let frame=0;frame<300;frame++){
    const dt=1/60,yaw=frame<150?0:Math.PI/2
    const previous=actor.gait?.feet.map(f=>f&&{position:f.position.clone(),swing:f.swing})
    actor.o.position.x+=Math.sin(yaw)*speed*dt
    actor.o.position.z+=Math.cos(yaw)*speed*dt
    actors.locomotion(actor,true,yaw,dt,0)
    actors.expression(actor,frame*1000/60)
    scene.updateMatrixWorld(true)
    for(const [index,foot] of actor.gait.feet.entries()){
      if(foot.recovering) releases++
      if(!previous?.[index]||previous[index].swing||foot.swing||foot.recovering) continue
      assert.ok(foot.position.distanceTo(previous[index].position)<1e-8,'Stance moved')
      const actual=actor.human.legs[index].foot.getWorldPosition(new T.Vector3())
      maxError=Math.max(maxError,actual.distanceTo(foot.position));samples++
    }
  }
  assert.ok(samples>70,variant+' '+speed+' insufficient stance samples')
  assert.ok(releases<30,variant+' '+speed+' excessive foot release '+releases)
  assert.ok(maxError<.035,variant+' '+speed+' max stance error '+maxError)
  console.log('PASS:',variant,speed+' m/s',samples+' planted frames','max ankle error',maxError.toFixed(4),'releases',releases)
}
// Sample actual skinned palm surfaces around the wrist-to-middle-finger
// landmarks, not the IK targets. Measure closest vertex distance as well as
// signed horizontal separation in the canonical camera/body frame.
function palmContact(mesh){
  mesh.skeleton.update()
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes
  const palms=['L','R'].map(side=>{
    const wrist=mesh.skeleton.bones.find(x=>x.name==='wrist.'+side)
    const middle=mesh.skeleton.bones.find(x=>x.name==='finger3-1.'+side)
    const center=wrist.getWorldPosition(new T.Vector3()).lerp(middle.getWorldPosition(new T.Vector3()),.55)
    const ix=mesh.skeleton.bones.indexOf(wrist),points=[]
    for(let i=0;i<position.count;i++){
      let weight=0
      for(let j=0;j<4;j++) if(skinIndex.getComponent(i,j)===ix) weight+=skinWeight.getComponent(i,j)
      if(weight<.55) continue
      const point=mesh.localToWorld(mesh.getVertexPosition(i,new T.Vector3()))
      if(point.distanceTo(center)<.055) points.push(point)
    }
    assert.ok(points.length>100,'Sufficient palm vertex samples')
    return {center,points,min:Math.min(...points.map(p=>p.x)),max:Math.max(...points.map(p=>p.x))}
  }).sort((a,b)=>a.center.x-b.center.x)
  let nearest=Infinity
  for(const a of palms[0].points) for(const b of palms[1].points) nearest=Math.min(nearest,a.distanceTo(b))
  return {nearest,gap:palms[1].min-palms[0].max}
}
const contactFigures=['staff','guest'].map(name=>actors.avatar(0,0,0xa14675,false,false,name))
const clapContacts=[]
for(const time of [440,540,650,1020,1530,2070]){
  const gesture={name:'clap',time,lift:1,bow:0}
  actors.firstPerson(gesture,false,null)
  scene.updateMatrixWorld(true)
  let skin
  camera.traverse(child=>{if(child.isSkinnedMesh&&!skin) skin=child})
  const palms=[palmContact(skin)]
  for(const actor of contactFigures){
    actors.pose(actor,gesture,false,0,0)
    actors.expression(actor,time)
    scene.updateMatrixWorld(true)
    palms.push(palmContact(actor.human.mesh))
  }
  if(time===440||time===650) assert.ok(palms.every(p=>p.nearest>.12),'Hands open between beats')
  else{
    assert.ok(palms.every(p=>p.nearest<.006&&p.gap>=-.003&&p.gap<=.006),JSON.stringify(palms))
    clapContacts.push(...palms.map(p=>p.nearest))
  }
}
console.log('PASS: first-person, male and female clap skin contact; peak max nearest vertex gap:',Math.max(...clapContacts).toFixed(4),'m')
for(const name of ['clap','wave','cheer','bow','smoke']){
  for(let time=0;time<2500;time+=40){
    actors.firstPerson({name,time,lift:1,bow:name==='bow'?.6:0},false,null)
    scene.updateMatrixWorld(true)
    const meshes=[]
    camera.traverse(child=>{if(child.isSkinnedMesh) meshes.push(child)})
    assert.ok(meshes.length>=2)
    for(const mesh of meshes){
      const position=mesh.getVertexPosition(mesh.geometry.index.getX(20),new T.Vector3())
      assert.ok(position.toArray().every(Number.isFinite),name+' skinned hand')
      mesh.skeleton.update()
      assert.ok(mesh.skeleton.boneMatrices.every(Number.isFinite),name+' '+time)
    }
  }
}
for(const name of Object.keys(models)){
  const human=makeHuman(0x75314c,name,0)
  const headSurfaces=human.mesh.children.filter(child=>child.isSkinnedMesh).slice(1)
  assert.equal(headSurfaces.length,1,name+' head materials')
  human.joints.head.rotation.y=.35
  human.mesh.updateMatrixWorld(true)
  human.mesh.skeleton.update()
  const position=new T.Vector3()
  for(const part of headSurfaces){
    assert.equal(part.skeleton,human.mesh.skeleton)
    assert.deepEqual(Object.keys(part.morphTargetDictionary),['blink','smile','brow'])
    const {position:basePosition}=part.geometry.attributes
    const [blinkDelta,smileDelta,browDelta]=part.geometry.morphAttributes.position
    for(const delta of [blinkDelta,smileDelta,browDelta]){
      assert.ok(delta.array.every(Number.isFinite),name+' finite face deltas')
      assert.ok(delta.array.some(v=>Math.abs(v)>.001),name+' face morph actually moves geometry')
      assert.ok(delta.array.every(v=>Math.abs(v)<.025),name+' bounded facial motion')
    }
    let vertex=0
    for(let i=1;i<blinkDelta.count;i++) if(Math.abs(blinkDelta.getY(i))>Math.abs(blinkDelta.getY(vertex))) vertex=i
    human.animateFace(0,0)
    const open=part.getVertexPosition(vertex,new T.Vector3())
    human.animateFace(0,0,.5,.025,.01,-.015,.009)
    assert.equal(part.morphTargetInfluences[2],.5)
    assert.equal(part.material.userData.gaze.left.x,.025)
    assert.equal(part.material.userData.gaze.right.x,-.015)
    human.animateFace(1,.4)
    assert.equal(part.material.userData.gaze.left.length(),0)
    const closed=part.getVertexPosition(vertex,new T.Vector3())
    assert.ok(open.distanceTo(closed)>.004,name+' live morph deform')
    human.animateFace(0,0)
    assert.ok(open.distanceTo(part.getVertexPosition(vertex,new T.Vector3()))<1e-8,name+' morph reset')

    const {normal,skinWeight,skinIndex}=part.geometry.attributes
    for(let i=0;i<normal.count;i++){
      const n=new T.Vector3().fromBufferAttribute(normal,i)
      assert.ok(Math.abs(n.length()-1)<1e-5,name+' portrait normal')
      let sum=0
      for(let j=0;j<4;j++){
        const weight=skinWeight.getComponent(i,j)
        assert.ok(Number.isFinite(weight)&&weight>=0&&weight<=1)
        if(weight>0) assert.ok(skinIndex.getComponent(i,j)<human.mesh.skeleton.bones.length)
        sum+=weight
      }
      assert.ok(Math.abs(sum-1)<1e-6,name+' portrait neck weights')
    }

    part.getVertexPosition(0,position)
    assert.ok(position.toArray().every(Number.isFinite),name+' head pose')
  }
  human.dispose()
}
console.log('PASS: all portrait normals, skin weights, blink/smile morphs, timing and nonlinear collar transform finite differences')
console.log('PASS: walk, turn, jump, sit/stand, stance targets and first-person gesture transforms; planted frames:',plantedFrames,'max contact error:',maxContactError.toFixed(3))

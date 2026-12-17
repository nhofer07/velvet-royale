import * as T from '/three.module.min.js'

const down=new T.Vector3(0,-1,0)
const sideNames=['L','R']
const tone=[
  [0xc89778,0x342321,0x4f3424],[0xa57153,0x31201e,0x39211b],
  [0xe0ac91,0x553320,0x496b53],[0x85543e,0x201c24,0x35231d],
  [0xbc836c,0x29232a,0x514b38]
]
const vector=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

function decode(text,Type){
  return new Type(Uint8Array.from(atob(text),character=>character.charCodeAt(0)).buffer)
}

function meshGeometry(data){
  const geometry=new T.BufferGeometry()
  const raw=decode(data.vertex,Int16Array)
  geometry.setAttribute('position',new T.BufferAttribute(Float32Array.from(raw,value=>value*.0001),3))
  geometry.setAttribute('skinIndex',new T.BufferAttribute(decode(data.skin,Uint8Array),4))
  geometry.setAttribute('skinWeight',new T.BufferAttribute(Float32Array.from(decode(data.weight,Uint8Array),value=>value/255),4))
  geometry.setIndex(new T.BufferAttribute(decode(data.faces,Uint16Array),1))
  let start=0
  data.groups.forEach((count,index)=>{
    if(count) geometry.addGroup(start,count,index)
    start+=count
  })
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  geometry.boundingSphere.radius+=.42
  shadeSkin(geometry,data)
  return geometry
}

function shadeSkin(geometry,data){
  const pos=geometry.getAttribute('position')
  const colors=new Float32Array(pos.count*3).fill(1)
  const [mx,my,mz]=data.mouth
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
    const lip=Math.exp(-((x-mx)**2/.00045+(y-my)**2/.000038+(z-mz)**2/.00018))
    const cheek=Math.exp(-((Math.abs(x)-.046)**2/.0010+(y-my-.050)**2/.00035+(z-mz+.027)**2/.0009))
    const shadow=Math.exp(-((z-.035)**2/.005+(y-my+.02)**2/.011))
    colors[i*3]=1-lip*.13-shadow*.039
    colors[i*3+1]=1-lip*.47-cheek*.10-shadow*.063
    colors[i*3+2]=1-lip*.31-cheek*.04-shadow*.054
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
}

function makeHeadDecor(anchor,model,index,dancer,material,irisColor){
  const bonePosition=model.points.head
  const decoration=new T.Group()
  decoration.position.copy(bonePosition).negate()
  anchor.add(decoration)
  const hairMaterial=new T.MeshStandardMaterial({color:material,roughness:.48,metalness:.015,side:T.DoubleSide})
  const sphere=new T.SphereGeometry(1,20,12)
  const addOval=(parent,material,x,y,z,w,h,d)=>{
    const part=new T.Mesh(sphere,material)
    part.position.set(x,y,z)
    part.scale.set(w,h,d)
    parent.add(part)
    return part
  }
  const iris=new T.MeshStandardMaterial({color:irisColor,roughness:.23})
  const pupil=new T.MeshStandardMaterial({color:0x151219,roughness:.21})
  const eyes=model.eyes.map(([x,y,z])=>{
    const eye=new T.Group()
    eye.position.set(x,y,z)
    const offset=.015
    addOval(eye,iris,0,0,offset,.0059,.0059,.0019)
    addOval(eye,pupil,0,0,offset+.0016,.0026,.0026,.00085)
    decoration.add(eye)
    return eye
  })
  for(const [x,y,z] of model.eyes){
    const swatch=hairMaterial.clone()
    const browPoints=[[-.020,-.002],[-.008,.003],[.005,.004],[.017,-.001]]
    const curve=new T.CatmullRomCurve3(browPoints.map(([dx,dy])=>vector(x+dx,y+.022+dy,z+.008-Math.abs(dx)*.24)))
    decoration.add(new T.Mesh(new T.TubeGeometry(curve,10,.00145,5,false),swatch))
  }
  if(dancer){
    const side=index%2?1:-1
    const style=index%3
    if(style===0){
      addOval(decoration,hairMaterial,side*.046,model.height-.10,bonePosition.z-.058,.043,.115,.048).rotation.z=side*-.22
      addOval(decoration,hairMaterial,side*.057,model.height-.198,bonePosition.z-.071,.024,.094,.035).rotation.z=side*-.14
    }else if(style===1){
      for(const x of [-.070,.070]) addOval(decoration,hairMaterial,x,model.height-.145,bonePosition.z-.058,.033,.125,.049).rotation.z=x*3
    }else{
      addOval(decoration,hairMaterial,side*.014,model.height-.056,bonePosition.z-.080,.043,.056,.046)
    }
    const gold=new T.MeshStandardMaterial({color:0xd9a364,metalness:.70,roughness:.28})
    for(const x of [-.074,.074]){
      const earring=new T.Mesh(new T.TorusGeometry(.009,.0015,8,20),gold)
      earring.position.set(x,model.height-.166,bonePosition.z+.013)
      earring.rotation.y=x*3
      decoration.add(earring)
    }
  }
  const dispose=()=>{
    const geometries=new Set(), materials=new Set([hairMaterial])
    decoration.traverse(object=>{
      if(!object.isMesh) return
      geometries.add(object.geometry);materials.add(object.material)
    })
    for(const geometry of geometries) geometry.dispose()
    for(const material of materials) material.dispose()
  }
  return {eyes,dispose}
}

function basisForPalm(points,side){
  const wrist=points['wrist.'+side]
  const middle=points['finger3-1.'+side]
  const long=middle.clone().sub(wrist).normalize()
  const across=points['finger2-1.'+side].clone().sub(points['finger5-1.'+side])
  if(side==='R') across.negate()
  across.addScaledVector(long,-across.dot(long)).normalize()
  const normal=vector().crossVectors(across,long).normalize()
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(across,long,normal)).invert()
}

export function prepareHumans(data){
  const catalog=Object.fromEntries(Object.entries(data).map(([id,model])=>[id,{
    ...model, geometry:meshGeometry(model), dancer:model.dancer,
    points:Object.fromEntries(model.joints.map(([name,,point])=>[name,vector(...point)]))
  }]))

  return function createModel(color,variant,index,staff=false){
    const model=catalog[variant]
    const [skin,hair,iris]=tone[index%tone.length]
    const outfit=new T.Color(color).lerp(new T.Color(staff?0x171d24:0x353643),model.dancer?.06:staff?.64:.42)
    const materials=[
      new T.MeshStandardMaterial({color:skin,roughness:.64,vertexColors:true}),
      new T.MeshStandardMaterial({color:outfit,roughness:model.dancer?.40:.82,metalness:model.dancer?.12:.02,side:model.dancer?T.DoubleSide:T.FrontSide}),
      new T.MeshStandardMaterial({color:0x27252d,roughness:.87}),
      new T.MeshStandardMaterial({color:0x1e1a22,roughness:.42}),
      new T.MeshStandardMaterial({color:staff?0xe7d9c8:0xbeb1aa,roughness:.84}),
      new T.MeshStandardMaterial({color:0xe4ded0,roughness:.42}),
      new T.MeshStandardMaterial({color:0xe0b383,roughness:.40,metalness:.63,side:T.DoubleSide}),
      new T.MeshStandardMaterial({color:hair,roughness:.52,metalness:.015,side:T.DoubleSide})
    ]
    const mesh=new T.SkinnedMesh(model.geometry,materials)
    const bones=model.joints.map(([name])=>{const bone=new T.Bone();bone.name=name;return bone})
    const joints={}
    model.joints.forEach(([name,parent],indexInRig)=>{
      const bone=bones[indexInRig]
      bone.position.copy(model.points[name])
      if(parent<0) mesh.add(bone)
      else{
        bone.position.sub(model.points[model.joints[parent][0]])
        bones[parent].add(bone)
      }
      joints[name]=bone
    })
    mesh.updateMatrixWorld(true)
    mesh.bind(new T.Skeleton(bones))
    const {eyes,dispose:disposeHead}=makeHeadDecor(joints.head,model,index,model.dancer,hair,iris)
    const {points}=model
    const arms=sideNames.map(side=>{
      const upper=joints['upperarm01.'+side], lower=joints['lowerarm01.'+side], wrist=joints['wrist.'+side]
      const palmRest=basisForPalm(points,side)
      const flexAxis=vector(1,0,0).applyQuaternion(palmRest.clone().invert())
      const bones=Array.from({length:5},(_,finger)=>Array.from({length:3},(_,joint)=>joints['finger'+(finger+1)+'-'+(joint+1)+'.'+side]))
      return {
        upper,lower,wrist,bones,
        position:points[upper.name].clone().sub(points.spine05),
        upperLength:lower.position.length(),lowerLength:wrist.position.length(),
        upperRest:new T.Quaternion().setFromUnitVectors(lower.position.clone().normalize(),down),
        lowerRest:new T.Quaternion().setFromUnitVectors(wrist.position.clone().normalize(),down),
        palmRest,flexAxis
      }
    })
    const legs=sideNames.map(side=>{
      const thigh=joints['upperleg01.'+side], calf=joints['lowerleg01.'+side], foot=joints['foot.'+side]
      return {thigh,calf,foot,position:points[thigh.name],upperLength:calf.position.length(),lowerLength:foot.position.length(),
        upperRest:new T.Quaternion().setFromUnitVectors(calf.position.clone().normalize(),down),
        lowerRest:new T.Quaternion().setFromUnitVectors(foot.position.clone().normalize(),down)}
    })
    const dispose=()=>{
      mesh.skeleton.dispose()
      for(const material of materials) material.dispose()
      disposeHead()
    }
    return {mesh,joints,arms,legs,eyes,dispose,hip:points.spine05.y,head:points.head.clone().sub(points.spine05),
      mouth:vector(...model.mouth).sub(points.spine05),ankle:points['foot.L'].y,height:model.height}
  }
}

const combined=new T.Quaternion(), inverse=new T.Quaternion()

export function articulateHuman(figure){
  const {human,torso,head}=figure
  human.joints.spine05.position.y=torso.position.y-human.joints.root.position.y
  human.joints.spine05.quaternion.copy(torso.quaternion)
  human.joints.head.quaternion.copy(head.quaternion)
  human.arms.forEach((rig,index)=>{
    const {arm,elbow,fingers}=figure.joints[index]
    rig.upper.quaternion.copy(arm.quaternion).multiply(rig.upperRest)
    combined.copy(arm.quaternion).multiply(elbow.quaternion)
    rig.lower.quaternion.copy(combined).multiply(rig.lowerRest).premultiply(inverse.copy(rig.upper.quaternion).invert())
    combined.multiply(fingers.palm.quaternion).multiply(rig.palmRest)
    inverse.copy(rig.upper.quaternion).multiply(rig.lower.quaternion).invert()
    rig.wrist.quaternion.copy(combined).premultiply(inverse)
    rig.bones.forEach((finger,digit)=>{
      const bend=digit===0?fingers.thumb.rotation.x:fingers.fingers[digit-1].root.rotation.x
      const tip=digit===0?bend:fingers.fingers[digit-1].tip.rotation.x
      for(const [joint,bone] of finger.entries()){
        if(fingers.poleCurl!==undefined){
          const curl=fingers.poleCurl*(digit===0?.60:1)*(joint===0?.86:joint===1?1.19:.64)
          bone.quaternion.setFromAxisAngle(rig.flexAxis,curl)
        }else bone.rotation.x=(joint===0?bend:tip*.58)*(index===0?-1:1)
      }
    })
  })
  human.legs.forEach((rig,index)=>{
    const {leg,shin,plant}=figure.legs[index]
    rig.thigh.quaternion.copy(leg.quaternion).multiply(rig.upperRest)
    combined.copy(leg.quaternion).multiply(shin.quaternion).multiply(rig.lowerRest)
    rig.calf.quaternion.copy(combined).premultiply(inverse.copy(rig.thigh.quaternion).invert())
    if(plant) rig.foot.quaternion.copy(plant).premultiply(inverse.copy(combined).invert())
    else rig.foot.quaternion.identity()
  })
}

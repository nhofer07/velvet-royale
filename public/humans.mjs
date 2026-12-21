import * as T from '/three.module.min.js'
import {fitAvatarBody} from '/avatar-body.mjs'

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

// Small deterministic surface maps, generated once and shared by all characters.
const surfaceTextures={}
function surfaceTexture(kind){
  if(surfaceTextures[kind]) return surfaceTextures[kind]
  const size=128, pixels=new Uint8Array(size*size*4)
  let seed=kind==='skin'?9847:kind==='fabric'?7231:3109
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const noise=(seed>>>24)/255-.5
    let relief=128+noise*36
    if(kind==='fabric') relief=128+Math.sin(x*Math.PI/2)*15+Math.sin(y*Math.PI/2)*15+noise*16
    if(kind==='hair') relief=128+Math.cos(x*Math.PI/3)*36+noise*11
    const i=(y*size+x)*4
    pixels.set([relief,relief,relief,255],i)
  }
  const map=new T.DataTexture(pixels,size,size,T.RGBAFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.repeat.set(kind==='hair'?5:8,kind==='hair'?2:8)
  map.needsUpdate=true
  return surfaceTextures[kind]=map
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
  const position=geometry.getAttribute('position')
  const uv=new Float32Array(position.count*2)
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    uv[i*2]=x*1.65+z*.8+.5
    uv[i*2+1]=y*1.6
  }
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2))
  geometry.computeBoundingSphere()
  geometry.boundingSphere.radius+=.42
  shadeSkin(geometry,data)
  if(data.dancer) softTissueMorphs(geometry,data)
  else bodyShapeMorph(geometry,data)
  return geometry
}

function softTissueMorphs(geometry,data){
  const pos=geometry.getAttribute('position')
  const hip=data.joints.find(([name])=>name==='root')[2][1]
  const chest=data.joints.find(([name])=>name==='spine01')[2][1]-.04
  const restNormals=geometry.getAttribute('normal')
  const directions=[
    {y:chest,z:.142,side:.080,width:.083,height:.107,depth:.087,bulge:.20},
    {y:hip-.015,z:-.082,side:.096,width:.106,height:.132,depth:.097,bulge:-.30}
  ]
  geometry.morphTargetsRelative=true
  geometry.morphAttributes.position=[]
  geometry.morphAttributes.normal=[]
  for(const region of directions){
    const offsets=new Float32Array(pos.count*3)
    const shape=geometry.clone()
    const deformed=shape.getAttribute('position')
    for(let i=0;i<pos.count;i++){
      const lateral=(Math.abs(pos.getX(i))-region.side)/region.width
      const vertical=(pos.getY(i)-region.y)/region.height
      const depth=(pos.getZ(i)-region.z)/region.depth
      const mask=Math.max(0,1-lateral**2-vertical**2-depth**2)**2
      const y=.035*mask, z=y*region.bulge
      offsets.set([0,y,z],i*3)
      deformed.setXYZ(i,pos.getX(i),pos.getY(i)+y,pos.getZ(i)+z)
    }
    shape.computeVertexNormals()
    const normals=Float32Array.from(shape.getAttribute('normal').array,(value,i)=>value-restNormals.array[i])
    geometry.morphAttributes.position.push(new T.BufferAttribute(offsets,3))
    geometry.morphAttributes.normal.push(new T.BufferAttribute(normals,3))
    shape.dispose()
  }
}

function bodyShapeMorph(geometry,data){
  const {position,skinWeight,skinIndex}=geometry.attributes
  const hip=data.joints.find(([name])=>name==='root')[2][1]
  const offsets=new Float32Array(position.count*3)
  for(let i=0;i<position.count;i++){
    let torso=0
    for(let j=0;j<4;j++) if(skinIndex.getComponent(i,j)<4) torso+=skinWeight.getComponent(i,j)
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
    const volume=Math.exp(-(((y-hip-.105)/.23)**2))*Math.min(1,torso*1.35)
    const thigh=(1-Math.min(1,torso))*Math.exp(-(((y-hip+.19)/.23)**2))*(Math.abs(x)<.31?1:0)
    const front=Math.max(0,z+.025)
    offsets[i*3]=x*(volume*.81+thigh*.43)
    offsets[i*3+2]=front*(volume*1.16+thigh*.26)+Math.min(0,z)*volume*.32
  }
  geometry.morphTargetsRelative=true
  geometry.morphAttributes.position=[new T.BufferAttribute(offsets,3)]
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
    const toneVariation=.006*Math.sin(53*x+27*z)*Math.cos(45*y-12*z)
    const face=Math.exp(-((y-my-.05)**2/.005+((z-mz+.014)**2/.011)))
    const chinShade=Math.exp(-((y-my+.048)**2/.0005+(z-mz)**2/.0014))
    colors[i*3]=1-lip*.13-shadow*.039+toneVariation*.5
    colors[i*3+1]=1-lip*.47-cheek*.10-shadow*.063+toneVariation-face*.012-chinShade*.019
    colors[i*3+2]=1-lip*.31-cheek*.04-shadow*.054+toneVariation*.65-chinShade*.015
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
}

function makeHeadDecor(anchor,model,index,dancer,material,irisColor){
  const bonePosition=model.points.head
  const decoration=new T.Group()
  decoration.position.copy(bonePosition).negate()
  anchor.add(decoration)
  const hairMaterial=new T.MeshStandardMaterial({color:material,roughness:.58,metalness:.015,bumpMap:surfaceTexture('hair'),bumpScale:.0018,side:T.DoubleSide})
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
    const offset=.0169
    addOval(eye,iris,0,-.0012,offset,.0056,.0056,.0019)
    addOval(eye,pupil,0,-.0012,offset+.0016,.0024,.0024,.00085)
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
  if(side==='L') across.negate()
  across.addScaledVector(long,-across.dot(long)).normalize()
  const normal=vector().crossVectors(across,long).normalize()
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(across,long,normal)).invert()
}

const skinGroups=new Set([0,5,7])

function splitGeometry(model,firstPerson,headCut){
  const source=model.geometry
  const {skinIndex,skinWeight,position}=source.attributes
  const arms=new Set()
  if(firstPerson){
    const bones=new Set(model.joints.flatMap(([name],index)=>/^(upperarm|lowerarm|wrist|finger)/.test(name)?[index]:[]))
    for(let i=0;i<position.count;i++){
      let weight=0
      for(let j=0;j<4;j++) if(bones.has(skinIndex.getComponent(i,j))) weight+=skinWeight.getComponent(i,j)
      if(weight>.55&&Math.abs(position.getX(i))>.165) arms.add(i)
    }
  }
  return [true,false].map(isSkin=>{
    const geometry=new T.BufferGeometry()
    for(const [name,attribute] of Object.entries(source.attributes)) geometry.setAttribute(name,attribute)
    geometry.morphAttributes=source.morphAttributes
    geometry.morphTargetsRelative=true
    geometry.boundingSphere=source.boundingSphere.clone()
    const indices=[]
    for(const {start,count,materialIndex} of source.groups){
      if(skinGroups.has(materialIndex)!==isSkin||headCut&&[5,7].includes(materialIndex)) continue
      const from=indices.length
      for(let i=start;i<start+count;i+=3){
        const a=source.index.getX(i), b=source.index.getX(i+1), c=source.index.getX(i+2)
        if(headCut&&materialIndex===0&&Math.max(position.getY(a),position.getY(b),position.getY(c))>headCut) continue
        if(!firstPerson||arms.has(a)&&arms.has(b)&&arms.has(c)) indices.push(a,b,c)
      }
      if(indices.length>from) geometry.addGroup(from,indices.length-from,materialIndex)
    }
    geometry.setIndex(indices)
    return geometry
  })
}

const fabricNames={uniform:'floral_jacquard',casual:'denim_fabric_05',stage:'crepe_satin'}

export async function loadFabrics(){
  const loader=new T.TextureLoader()
  const entries=await Promise.all(Object.entries(fabricNames).map(async ([kind,name])=>{
    const maps=await Promise.allSettled(['nor_gl','rough'].map(suffix=>
      loader.loadAsync('/fabrics/'+name+'-'+suffix+'.jpg')))
    const [normalMap,roughnessMap]=maps.map(result=>{
      if(result.status!=='fulfilled') return null
      const texture=result.value
      texture.wrapS=texture.wrapT=T.RepeatWrapping
      texture.repeat.set(kind==='casual'?5:2,kind==='casual'?5:2)
      texture.anisotropy=4
      return texture
    })
    return [kind,{normalMap,roughnessMap}]
  }))
  return Object.fromEntries(entries)
}

export async function loadHeads(){
  try{
    const response=await fetch('/heads.json')
    if(!response.ok) return {}
    const data=await response.json()
    const loader=new T.TextureLoader()
    const entries=await Promise.all(Object.entries(data).map(async ([name,head])=>{
      const textures=await Promise.all(head.images.map(url=>loader.loadAsync(url)))
      textures.forEach((texture,index)=>{
        texture.flipY=false
        if(index!==1&&index!==4) texture.colorSpace=T.SRGBColorSpace
        texture.anisotropy=4
      })
      return [name,{...head,textures}]
    }))
    return Object.fromEntries(entries)
  }catch(error){
    console.warn('Kopfmodelle konnten nicht geladen werden.',error)
    return {}
  }
}

function fitHead(model,head){
  const cut=model.height-(model.dancer?.234:.248)
  const position=model.geometry.attributes.position
  let halfWidth=0, back=Infinity, front=-Infinity
  for(let i=0;i<position.count;i++){
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
    if(Math.abs(y-cut)<.007&&Math.abs(x)<.078){
      halfWidth=Math.max(halfWidth,Math.abs(x))
      back=Math.min(back,z)
      front=Math.max(front,z)
    }
  }
  const [offset,width,depth]=head.neck
  const neckIndex=model.joints.findIndex(([name])=>name==='neck01')
  const headIndex=model.joints.findIndex(([name])=>name==='head')
  const center=Number.isFinite(front+back)?(front+back)*.5:model.points.head.z-.015
  const scaleY=(model.height-cut)/(model.dancer?.222:.244)
  const scaleX=T.MathUtils.clamp(halfWidth/width,.82,1.22)
  const scaleZ=T.MathUtils.clamp((front-back)*.5/depth,.85,1.23)
  const surfaces=head.groups.map((group,index)=>{
    const geometry=new T.BufferGeometry()
    const vertices=decode(group.position,Int16Array)
    const coords=new Float32Array(vertices.length)
    const skinIndex=new Uint16Array(vertices.length/3*4)
    const skinWeight=new Float32Array(skinIndex.length)
    for(let i=0;i<vertices.length;i+=3){
      const offsetY=vertices[i+1]*.0001-head.cutoff
      const taper=Math.max(0,1-Math.max(0,offsetY)/.055)
      const sx=1+taper*(scaleX-1)
      const sz=1+taper*(scaleZ-1)
      coords[i]=vertices[i]*.0001*sx
      coords[i+1]=cut+.006+offsetY*scaleY
      coords[i+2]=center+(vertices[i+2]*.0001-offset)*sz
      const weight=index===0?T.MathUtils.smoothstep(offsetY,.008,.062):1
      const boneSlot=i/3*4
      skinIndex[boneSlot]=headIndex
      skinIndex[boneSlot+1]=neckIndex
      skinWeight[boneSlot]=weight
      skinWeight[boneSlot+1]=1-weight
    }
    geometry.setAttribute('position',new T.BufferAttribute(coords,3))
    geometry.setAttribute('normal',new T.BufferAttribute(Float32Array.from(decode(group.normal,Int16Array),n=>n/32767),3))
    if(group.uv) geometry.setAttribute('uv',new T.BufferAttribute(decode(group.uv,Uint16Array),2,true))
    geometry.setAttribute('skinIndex',new T.BufferAttribute(skinIndex,4))
    geometry.setAttribute('skinWeight',new T.BufferAttribute(skinWeight,4))
    geometry.setIndex(new T.BufferAttribute(decode(group.index,Uint16Array),1))
    return {...group,geometry}
  })
  return {cut:cut+.017,neckCut:{cut,center,scaleX,scaleY,scaleZ},surfaces,textures:head.textures}
}

function attachHead(parent,head,skin,hair){
  const materials=head.surfaces.map((surface,index)=>{
    const color=new T.Color().setRGB(...surface.color)
    if(index===0) color.setHex(skin)
    if(index===5) color.setHex(hair)
    const material=new T.MeshStandardMaterial({
      color,roughness:surface.roughness,metalness:0,
      map:head.textures[surface.map]??null,normalMap:head.textures[surface.normalMap]??null,
      side:surface.doubleSided?T.DoubleSide:T.FrontSide
    })
    const mesh=new T.SkinnedMesh(surface.geometry,material)
    mesh.frustumCulled=false
    mesh.bind(parent.skeleton,parent.bindMatrix)
    parent.add(mesh)
    return material
  })
  return {eyes:[],dispose:()=>materials.forEach(material=>material.dispose())}
}

export function prepareHumans(data,fabrics={},heads={}){
  const catalog=Object.fromEntries(Object.entries(data).map(([id,model])=>[id,{
    ...model, geometry:meshGeometry(model), dancer:model.dancer,
    points:Object.fromEntries(model.joints.map(([name,,point])=>[name,vector(...point)]))
  }]))

  return function createModel(color,variant,index,staff=false,firstPerson=false){
    const model=catalog[variant]
    const [skin,hair,iris]=tone[index%tone.length]
    const fabric=new T.Color(staff?0x111f2a:0x172239)
    const outfit=model.dancer?new T.Color(color).lerp(new T.Color(0x353643),.06):fabric.clone().lerp(new T.Color(color),staff?.19:.24)
    const {normalMap=null,roughnessMap=null}=fabrics[model.dancer?'stage':staff?'uniform':'casual']??{}
    const cloth={
      normalMap,roughnessMap,
      normalScale:new T.Vector2(model.dancer?.42:.58,model.dancer?.42:.58),
      bumpMap:normalMap?null:surfaceTexture('fabric'),
      bumpScale:model.dancer?.00045:.0011
    }
    const trouserMaps=fabrics[staff?'uniform':'casual']??{}
    const materials=[
      new T.MeshStandardMaterial({color:skin,roughness:.68,vertexColors:true,bumpMap:surfaceTexture('skin'),bumpScale:.00052}),
      new T.MeshStandardMaterial({color:outfit,roughness:model.dancer?.53:.91,metalness:model.dancer?.035:.0,...cloth,side:model.dancer?T.DoubleSide:T.FrontSide}),
      new T.MeshStandardMaterial({color:0x27252d,roughness:.96,...trouserMaps,normalScale:new T.Vector2(.29,.29)}),
      new T.MeshStandardMaterial({color:0x1e1a22,roughness:.42}),
      new T.MeshStandardMaterial({color:staff?0xe0ded6:0xa9bbc5,roughness:.76}),
      new T.MeshStandardMaterial({color:0xc9c4b8,roughness:.47}),
      new T.MeshStandardMaterial({color:model.dancer?0xe0b383:outfit.clone().multiplyScalar(.69),roughness:.65,metalness:model.dancer?.2:.04,...cloth,side:T.DoubleSide}),
      new T.MeshStandardMaterial({color:hair,roughness:.57,metalness:.015,bumpMap:surfaceTexture('hair'),bumpScale:.0014,side:T.DoubleSide}),
      new T.MeshStandardMaterial({color:staff?0xb38952:0x3e354e,roughness:.52,metalness:.38})
    ]
    const female=model.dancer||variant==='guest'
    const template=heads[female?'female':'male']
    const head=template?(model.fittedHead??=fitHead(model,template)):null
    const key=firstPerson?'fittedArms':'fittedBody'
    if(template?.body&&!model[key]){
      model[key]=fitAvatarBody(template,model,decode,{female,firstPerson,neckCut:head.neckCut})
      const {geometry,layers}=model[key]
      if(model.dancer) softTissueMorphs(geometry,model)
      else bodyShapeMorph(geometry,model)
      for(const layer of layers){
        layer.morphAttributes=geometry.morphAttributes
        layer.morphTargetsRelative=true
      }
    }
    const fitted=model[key]
    if(fitted){
      materials[0].map=template.textures[0]
      materials[0].normalMap=template.textures[1]
      materials[0].bumpMap=null
      materials[0].vertexColors=false
      materials[0].needsUpdate=true
    }
    const [skinGeometry,clothesGeometry]=fitted?.layers??(firstPerson?
      (model.armGeometry??=splitGeometry(model,true)):(model.layers??=splitGeometry(model,false,head?.cut)))
    const mesh=new T.SkinnedMesh(skinGeometry,materials)
    const clothing=new T.SkinnedMesh(clothesGeometry,materials)
    // Skinned bounds computed before animation cannot describe every dance pose.
    mesh.frustumCulled=false
    clothing.frustumCulled=false
    mesh.add(clothing)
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
    clothing.bind(mesh.skeleton,mesh.bindMatrix)
    // Juna's body can disappear on some WebGL implementations while the
    // bone-attached hair remains visible. Keep her existing skin weights,
    // pose, and separate garments but bake those two surfaces on the CPU.
    // The usual GPU skinning path remains unchanged for other avatars.
    let updateCpuSkin=null
    let disposeCpuSkin=()=>{}
    if(variant==='jade'&&!firstPerson){
      const full=fitted?.geometry??model.geometry
      const baked=new T.BufferGeometry()
      const positions=full.attributes.position.clone()
      positions.setUsage(T.DynamicDrawUsage)
      baked.setAttribute('position',positions)
      baked.setIndex(full.index)
      baked.computeVertexNormals()
      const normals=baked.attributes.normal
      normals.setUsage(T.DynamicDrawUsage)
      const surfaces=[skinGeometry,clothesGeometry].map(source=>{
        const geometry=new T.BufferGeometry()
        geometry.setAttribute('position',positions)
        geometry.setAttribute('normal',normals)
        for(const name of ['uv','color']) if(source.hasAttribute(name)) geometry.setAttribute(name,source.attributes[name])
        geometry.setIndex(source.index)
        for(const {start,count,materialIndex} of source.groups) geometry.addGroup(start,count,materialIndex)
        const surface=new T.Mesh(geometry,materials)
        surface.frustumCulled=false
        mesh.add(surface)
        return surface
      })
      // Layers affect the individual draw call, not its attached children.
      mesh.layers.disable(0)
      clothing.layers.disable(0)
      const point=vector()
      let lastUpdate=-Infinity
      updateCpuSkin=(time,force=false)=>{
        if(!force&&time>=lastUpdate&&time-lastUpdate<1000/30-1) return
        lastUpdate=time
        mesh.updateWorldMatrix(true,true)
        mesh.updateMatrixWorld(true)
        mesh.skeleton.update()
        for(let i=0;i<positions.count;i++){
          mesh.getVertexPosition(i,point)
          positions.setXYZ(i,point.x,point.y,point.z)
        }
        positions.needsUpdate=true
        baked.computeVertexNormals()
      }
      disposeCpuSkin=()=>{
        for(const surface of surfaces) surface.geometry.dispose()
        baked.dispose()
      }
    }
    const setMorph=(index,value)=>{
      mesh.morphTargetInfluences[index]=value
      clothing.morphTargetInfluences[index]=value
    }
    const setBody=value=>{if(!model.dancer) setMorph(0,value)}
    const {eyes,dispose:disposeHead}=firstPerson?{eyes:[],dispose:()=>{}}:
      head?attachHead(mesh,head,skin,hair):makeHeadDecor(joints.head,model,index,model.dancer,hair,iris)
    const {points}=model
    const arms=sideNames.map(side=>{
      const upper=joints['upperarm01.'+side], lower=joints['lowerarm01.'+side], wrist=joints['wrist.'+side]
      const palmRest=basisForPalm(points,side)
      const flexAxis=vector(1,0,0).applyQuaternion(palmRest.clone().invert())
      const oppositionAxis=vector(0,0,1).applyQuaternion(palmRest.clone().invert())
      const bones=Array.from({length:5},(_,finger)=>Array.from({length:3},(_,joint)=>joints['finger'+(finger+1)+'-'+(joint+1)+'.'+side]))
      return {
        upper,lower,wrist,bones,
        position:points[upper.name].clone().sub(points.spine05),
        upperLength:lower.position.length(),lowerLength:wrist.position.length(),
        upperRest:new T.Quaternion().setFromUnitVectors(lower.position.clone().normalize(),down),
        lowerRest:new T.Quaternion().setFromUnitVectors(wrist.position.clone().normalize(),down),
        palmRest,flexAxis,oppositionAxis,side
      }
    })
    const legs=sideNames.map(side=>{
      const thigh=joints['upperleg01.'+side], calf=joints['lowerleg01.'+side], foot=joints['foot.'+side]
      return {thigh,calf,foot,position:points[thigh.name],upperLength:calf.position.length(),lowerLength:foot.position.length(),
        upperRest:new T.Quaternion().setFromUnitVectors(calf.position.clone().normalize(),down),
        lowerRest:new T.Quaternion().setFromUnitVectors(foot.position.clone().normalize(),down)}
    })
    const dispose=()=>{
      disposeCpuSkin()
      mesh.skeleton.dispose()
      for(const material of materials) material.dispose()
      disposeHead()
    }
    return {mesh,joints,arms,legs,eyes,dispose,setMorph,setBody,updateCpuSkin,dancer:model.dancer,hip:points.spine05.y,hipDepth:points.spine05.z,head:points.head.clone().sub(points.spine05),
      mouth:vector(...model.mouth).sub(points.spine05),ankle:points['foot.L'].y,height:model.height}
  }
}

export function animateSoftTissue(human,time,enabled){
  if(!human.dancer||!enabled) return
  const springs=human.softTissue??=[
    {joint:human.joints.spine01,frequency:5.2,damping:.55,offset:0,speed:0},
    {joint:human.joints.root,frequency:4.2,damping:.62,offset:0,speed:0}
  ]
  human.mesh.updateWorldMatrix(true,true)
  const point=vector()
  for(const [index,spring] of springs.entries()){
    const y=spring.joint.getWorldPosition(point).y
    const dt=time-spring.time
    if(dt>0&&dt<.10){
      const velocity=(y-spring.y)/dt
      const omega=2*Math.PI*spring.frequency
      const acceleration=Math.max(-36,Math.min(36,(velocity-spring.velocity)/dt))
      const steps=Math.ceil(dt*120)
      const step=dt/steps
      for(let i=0;i<steps;i++){
        spring.speed+=(-acceleration-2*spring.damping*omega*spring.speed-omega**2*spring.offset)*step
        spring.offset+=spring.speed*step
      }
      spring.offset=Math.max(-.032,Math.min(.032,spring.offset))
      spring.velocity=velocity
    }else{
      spring.offset=0;spring.speed=0;spring.velocity=0
    }
    spring.y=y;spring.time=time
    human.setMorph(index,spring.offset/.035)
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
          // Calibrated against the pole in the hand's anatomical palm frame.
          // Each digit wraps according to its own length, and the thumb
          // actively opposes the other fingers instead of curling in parallel.
          const closure=fingers.poleCurl
          const gripAngles=[[0,1.28,.65],[0,.20,1.02],[0,.40,1.04],[0,.20,1.02],[1.35,.35,.72]]
          const curl=gripAngles[digit][joint]*closure
          bone.quaternion.setFromAxisAngle(rig.flexAxis,curl)
          if(digit===0&&joint===0){
            bone.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(rig.oppositionAxis,(rig.side==='L'?-1:1)*closure))
          }
        }else{
          const curl=(joint===0?bend:tip*.82)*(digit===0?.73:1)
          bone.quaternion.setFromAxisAngle(rig.flexAxis,curl)
        }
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

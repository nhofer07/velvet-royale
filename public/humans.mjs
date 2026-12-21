import * as T from '/three.module.min.js'
import {smoothAvatarNormals,fitAvatarBody,fitHeadPoint} from '/avatar-body.mjs'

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
    smoothAvatarNormals(shape,geometry.userData.normalSeams)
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

function splitGeometry(model,firstPerson){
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
      if(skinGroups.has(materialIndex)!==isSkin) continue
      const from=indices.length
      for(let i=start;i<start+count;i+=3){
        const a=source.index.getX(i), b=source.index.getX(i+1), c=source.index.getX(i+2)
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

export async function loadPortraits(){
  try{
    const response=await fetch('/portraits.json')
    if(!response.ok) return {}
    const data=await response.json()
    const loader=new T.TextureLoader()
    const entries=await Promise.all(Object.entries(data).map(async ([name,portrait])=>{
      const map=await loader.loadAsync(portrait.texture)
      map.colorSpace=T.SRGBColorSpace
      map.flipY=false
      map.anisotropy=4
      const eyeMap=portrait.eyePatch?await loader.loadAsync(portrait.eyePatch):null
      if(eyeMap){eyeMap.colorSpace=T.SRGBColorSpace;eyeMap.flipY=false}
      return [name,{...portrait,map,eyeMap}]
    }))
    return Object.fromEntries(entries)
  }catch(error){
    console.warn('Porträtmodelle konnten nicht geladen werden.',error)
    return {}
  }
}

// The collar taper is a non-uniform, height-dependent deformation.
// Transport the source normal through its inverse-transpose Jacobian so
// the normal still describes the actual surface under the casino lighting.
export function fitPortraitVertex(x,y,z,nx,ny,nz,scale,collarX,collarZ,cut,center,position,normal){
  const t=T.MathUtils.clamp((y-.07)/.31,0,1)
  const collar=1-t*t*(3-2*t)
  const derivative=-6*t*(1-t)/.31
  const sx=T.MathUtils.lerp(scale,collarX,collar)
  const sz=T.MathUtils.lerp(scale,collarZ,collar)
  position.set(x*sx,cut-.006+y*scale,center+z*sz)
  const nX=nx/sx, nZ=nz/sz
  const dxdy=x*(collarX-scale)*derivative
  const dzdy=z*(collarZ-scale)*derivative
  normal.set(nX,(ny-dxdy*nX-dzdy*nZ)/scale,nZ).normalize()
}

// Landmarks measured on the intact CC0 scans in source-space front views.
// This is a conservative deformation of the scanned surface, not a fully
// rigged eye socket. It gives the existing cast a visible blink and smile
// while a separate eyeball/eyelid asset remains a future upgrade.
const portraitLandmarks={
  asian:{eye:[.214,.142,.125,.041,.045],mouth:[.157,-.284,1]},
  short:{eye:[.212,.171,.125,.039,.045],mouth:[.151,-.220,1]},
  european:{eye:[.221,.198,.128,.037,.044],mouth:[.158,-.216,1]},
  man:{eye:[.196,.230,.115,.029,.035],mouth:[.145,-.212,.70]}
}
export function portraitExpressionPoint(name,expression,x,y,z,out){
  const {eye,mouth}=portraitLandmarks[name]
  const smooth=(value,a,b)=>T.MathUtils.smoothstep(value,a,b)
  if(expression==='blink'){
    const [eyeX,eyeY,width,lo,hi]=eye
    const u=Math.abs(Math.abs(x)-eyeX)/width
    if(u>=1||z<=.18) return out.set(x,y,z)
    const shape=Math.sqrt(Math.max(0,1-u*u))
    const lower=eyeY-lo*shape, upper=eyeY+hi*shape, seam=eyeY-lo*.40*shape
    const fade=smooth(shape,0,.35)*smooth(z,.18,.36)*.96
    let dy=seam-y
    if(y<lower) dy=(seam-lower)*smooth(y,eyeY-.12,lower)
    else if(y>upper) dy=(seam-upper)*(1-smooth(y,upper,eyeY+.12))
    return out.set(x,y+dy*fade,z)
  }
  if(expression==='brow'){
    const [eyeX,eyeY]=eye
    const w=Math.exp(-(((Math.abs(x)-eyeX)/.136)**2+((y-eyeY-.132)/.058)**2))*smooth(z,.20,.42)
    return out.set(x,y+.022*w,z+.004*w)
  }
  if(expression==='smile'){
    const [mx,my,amount]=mouth
    const w=Math.exp(-(((Math.abs(x)-mx)/.075)**2+((y-my)/.075)**2))*smooth(z,.25,.48)*amount
    return out.set(x+Math.sign(x)*.012*w,y+.032*w,z-.003*w)
  }
  return out.set(x,y,z)
}

function addPortraitMorphs(geometry,name,vertices,sourceNormals,fit){
  geometry.morphTargetsRelative=true
  geometry.morphAttributes.position=[]
  geometry.morphAttributes.normal=[]
  const base=geometry.attributes.position, baseNormal=geometry.attributes.normal
  const src=vector(), n=vector(), warped=vector(), tangent=vector(), other=vector(),
    a=vector(),b=vector(),c=vector(),d=vector(), tmp=vector(), fitted=vector(), fittedNormal=vector()
  const e=.0002
  for(const expression of ['blink','smile','brow']){
    const delta=new Float32Array(vertices.length), normals=new Float32Array(vertices.length)
    const warp=(p,out)=>portraitExpressionPoint(name,expression,p.x,p.y,p.z,out)
    for(let i=0;i<base.count;i++){
      src.fromArray(vertices,i*3).multiplyScalar(.0001)
      warp(src,warped)
      if(warped.distanceToSquared(src)<1e-12) continue
      n.fromArray(sourceNormals,i*3).normalize()
      // Transport source normals using central differences of two tangents.
      // Preserves smooth normals across separated UV islands.
      tangent.crossVectors(n,Math.abs(n.y)<.8?vector(0,1,0):vector(1,0,0)).normalize()
      other.crossVectors(n,tangent).normalize()
      warp(tmp.copy(src).addScaledVector(tangent,e),a)
      warp(tmp.copy(src).addScaledVector(tangent,-e),b)
      warp(tmp.copy(src).addScaledVector(other,e),c)
      warp(tmp.copy(src).addScaledVector(other,-e),d)
      n.crossVectors(a.sub(b),c.sub(d)).normalize()
      fit(warped,n,fitted,fittedNormal)
      delta.set([fitted.x-base.getX(i),fitted.y-base.getY(i),fitted.z-base.getZ(i)],i*3)
      normals.set([fittedNormal.x-baseNormal.getX(i),fittedNormal.y-baseNormal.getY(i),fittedNormal.z-baseNormal.getZ(i)],i*3)
    }
    const positions=new T.BufferAttribute(delta,3), normalsAttribute=new T.BufferAttribute(normals,3)
    positions.name=normalsAttribute.name=expression
    geometry.morphAttributes.position.push(positions)
    geometry.morphAttributes.normal.push(normalsAttribute)
  }
}

function fitPortrait(portrait,template,head,model,name){
  const vertices=decode(portrait.position,Int16Array)
  const [cut,center,width,depth]=portrait.neck
  const neck=head.neckCut
  const [,sourceWidth,sourceDepth]=template.neck
  const scale=model.height*.091
  const widthAtCollar=sourceWidth*neck.scaleX
  const depthAtCollar=sourceDepth*neck.scaleZ
  const coords=new Float32Array(vertices.length)
  const sourceNormals=decode(portrait.normal,Int8Array)
  const normals=new Float32Array(vertices.length)
  const point=vector(), normal=vector()
  const indices=new Uint16Array(vertices.length/3*4)
  const weights=new Float32Array(indices.length)
  const blend=new Float32Array(vertices.length/3)
  const hairMask=new Float32Array(blend.length)
  for(let i=0;i<vertices.length;i+=3){
    const y=vertices[i+1]*.0001-cut
    fitPortraitVertex(vertices[i]*.0001,y,vertices[i+2]*.0001-center,
      sourceNormals[i]/127,sourceNormals[i+1]/127,sourceNormals[i+2]/127,
      scale,widthAtCollar*1.10/width,depthAtCollar*1.04/depth,neck.cut,neck.center,point,normal)
    point.toArray(coords,i)
    normal.toArray(normals,i)
    const slot=i/3*4
    indices[slot]=neck.headIndex
    indices[slot+1]=neck.neckIndex
    weights[slot]=T.MathUtils.smoothstep(y,.08,.42)
    weights[slot+1]=1-weights[slot]
    blend[i/3]=T.MathUtils.smoothstep(y,.018,.37)
    const sourceY=vertices[i+1]*.0001, sourceZ=vertices[i+2]*.0001
    hairMask[i/3]=Math.max(T.MathUtils.smoothstep(sourceY,.54,.73),
      (1-T.MathUtils.smoothstep(sourceZ,-.44,-.16))*T.MathUtils.smoothstep(sourceY,-.25,.25))

  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(coords,3))
  geometry.setAttribute('normal',new T.BufferAttribute(normals,3))
  geometry.setAttribute('uv',new T.BufferAttribute(Float32Array.from(decode(portrait.uv,Uint16Array),n=>n/4095),2))
  geometry.setAttribute('skinIndex',new T.BufferAttribute(indices,4))
  geometry.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  geometry.setAttribute('portraitBlend',new T.BufferAttribute(blend,1))
  geometry.setAttribute('hairMask',new T.BufferAttribute(hairMask,1))
  geometry.setAttribute('faceSource',new T.BufferAttribute(Float32Array.from(vertices,v=>v*.0001),3))
  geometry.setIndex(new T.BufferAttribute(decode(portrait.indices,Uint16Array),1))
  addPortraitMorphs(geometry,name,vertices,sourceNormals,(p,n,out,normal)=>
    fitPortraitVertex(p.x,p.y-cut,p.z-center,n.x,n.y,n.z,scale,
      widthAtCollar*1.10/width,depthAtCollar*1.04/depth,neck.cut,neck.center,out,normal))
  return {geometry,map:portrait.map,eyeMap:portrait.eyeMap,name}
}

function attachPortrait(parent,portrait,tone,variant){
  const material=new T.MeshStandardMaterial({map:portrait.map,roughness:.70})
  const gazeLeft=new T.Vector2(),gazeRight=new T.Vector2()
  const [eyeX,eyeY,width,lo,hi]=portraitLandmarks[portrait.name].eye
  // The atlas is a calibrated frontal projection of the original scan, not
  // a generic painted iris. Fade the inverse warp before reaching either lid.
  const eyeShape=new T.Vector4(eyeX,eyeY,width*.90,(lo+hi)*.54)
  material.userData.gaze={left:gazeLeft,right:gazeRight}
  material.customProgramCacheKey=()=>portrait.eyeMap?'portrait-eye-atlas-v1':'portrait-scan-v1'
  material.onBeforeCompile=shader=>{
    shader.uniforms.neckTone={value:new T.Color(tone)}
    if(portrait.eyeMap){
      shader.uniforms.eyeAtlas={value:portrait.eyeMap}
      shader.uniforms.eyeShape={value:eyeShape}
      shader.uniforms.gazeLeft={value:gazeLeft}
      shader.uniforms.gazeRight={value:gazeRight}
      shader.vertexShader='attribute vec3 faceSource; varying vec3 vFaceSource;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFaceSource = faceSource;')
      shader.fragmentShader='uniform sampler2D eyeAtlas; uniform vec4 eyeShape; uniform vec2 gazeLeft; uniform vec2 gazeRight; varying vec3 vFaceSource;\n'+shader.fragmentShader
    }
    shader.uniforms.patchCorrection={value:variant==='jade'?1:0}
    const tint=variant==='amber'?[.86,.70,.60]:variant==='rose'?[.84,.77,.71]:[.80,.76,.72]
    shader.uniforms.faceTint={value:new T.Vector3(...tint)}
    shader.uniforms.hairTint={value:variant==='amber'?new T.Vector3(.26,.13,.087):
      variant==='rose'?new T.Vector3(.72,.57,.45):new T.Vector3(.69,.66,.64)}
    shader.vertexShader='attribute float portraitBlend; attribute float hairMask; varying float vPortraitBlend; varying float vHairMask;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPortraitBlend = portraitBlend; vHairMask = hairMask;')
    shader.fragmentShader='uniform vec3 neckTone; uniform float patchCorrection; uniform vec3 faceTint; uniform vec3 hairTint; varying float vPortraitBlend; varying float vHairMask;\n'+
      shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nvec3 portraitColor = diffuseColor.rgb; float luma = dot(portraitColor, vec3(.2126,.7152,.0722)); float chroma = max(max(portraitColor.r,portraitColor.g),portraitColor.b)-min(min(portraitColor.r,portraitColor.g),portraitColor.b); float palePatch = smoothstep(.40,.69,luma)*(1.0-smoothstep(.04,.18,chroma)); portraitColor = mix(portraitColor, neckTone, palePatch*patchCorrection*.70); diffuseColor.rgb = mix(neckTone, portraitColor * mix(faceTint, hairTint, vHairMask), vPortraitBlend);')
    if(portrait.eyeMap) shader.fragmentShader=shader.fragmentShader.replace('vec3 portraitColor = diffuseColor.rgb;',`vec3 portraitColor = diffuseColor.rgb;
      float eyeSide = sign(vFaceSource.x);
      vec2 eyeLocal = vec2(abs(vFaceSource.x)-eyeShape.x, vFaceSource.y-eyeShape.y);
      float aperture = length(eyeLocal / eyeShape.zw);
      float eyeMask = (1.0-smoothstep(.55,1.0,aperture))*smoothstep(.20,.39,vFaceSource.z);
      vec2 gaze = eyeSide < 0.0 ? gazeLeft : gazeRight;
      vec2 warped = vFaceSource.xy - gaze*eyeMask;
      vec2 atlasUV = vec2((warped.x+.44)/.88, (.40-warped.y)/.40);
      vec3 eyeColor = texture2D(eyeAtlas, atlasUV).rgb;
      portraitColor = mix(portraitColor, eyeColor, eyeMask*smoothstep(.0001,.004,length(gaze)));
    `)
  }
  const mesh=new T.SkinnedMesh(portrait.geometry,material)
  mesh.frustumCulled=false
  mesh.bind(parent.skeleton,parent.bindMatrix)
  parent.add(mesh)
  return {eyes:[],face:(blink,smile,brow=0,lx=0,ly=0,rx=0,ry=0)=>{
    mesh.morphTargetInfluences[0]=blink;mesh.morphTargetInfluences[1]=smile;mesh.morphTargetInfluences[2]=brow
    const visible=1-blink
    gazeLeft.set(T.MathUtils.clamp(lx,-.036,.036)*visible,T.MathUtils.clamp(ly,-.014,.014)*visible)
    gazeRight.set(T.MathUtils.clamp(rx,-.036,.036)*visible,T.MathUtils.clamp(ry,-.014,.014)*visible)
  },dispose:()=>material.dispose()}
}

function fitHead(model,head,female){
  const cut=model.height-(female?.249:.255)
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
  const [,width,depth]=head.neck
  const neckIndex=model.joints.findIndex(([name])=>name==='neck01')
  const headIndex=model.joints.findIndex(([name])=>name==='head')
  const center=Number.isFinite(front+back)?(front+back)*.5:model.points.head.z-.015
  const scaleY=female?1.035:1.04
  const scaleX=T.MathUtils.clamp(halfWidth/width,.82,1.22)
  const scaleZ=T.MathUtils.clamp((front-back)*.5/depth,.85,1.23)
  const neckCut={cut,center,scaleX,scaleY,scaleZ,neckIndex,headIndex,female}
  const point=vector()
  const surfaces=head.groups.map(group=>{
    const geometry=new T.BufferGeometry()
    const vertices=decode(group.position,Int16Array)
    const coords=new Float32Array(vertices.length)
    const skinIndex=new Uint16Array(vertices.length/3*4)
    const skinWeight=new Float32Array(skinIndex.length)
    for(let i=0;i<vertices.length;i+=3){
      point.fromArray(vertices,i).multiplyScalar(.0001)
      if(group.material===1||group.material===2) point.z-=.0015
      fitHeadPoint(point,head,neckCut,point).toArray(coords,i)
      skinIndex[i/3*4]=headIndex
      skinWeight[i/3*4]=1
    }
    geometry.setAttribute('position',new T.BufferAttribute(coords,3))
    geometry.setAttribute('normal',new T.BufferAttribute(Float32Array.from(decode(group.normal,Int16Array),n=>n/32767),3))
    if(group.uv) geometry.setAttribute('uv',new T.BufferAttribute(decode(group.uv,Uint16Array),2,true))
    geometry.setAttribute('skinIndex',new T.BufferAttribute(skinIndex,4))
    geometry.setAttribute('skinWeight',new T.BufferAttribute(skinWeight,4))
    geometry.setIndex(new T.BufferAttribute(decode(group.index,Uint16Array),1))
    return {...group,geometry}
  })
  return {neckCut,surfaces,textures:head.textures}
}

function attachHead(parent,head,hair){
  const materials=head.surfaces.map(surface=>{
    const color=new T.Color().setRGB(...surface.color)
    if(surface.material===1) color.multiplyScalar(.62)
    if(surface.material===5) color.setHex(hair)
    const material=new T.MeshStandardMaterial({
      color,roughness:surface.material===1?.36:surface.roughness,metalness:0,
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

export function prepareHumans(data,fabrics={},heads={},portraits={}){
  const catalog=Object.fromEntries(Object.entries(data).map(([id,model])=>[id,{
    ...model,variant:id, geometry:meshGeometry(model), dancer:model.dancer,
    points:Object.fromEntries(model.joints.map(([name,,point])=>[name,vector(...point)]))
  }]))

  return function createModel(color,variant,index,staff=false,firstPerson=false){
    const model=catalog[variant]
    // A cast member's complexion must not be derived from the RGB value of
    // their outfit. Match the fixed portrait identities to the body palette.
    const complexion=({amber:1,jade:3,rose:2})[variant]??index%tone.length
    const [skin,hair,iris]=tone[complexion]
    const fabric=new T.Color(staff?0x111f2a:0x172239)
    const outfit=model.dancer?new T.Color(color).lerp(new T.Color(0x261423),.27):fabric.clone().lerp(new T.Color(color),staff?.19:.24)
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
      new T.MeshStandardMaterial({color:outfit,roughness:model.dancer?.58:.91,metalness:model.dancer?.025:.0,...cloth,side:model.dancer?T.DoubleSide:T.FrontSide}),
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
    const head=template?(model.fittedHead??=fitHead(model,template,female)):null
    const portraitName=({amber:'asian',jade:'short',rose:'european',staff:'man',guest:'european'})[variant]
    const portraitTemplate=!firstPerson&&portraits[portraitName]
    const portrait=head&&portraitTemplate?(model.portrait??=fitPortrait(portraitTemplate,template,head,model,portraitName)):null
    const key=firstPerson?'fittedArms':'fittedBody'
    if(template?.body&&!model[key]){
      model[key]=fitAvatarBody(template,model,decode,{female,firstPerson,neckCut:head.neckCut,portrait:Boolean(portrait)})
      const {geometry,layers}=model[key]
      if(model.dancer) softTissueMorphs(geometry,model)
      else bodyShapeMorph(geometry,model)
      for(const layer of layers){
        layer.morphAttributes=geometry.morphAttributes
        layer.morphTargetsRelative=true
      }
    }
    if(model.dancer&&model[key]?.geometry.hasAttribute('stageTrim')){
      // Opaque embroidered satin stagewear: narrow dark edging follows
      // the actual garment boundary, fine repeated stitching adds texture
      // without changing coverage or adding floating geometry.
      materials[1].onBeforeCompile=shader=>{
        shader.vertexShader='attribute float stageTrim; varying float vStageTrim; varying vec2 vStageFabric;\n'+
          shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvStageTrim=stageTrim; vStageFabric=uv;')
        shader.fragmentShader='varying float vStageTrim; varying vec2 vStageFabric;\n'+
          shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            vec2 t=vStageFabric*32.0;
            float weave=.5+.5*sin(t.x*6.283+sin(t.y*3.1416))*sin(t.y*6.283);
            float embroidery=smoothstep(.72,.93,weave)*.30;
            diffuseColor.rgb *= mix(.92-embroidery,.42,vStageTrim);
          `)
      }
      materials[1].customProgramCacheKey=()=> 'opaque-stage-embroidery-v1'
    }
    // A continuous lapel/shirt mask replaces the former stair-stepped
    // material assignment per triangle. All cloth stays on the same mesh.
    if(!model.dancer&&model[key]?.geometry.hasAttribute('bodySource')){
      const crown=female?1.6526:1.773
      materials[1].onBeforeCompile=shader=>{
        shader.uniforms.uniformCrown={value:crown}
        shader.uniforms.uniformShirt={value:materials[4].color}
        shader.vertexShader='attribute vec3 bodySource; varying vec3 vBodySource;\n'+
          shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBodySource=bodySource;')
        shader.fragmentShader='uniform float uniformCrown; uniform vec3 uniformShirt; varying vec3 vBodySource;\n'+
          shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            float y=vBodySource.y/uniformCrown;
            float x=abs(vBodySource.x);
            float front=smoothstep(.018,.031,vBodySource.z);
            float width=max(0.0,(y-.665)*.35);
            float shirt=(1.0-smoothstep(width-.002,width+.002,x))*smoothstep(.665,.688,y)*front;
            float lapel=(1.0-smoothstep(width+.024,width+.029,x))*smoothstep(width+.001,width+.009,x)*smoothstep(.672,.70,y)*front;
            diffuseColor.rgb=mix(diffuseColor.rgb,uniformShirt,shirt)*mix(1.0,.73,lapel);
          `)
      }
      materials[1].customProgramCacheKey=()=> 'continuous-uniform-v1'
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
      (model.armGeometry??=splitGeometry(model,true)):(model.layers??=splitGeometry(model,false)))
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
    // Some WebGL implementations intermittently drop a skinned body
    // while drawing its portrait. This occurred with Juna and Liv. Bake
    // all three stage bodies consistently, preserving the same rig and
    // garments. Other roles stay on the inexpensive GPU skinning path.
    let updateCpuSkin=null
    let disposeCpuSkin=()=>{}
    if(model.dancer&&!firstPerson){
      const full=fitted?.geometry??model.geometry
      const baked=new T.BufferGeometry()
      const positions=full.attributes.position.clone()
      positions.setUsage(T.DynamicDrawUsage)
      baked.setAttribute('position',positions)
      baked.setIndex(full.index)
      smoothAvatarNormals(baked,full.userData.normalSeams)
      const normals=baked.attributes.normal
      normals.setUsage(T.DynamicDrawUsage)
      const surfaces=[skinGeometry,clothesGeometry].map(source=>{
        const geometry=new T.BufferGeometry()
        geometry.setAttribute('position',positions)
        geometry.setAttribute('normal',normals)
        for(const name of ['uv','color','stageTrim']) if(source.hasAttribute(name)) geometry.setAttribute(name,source.attributes[name])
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
      const source=full.attributes.position.array
      const bindNormals=normals.array.slice(), posedNormals=normals.array
      const jointIndices=full.attributes.skinIndex.array,jointWeights=full.attributes.skinWeight.array
      const morphs=full.morphAttributes.position.map(attribute=>attribute.array)
      const transforms=bones.map(()=>new T.Matrix4()),boneMatrix=new T.Matrix4()
      let lastUpdate=-Infinity
      updateCpuSkin=(time,force=false)=>{
        if(!force&&time>=lastUpdate&&time-lastUpdate<1000/30-1) return
        lastUpdate=time
        mesh.updateWorldMatrix(true,true)
        mesh.updateMatrixWorld(true)
        mesh.skeleton.update()
        for(let i=0;i<transforms.length;i++){
          boneMatrix.fromArray(mesh.skeleton.boneMatrices,i*16)
          transforms[i].multiplyMatrices(mesh.bindMatrixInverse,boneMatrix).multiply(mesh.bindMatrix)
        }
        const dest=positions.array,influences=mesh.morphTargetInfluences
        for(let i=0,j=0;i<source.length;i+=3,j+=4){
          let x=source[i],y=source[i+1],z=source[i+2]
          for(let m=0;m<morphs.length;m++){
            const influence=influences[m]
            x+=influence*morphs[m][i];y+=influence*morphs[m][i+1];z+=influence*morphs[m][i+2]
          }
          let px=0,py=0,pz=0,nx=0,ny=0,nz=0
          const bx=bindNormals[i],by=bindNormals[i+1],bz=bindNormals[i+2]
          for(let k=j;k<j+4;k++){
            const w=jointWeights[k]
            if(!w) continue
            const e=transforms[jointIndices[k]].elements
            px+=w*(x*e[0]+y*e[4]+z*e[8]+e[12])
            py+=w*(x*e[1]+y*e[5]+z*e[9]+e[13])
            pz+=w*(x*e[2]+y*e[6]+z*e[10]+e[14])
            nx+=w*(bx*e[0]+by*e[4]+bz*e[8])
            ny+=w*(bx*e[1]+by*e[5]+bz*e[9])
            nz+=w*(bx*e[2]+by*e[6]+bz*e[10])
          }
          dest[i]=px;dest[i+1]=py;dest[i+2]=pz
          const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1
          posedNormals[i]=nx/length;posedNormals[i+1]=ny/length;posedNormals[i+2]=nz/length
        }
        positions.needsUpdate=true
        normals.needsUpdate=true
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
    const {eyes,face:animateFace,dispose:disposeHead}=firstPerson?{eyes:[],dispose:()=>{}}:
      portrait?attachPortrait(mesh,portrait,skin,variant):head?attachHead(mesh,head,hair):makeHeadDecor(joints.head,model,index,model.dancer,hair,iris)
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
    return {mesh,joints,arms,legs,eyes,animateFace,dispose,setMorph,setBody,updateCpuSkin,dancer:model.dancer,hip:points.spine05.y,hipDepth:points.spine05.z,head:points.head.clone().sub(points.spine05),
      mouth:vector(...model.mouth).sub(points.spine05),ankle:points['foot.L'].y,height:model.height}
  }
}

export function animateSoftTissue(human,time,enabled){
  if(!human.dancer||!enabled) return
  const springs=human.softTissue??=[
    {joint:human.joints.spine01,frequency:6.3,damping:.93,offset:0,speed:0},
    {joint:human.joints.root,frequency:6.0,damping:.96,offset:0,speed:0}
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
      spring.offset=T.MathUtils.clamp(spring.offset,-.006,.006)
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

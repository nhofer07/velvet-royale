import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import * as T from '../public/three.module.min.js'
registerHooks({resolve(specifier,context,nextResolve){
  if(/^\/(three\.module\.min\.js|humans\.mjs|effects\.mjs)$/.test(specifier)) return nextResolve(new URL('../public'+specifier,import.meta.url).href,context)
  return nextResolve(specifier,context)
}})
const {prepareHumans}=await import('../public/humans.mjs')
const {createActorRig}=await import('../public/actors.mjs')
const {revueDancers}=await import('../public/effects.mjs')
const models=JSON.parse(await readFile(new URL('../public/humans.json',import.meta.url),'utf8'))
const makeHuman=prepareHumans(models)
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
  const figure=actors.avatar(0,0,dancer.color,false,false,dancer.model)
  const {mesh:skin}=figure.human
  const clothing=skin.children.find(child=>child.isSkinnedMesh)
  assert.equal(skin.frustumCulled,false)
  assert.equal(clothing.frustumCulled,false)
  assert.equal(skin.geometry.index.count+clothing.geometry.index.count,models[dancer.model].groups.reduce((a,b)=>a+b,0))
  const pole=new T.Vector3(0,0,0)
  for(let frame=0;frame<900;frame++){
    actors.dance(figure,frame/30,pole,.185,index,.034)
    scene.updateMatrixWorld(true)
    skin.skeleton.update()
    assert.ok(skin.skeleton.boneMatrices.every(Number.isFinite),dancer.name+' '+frame)
    assert.ok(skin.morphTargetInfluences.every(Number.isFinite),dancer.name+' morph')
    for(const arm of figure.human.arms) assert.ok(arm.wrist.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite))
  }
  console.log('PASS:',dancer.name,'skin and clothing topology; 900 animation frames')
}

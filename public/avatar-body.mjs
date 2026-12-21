import * as T from '/three.module.min.js'

const vector=(...v)=>new T.Vector3(...v)
const forward=vector(0,0,1)

function frame(direction,reference){
  const x=direction.clone().normalize()
  const z=vector().crossVectors(x,reference).normalize()
  const y=vector().crossVectors(z,x)
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))
}

function transfers(body,model){
  const source=Object.fromEntries(body.skeleton.map(([name,p])=>[name,vector(...p)]))
  const target=model.points
  const indices=Object.fromEntries(model.joints.map(([name],i)=>[name,i]))
  const records={}
  const add=(name,bone,{end,oldEnd,across=forward,oldAcross=forward,center=target[bone],radius=1}={})=>{
    const from=source[name]
    const direction=end?source[end].clone().sub(from):null
    const fitted=end?oldEnd.clone().sub(center):null
    const rotation=direction?frame(fitted,oldAcross).multiply(frame(direction,across).invert()):null
    records[name]={from,center,index:indices[bone],rotation,radius,
      direction:direction?.normalize(),scale:direction?fitted.length()/source[end].distanceTo(from):1}
  }
  const pelvis=target.root.clone()
  pelvis.z=target.spine05.z
  add('Hips','root',{center:pelvis})
  add('Spine','spine05',{center:target.spine05.clone().lerp(target.spine02,.5)})
  add('Spine1','spine02')
  add('Spine2','spine01')
  add('Neck','neck01')
  add('Head','head')
  records.HeadTop_End=records.Head
  for(const [side,label] of [['L','Left'],['R','Right']]){
    const limb=name=>target[name+'.'+side]
    const bone=name=>label+name
    const span=source[bone('HandIndex1')].clone().sub(source[bone('HandPinky1')])
    const fittedSpan=limb('finger2-1').clone().sub(limb('finger5-1'))
    add(bone('Arm'),'upperarm01.'+side,{end:bone('ForeArm'),oldEnd:limb('lowerarm01'),radius:.86})
    records[bone('Shoulder')]=records[bone('Arm')]
    add(bone('ForeArm'),'lowerarm01.'+side,{end:bone('Hand'),oldEnd:limb('wrist'),radius:.86})
    add(bone('Hand'),'wrist.'+side,{end:bone('HandMiddle1'),oldEnd:limb('finger3-1'),across:span,oldAcross:fittedSpan,radius:.8})
    for(const [i,digit] of ['Thumb','Index','Middle','Ring','Pinky'].entries()){
      for(let j=1;j<=3;j++){
        const prefix='finger'+(i+1)+'-'
        const start=bone('Hand'+digit+j)
        const end=bone('Hand'+digit+(j+1))
        const here=limb(prefix+j)
        const oldEnd=j<3?limb(prefix+(j+1)):here.clone().lerp(limb(prefix+2),-.73)
        add(start,prefix+j+'.'+side,{end,oldEnd,across:span,oldAcross:fittedSpan,radius:.78})
      }
      records[bone('Hand'+digit+4)]=records[bone('Hand'+digit+3)]
    }
    const sideways=vector(side==='L'?1:-1,0,0)
    add(bone('UpLeg'),'upperleg01.'+side,{end:bone('Leg'),oldEnd:limb('lowerleg01'),across:sideways,oldAcross:sideways,radius:.88})
    add(bone('Leg'),'lowerleg01.'+side,{end:bone('Foot'),oldEnd:limb('foot'),across:sideways,oldAcross:sideways,radius:.88})
    add(bone('Foot'),'foot.'+side)
    records[bone('ToeBase')]=records[bone('Toe_End')]=records[bone('Foot')]
  }
  return body.skeleton.map(([name])=>records[name])
}

export function fitHeadPoint(vertex,template,neckCut,destination){
  const offsetY=vertex.y-template.cutoff
  const neckShare=1-T.MathUtils.smoothstep(offsetY,0,.065)
  const jaw=T.MathUtils.smoothstep(offsetY,.020,.040)*
    (1-T.MathUtils.smoothstep(offsetY,.085,.125))
  const sx=T.MathUtils.lerp(1,neckCut.scaleX,neckShare)*(1-jaw*(neckCut.female?.045:.025))
  const sz=T.MathUtils.lerp(1,neckCut.scaleZ,neckShare)
  return destination.set(vertex.x*sx,neckCut.cut+.006+offsetY*neckCut.scaleY,
    neckCut.center+(vertex.z-template.neck[0])*sz)
}

// The original and clothing vertices use the same smooth, source-space
// deformation. No skeleton length changes, no detached overlays.
export function dancerSilhouette(vertex,variant,out){
  const [chest,hip,seat]=({amber:[.032,.015,.028],jade:[.040,.020,.034],rose:[.036,.018,.031]})[variant]??[.034,.017,.030]
  const {x,y,z}=vertex
  const bell=(v,c,w)=>Math.exp(-(((v-c)/w)**2))
  const torso=1-T.MathUtils.smoothstep(Math.abs(x),.135,.19)
  const chestMask=bell(y,1.205,.082)*bell(Math.abs(x),.069,.072)*T.MathUtils.smoothstep(z,.005,.073)*torso
  const hipMask=bell(y,.875,.13)
  const seatMask=hipMask*bell(Math.abs(x),.09,.10)*T.MathUtils.smoothstep(-z,.035,.115)
  const sideMask=hipMask*T.MathUtils.smoothstep(Math.abs(x),.045,.16)*(1-T.MathUtils.smoothstep(Math.abs(x),.19,.25))
  return out.set(Math.sign(x)*hip*sideMask,0,chest*chestMask-seat*seatMask)
}

export function fitAvatarBody(template,model,decode,{female,firstPerson,neckCut,portrait=false}){
  const {body,cutoff}=template
  const sourceHip=body.skeleton.find(([name])=>name==='Hips')[1][1]
  const sourceChest=body.skeleton.find(([name])=>name==='Spine2')[1][1]
  const {points:rig}=model
  const sourceHeight=female?1.6526:1.773
  const scale=model.height/sourceHeight
  const transforms=transfers(body,model)
  const src=decode(body.position,Int16Array)
  const sourceJoints=decode(body.joints,Uint8Array)
  const sourceWeights=decode(body.weights,Uint8Array)
  const points=new Float32Array(src.length)
  const indices=new Uint16Array(sourceJoints.length)
  const weights=new Float32Array(sourceWeights.length)
  const vertex=vector(), relative=vector(), fitted=vector(), aligned=vector()
  for(let i=0;i<src.length/3;i++){
    vertex.fromArray(src,i*3).multiplyScalar(.0001)
    fitted.set(0,0,0)
    let weightSum=0
    for(let k=0;k<4;k++) weightSum+=sourceWeights[i*4+k]
    for(let k=0;k<4;k++){
      const slot=i*4+k
      const transfer=transforms[sourceJoints[slot]]
      const weight=sourceWeights[slot]/weightSum
      weights[slot]=weight
      if(!weight) continue
      indices[slot]=transfer.index
      relative.copy(vertex).sub(transfer.from)
      if(transfer.rotation){
        const along=relative.dot(transfer.direction)
        relative.multiplyScalar(transfer.radius).addScaledVector(transfer.direction,along*(transfer.scale-transfer.radius)).applyQuaternion(transfer.rotation)
      }
      fitted.addScaledVector(relative.add(transfer.center),weight)
    }
    if(model.dancer){
      // Keep the source torso and pelvis cross-sections while fitting the
      // vertical landmarks. Taper into the joint fit at shoulders and thighs.
      const rise=T.MathUtils.clamp((vertex.y-sourceHip)/(sourceChest-sourceHip),0,1)
      const coreY=T.MathUtils.lerp(rig.spine05.y,rig.spine01.y,rise)+
        (Math.min(0,vertex.y-sourceHip)+Math.max(0,vertex.y-sourceChest))*scale
      const center=T.MathUtils.lerp(rig.spine05.z,rig.spine01.z,rise)
      const lateral=1-T.MathUtils.smoothstep(Math.abs(vertex.x),.135,.19)
      const lower=T.MathUtils.smoothstep(vertex.y,sourceHip-.21,sourceHip-.055)
      const upper=1-T.MathUtils.smoothstep(vertex.y,sourceChest+.015,cutoff-.07)
      aligned.set(vertex.x*scale,coreY,vertex.z*scale+center+.018*rise)
      fitted.lerp(aligned,lateral*lower*upper)
      dancerSilhouette(vertex,model.variant,aligned)
      fitted.addScaledVector(aligned,scale)

    }
    if(!firstPerson&&Math.abs(vertex.x)<.125&&vertex.y>cutoff-.085){
      const blend=T.MathUtils.smoothstep(vertex.y,cutoff-.085,cutoff-.012)
      fitted.lerp(fitHeadPoint(vertex,template,neckCut,aligned),blend)
      const headWeight=T.MathUtils.smoothstep(vertex.y,cutoff+.006,cutoff+.063)
      const shared=T.MathUtils.smoothstep(vertex.y,cutoff-.045,cutoff-.009)
      if(shared>0){
        const merged=new Map()
        for(let k=0;k<4;k++){
          const index=indices[i*4+k]
          merged.set(index,(merged.get(index)??0)+weights[i*4+k]*(1-shared))
        }
        merged.set(neckCut.headIndex,(merged.get(neckCut.headIndex)??0)+shared*headWeight)
        merged.set(neckCut.neckIndex,(merged.get(neckCut.neckIndex)??0)+shared*(1-headWeight))
        const strongest=[...merged].sort((a,b)=>b[1]-a[1]).slice(0,4)
        const sum=strongest.reduce((total,[,weight])=>total+weight,0)
        for(let k=0;k<4;k++){
          indices[i*4+k]=strongest[k]?.[0]??0
          weights[i*4+k]=(strongest[k]?.[1]??0)/sum
        }
      }
    }
    fitted.toArray(points,i*3)
  }

  const uv=decode(body.uv,Uint16Array)
  const fabricUv=new Float32Array(src.length/3*2)
  for(let i=0;i<points.length/3;i++){
    fabricUv[i*2]=points[i*3]*1.65+points[i*3+2]*.8+.5
    fabricUv[i*2+1]=points[i*3+1]*1.6
  }
  const all=decode(body.index,Uint16Array)
  const groups=Array.from({length:9},()=>[])
  const shoulder=female?.158:.186
  const crown=female?1.6526:1.773
  const armMax=female?.652:.731
  const get=(i,component)=>src[i*3+component]*.0001
  for(let i=0;i<all.length;i+=3){
    const triangle=[all[i],all[i+1],all[i+2]]
    const x=Math.abs(triangle.reduce((sum,v)=>sum+get(v,0),0)/3)
    const y=triangle.reduce((sum,v)=>sum+get(v,1),0)/(3*crown)
    const z=triangle.reduce((sum,v)=>sum+get(v,2),0)/3
    if(firstPerson&&x<shoulder+.08) continue
    if(portrait&&triangle.every(v=>get(v,1)>cutoff+.016)) continue
    let material=0
    if(y<.052) material=3
    else if(model.dancer){
      if(i>=body.skinCount) material=1
    }else if(y<.531) material=2
    else if(x<armMax-.012&&y*crown<cutoff-.025){
      const sleeve=x>shoulder
      const shirt=!sleeve&&z>.027&&y>.676&&x<(y-.65)*.32
      material=sleeve&&x>armMax-.042||shirt?4:1
    }
    groups[material].push(...triangle)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(points,3))
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2,true))
  geometry.setAttribute('skinIndex',new T.BufferAttribute(indices,4))
  geometry.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  geometry.setIndex(Array.from(all))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const layers=[true,false].map(skin=>{
    const layer=new T.BufferGeometry()
    for(const [name,attr] of Object.entries(geometry.attributes)) layer.setAttribute(name,attr)
    if(!skin) layer.setAttribute('uv',new T.BufferAttribute(fabricUv,2))
    const faces=new Uint16Array(groups.reduce((count,triangles,material)=>
      (material===0)===skin?count+triangles.length:count,0))
    let start=0
    groups.forEach((triangles,material)=>{
      if((material===0)!==skin||!triangles.length) return
      layer.addGroup(start,triangles.length,material)
      faces.set(triangles,start)
      start+=triangles.length
    })
    layer.setIndex(new T.BufferAttribute(faces,1))
    layer.boundingSphere=geometry.boundingSphere.clone()
    return layer
  })
  return {geometry,layers}
}

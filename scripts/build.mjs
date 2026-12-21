import {cp,mkdir,readFile,writeFile} from 'node:fs/promises'
import {brotliCompressSync} from 'node:zlib'
import {contentTypes} from '../src/handler.mjs'

const root=new URL('../',import.meta.url)
const at=path=>new URL(path,root)
const assets=Object.fromEntries(await Promise.all(Object.values(contentTypes).map(async ([name,type])=>{
  if(type.startsWith('application/json')){
    const model=await readFile(at('public/'+name))
    return [name,{encoding:'br',base64:brotliCompressSync(model).toString('base64')}]
  }
  const binary=type.startsWith('image/')
  const data=await readFile(at('public/'+name),binary?'base64':'utf8')
  return [name,binary?{base64:data}:data]
})))
const modules=['public/effects.mjs','src/games.mjs','src/shared-blackjack.mjs','src/api.mjs','src/handler.mjs']
const source=await Promise.all(modules.map(async name=>(await readFile(at(name),'utf8')).replace(/^import .*\n/gm,'').replace(/^export \{.*\}\n/gm,'').replace(/^export /gm,'')))
await Promise.all([mkdir(at('dist/server/'),{recursive:true}),mkdir(at('dist/cloudflare/'),{recursive:true})])
const hostingManifest=await readFile(at('.openai/hosting.json')).catch(error=>{
  if(error.code==='ENOENT') return null
  throw error
})
if(hostingManifest){
  await mkdir(at('dist/.openai/'),{recursive:true})
  await writeFile(at('dist/.openai/hosting.json'),hostingManifest)
}
await Promise.all([
  writeFile(at('dist/server/index.js'),source.join('\n')+'\nconst assets='+JSON.stringify(assets)+';\nconst respond=handler(name=>{const asset=assets[name]; if(typeof asset==="string") return asset; const bytes=Uint8Array.from(atob(asset.base64),byte=>byte.charCodeAt(0)); return asset.encoding?{bytes,encoding:asset.encoding}:bytes},true);\nexport default {fetch(request,env){return respond(request,env.DB)}};\n'),
  writeFile(at('dist/cloudflare/index.js'),source.join('\n')+'\nconst respond=handler(()=>{throw new Error("Static asset served outside Cloudflare Assets")},true);\nexport default {fetch(request,env){return respond(request,env.DB)}};\n'),
  cp(at('drizzle/'),at('dist/drizzle/'),{recursive:true})
])

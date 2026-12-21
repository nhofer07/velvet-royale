import {cp,mkdir,readFile,writeFile} from 'node:fs/promises'
import {contentTypes} from '../src/handler.mjs'

const root=new URL('../',import.meta.url)
const at=path=>new URL(path,root)
const assets=Object.fromEntries(await Promise.all(Object.values(contentTypes).map(async ([name,type])=>{
  const binary=type.startsWith('image/')
  const data=await readFile(at('public/'+name),binary?'base64':'utf8')
  return [name,binary?{base64:data}:data]
})))
const modules=['public/effects.mjs','src/games.mjs','src/shared-blackjack.mjs','src/api.mjs','src/handler.mjs']
const source=await Promise.all(modules.map(async name=>(await readFile(at(name),'utf8')).replace(/^import .*\n/gm,'').replace(/^export \{.*\}\n/gm,'').replace(/^export /gm,'')))
await mkdir(at('dist/server/'),{recursive:true})
const hostingManifest=await readFile(at('.openai/hosting.json')).catch(error=>{
  if(error.code==='ENOENT') return null
  throw error
})
if(hostingManifest){
  await mkdir(at('dist/.openai/'),{recursive:true})
  await writeFile(at('dist/.openai/hosting.json'),hostingManifest)
}
await Promise.all([
  writeFile(at('dist/server/index.js'),source.join('\n')+'\nconst assets='+JSON.stringify(assets)+';\nconst respond=handler(name=>typeof assets[name]==="string"?assets[name]:Uint8Array.from(atob(assets[name].base64),byte=>byte.charCodeAt(0)),true);\nexport default {fetch(request,env){return respond(request,env.DB)}};\n'),
  cp(at('drizzle/'),at('dist/drizzle/'),{recursive:true})
])

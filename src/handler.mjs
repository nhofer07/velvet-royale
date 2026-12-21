import {api} from './api.mjs'

const headers={
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; frame-ancestors 'self' https://chatgpt.com https://*.chatgpt.com"
}
export const contentTypes={
  '/':['index.html','text/html; charset=utf-8'],
  '/style.css':['style.css','text/css; charset=utf-8'],
  '/app.mjs':['app.mjs','text/javascript; charset=utf-8'],
  '/realtime.mjs':['realtime.mjs','text/javascript; charset=utf-8'],
  '/humans.mjs':['humans.mjs','text/javascript; charset=utf-8'],
  '/portraits.json':['portraits.json','application/json; charset=utf-8'],
  '/heads.json':['heads.json','application/json; charset=utf-8'],
  '/humans.json':['humans.json','application/json; charset=utf-8'],
  '/fabrics/crepe_satin-nor_gl.jpg':['fabrics/crepe_satin-nor_gl.jpg','image/jpeg'],
  '/fabrics/crepe_satin-rough.jpg':['fabrics/crepe_satin-rough.jpg','image/jpeg'],
  '/fabrics/denim_fabric_05-nor_gl.jpg':['fabrics/denim_fabric_05-nor_gl.jpg','image/jpeg'],
  '/fabrics/denim_fabric_05-rough.jpg':['fabrics/denim_fabric_05-rough.jpg','image/jpeg'],
  '/fabrics/floral_jacquard-nor_gl.jpg':['fabrics/floral_jacquard-nor_gl.jpg','image/jpeg'],
  '/fabrics/floral_jacquard-rough.jpg':['fabrics/floral_jacquard-rough.jpg','image/jpeg'],
  '/avatar-body.mjs':['avatar-body.mjs','text/javascript; charset=utf-8'],
  '/actors.mjs':['actors.mjs','text/javascript; charset=utf-8'],
  '/effects.mjs':['effects.mjs','text/javascript; charset=utf-8'],
  '/world.mjs':['world.mjs','text/javascript; charset=utf-8'],
  '/three.module.min.js':['three.module.min.js','text/javascript; charset=utf-8'],
  '/THREE-LICENSE.txt':['THREE-LICENSE.txt','text/plain; charset=utf-8']
}
export function handler(asset,hosted=false){
  return async (request,db)=>{
    const {pathname}=new URL(request.url)
    try{
      if(pathname.startsWith('/api/')) return await api(request,db,hosted)
      const file=contentTypes[pathname]
      if(!file || !['HEAD','GET'].includes(request.method)) return new Response('Nicht gefunden',{status:404})
      const resource=await asset(file[0])
      const encoding=resource.encoding
      const body=request.method==='HEAD'?null:resource.bytes??resource
      return new Response(body,{encodeBody:encoding?'manual':undefined,headers:{
        ...headers,
        'Content-Type':file[1],
        ...(encoding?{'Content-Encoding':encoding}:{}),
        'Cache-Control':pathname==='/three.module.min.js'?'public, max-age=604800':'no-cache'
      }})
    }catch(error){
      console.error(error)
      return Response.json({error:'Der Spielserver meldet einen Fehler.'},{status:500,headers})
    }
  }
}

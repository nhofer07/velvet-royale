import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {mkdir,readFile,readdir} from 'node:fs/promises'
import {handler} from './src/handler.mjs'

const workDir=new URL('./data/',import.meta.url)
await mkdir(workDir,{recursive:true})
const sqlite=new DatabaseSync(process.env.VELVET_DB || new URL('velvet.sqlite',workDir))
sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)')
for(const name of (await readdir(new URL('./drizzle/',import.meta.url))).filter(name=>name.endsWith('.sql')).sort()){
  if(sqlite.prepare('SELECT name FROM migrations WHERE name=?').get(name)) continue
  sqlite.exec('BEGIN')
  try {
    sqlite.exec(await readFile(new URL('./drizzle/'+name,import.meta.url),'utf8'))
    sqlite.prepare('INSERT INTO migrations VALUES(?)').run(name)
    sqlite.exec('COMMIT')
  }catch(error){sqlite.exec('ROLLBACK');throw error}
}
const db={
  async batch(statements){
    sqlite.exec('BEGIN')
    try {
      const results=[]
      for(const statement of statements) results.push(statement.execute())
      sqlite.exec('COMMIT')
      return results
    }catch(error){sqlite.exec('ROLLBACK');throw error}
  },
  prepare(sql){
  const stmt=sqlite.prepare(sql)
  return {bind(...args){return {
    first:()=>stmt.get(...args),
    all:()=>({results:stmt.all(...args)}),
    run:()=>({meta:stmt.run(...args)}),
    execute:()=>/^\s*SELECT\b/i.test(sql)?{results:stmt.all(...args)}:{meta:stmt.run(...args)}
  }}}
}}
const respond=handler(name=>readFile(new URL('./public/'+name,import.meta.url)))
const port=Number(process.env.PORT ?? 8787)
const host=process.env.VELVET_HOST ?? '127.0.0.1'
const app=createServer(async (req,res)=>{
  try{
    let size=0
    const chunks=[]
    for await(const chunk of req){
      size+=chunk.length
      if(size>16000){res.writeHead(413);res.end();return}
      chunks.push(chunk)
    }
    const request=new Request('http://'+(req.headers.host||'localhost')+req.url,{
      method:req.method,headers:req.headers,
      body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)
    })
    const response=await respond(request,db)
    res.writeHead(response.status,Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  }catch(error){
    console.error(error)
    res.writeHead(500);res.end()
  }
})
app.listen(port,host,()=>{
  const actual=app.address().port
  console.log(`Velvet Royale · http://localhost:${actual}`)
  if(host==='0.0.0.0') for(const ips of Object.values(networkInterfaces())) for(const ip of ips??[]){
    if(ip.family==='IPv4'&&!ip.internal) console.log(`Für Freunde im selben WLAN · http://${ip.address}:${actual}`)
  }
})

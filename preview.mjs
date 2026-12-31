// Local Sites QA only. All in-memory records disappear when this process stops.
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import worker from './dist/server/index.js'
export function memory(){
 const files=new Map()
 return {
  async head(key){return files.get(key)},
  async get(key){return files.get(key)},
  async put(key,body,{onlyIf}){
   const old=files.get(key)
   if(onlyIf.etagDoesNotMatch==='*'?!!old:onlyIf.etagMatches!==old?.etag)return null
   const doc={body,etag:createHash('sha256').update(body).digest('hex')}
   files.set(key,doc)
   return doc
  }
 }
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const arg=(key,fallback)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:fallback
 const BUCKET=memory()
 createServer(async(req,res)=>{
  const chunks=[]
  for await(const c of req)chunks.push(c)
  const request=new Request('http://localhost'+req.url,{method:req.method,headers:{...req.headers,'oai-authenticated-user-id':'local'},body:chunks.length?Buffer.concat(chunks):undefined})
  const out=await worker.fetch(request,{BUCKET})
  res.writeHead(out.status,Object.fromEntries(out.headers))
  res.end(Buffer.from(await out.arrayBuffer()))
 }).listen(Number(arg('--port',process.env.PORT||5173)),arg('--host','127.0.0.1'))
}

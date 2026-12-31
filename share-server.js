// The share registry is separate from workspace JSON, exports and MCP responses.
function readerOrigin(env){
 const url=new URL(env.SHARE_READER_ORIGIN)
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Invalid reader origin')
 return url.origin
}
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
async function readJSON(doc){return new Response(doc.body).json()}
async function registry(bucket,path,edit){
 const key='sharing/'+path
 for(let i=0;i<6;i++){
  const doc=await bucket.get(key)
  const state=doc?await readJSON(doc):{serial:0,links:[]}
  if(!edit||edit(state)===false)return state
  state.serial++
  const onlyIf=doc?{etagMatches:doc.etag}:{etagDoesNotMatch:'*'}
  if(await bucket.put(key,JSON.stringify(state),{onlyIf}))return state
 }
 throw Error('share conflict')
}
function publicDashboard(board){
 const tasks=board.content.tasks
 const byId=new Map(tasks.map(t=>[t.id,t]))
 const children=new Set(tasks.flatMap(t=>t.subs.map(s=>s.taskId).filter(Boolean)))
 const seen=new Set()
 const stamp=t=>t.due?t.due+'T'+(t.dueTime||'24:00'):'~'
 function project(task,row,depth){
  if(depth>100||task?.archived||task&&seen.has(task))return null
  if(task)seen.add(task)
  const source=row||task
  const done=row?!!row.done:task.status===2
  let earliest='~'
  const subs=[]
  for(const sub of task?.subs||[]){
   const linked=byId.get(sub.taskId)
   if(sub.taskId&&!linked)continue
   const child=project(linked,sub,depth+1)
   if(!child)continue
   subs.push(child.item)
   if(!child.item.done){
    if(child.earliest<earliest)earliest=child.earliest
    if(stamp(sub)<earliest)earliest=stamp(sub)
   }
  }
  // Only fields needed by the read-only view leave the private Site.
  const item={key:task?.id||'',title:String(row?row.name:task.title),done,
   due:/^\d{4}-\d\d-\d\d$/.test(source.due)?source.due:'',subs}
  return {item,earliest,sortKey:done||earliest==='~'?stamp(source):earliest}
 }
 const roots=tasks.filter(t=>!children.has(t.id)).map(t=>project(t,null,0)).filter(Boolean)
 roots.sort((a,b)=>a.sortKey<b.sortKey?-1:a.sortKey>b.sortKey?1:0)
 return {name:String(board.name),tasks:roots.map(t=>t.item)}
}
async function publishView(env,token,body){
 if(!env.SHARE_WRITER)throw Error('unconfigured')
 const res=await fetch(readerOrigin(env)+'/publish',{method:'POST',redirect:'error',
  headers:{'Content-Type':'application/json','X-View-Key':token,'X-Share-Writer':env.SHARE_WRITER},
  body:JSON.stringify(body),signal:AbortSignal.timeout(9000)})
 if(!res.ok||await res.text()!==(body.revoked?'stopped':'saved'))throw Error('reader unavailable')
}
async function stopLink(env,path,token){
 await publishView(env,token,{revoked:true})
 await registry(env.BUCKET,path,state=>{
  state.links=state.links.filter(link=>link.token!==token)
 })
}
async function syncViews(env,path,onlyId){
 if(!env.SHARE_WRITER)return true
 const bucket=env.BUCKET
 try{
  // Reserve a generation before reading data so a slower request cannot overwrite a newer view.
  const state=await registry(bucket,path,s=>s.links.length>0)
  if(!state.links.length)return true
  const doc=await bucket.get(path)
  if(!doc)return false
  const work=await readJSON(doc)
  const updates=await Promise.allSettled(state.links.filter(l=>!onlyId||l.id===onlyId).map(async link=>{
   const matches=work.dashboards.filter(b=>b.id===link.id)
   if(matches.length!==1||link.stopping)return stopLink(env,path,link.token)
   const board=publicDashboard(matches[0])
   const hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(board)))))
   if(link.hash===hash&&!onlyId)return
   await publishView(env,link.token,{serial:state.serial,board})
   await registry(bucket,path,s=>{
    const current=s.links.find(l=>l.token===link.token)
    if(!current||current.generation>=state.serial)return false
    current.hash=hash;current.generation=state.serial
   })
  }))
  return updates.every(r=>r.status==='fulfilled')
 }catch{return false}
}
async function manageShare(req,env,path){
 if(req.method!=='POST')return response(405)
 if(!env.SHARE_WRITER)return response(503)
 const origin=req.headers.get('Origin')
 if((origin&&origin!==new URL(req.url).origin)||req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.get('Content-Type')!=='application/json')return response(403)
 let params
 try{params=await req.json()}catch{return response(400)}
 const {id,action}=params||{}
 if(action==='retry')return response(await syncViews(env,path)?200:503)
 if(typeof id!=='string'||!/^[a-z0-9]+$/i.test(id)||!['get','start','stop','refresh'].includes(action))return response(400)
 const bucket=env.BUCKET
 const doc=await bucket.get(path)
 if(!doc)return response(409)
 const work=await readJSON(doc)
 if(action!=='stop'&&work.dashboards.filter(b=>b.id===id).length!==1)return response(404)
 if(action==='start'&&params.version!==doc.etag)return response(409)
 const state=await registry(bucket,path,s=>{
  const found=s.links.find(l=>l.id===id)
  if(action==='start'&&!found)s.links.push({id,token:hex(crypto.getRandomValues(new Uint8Array(32)))})
  else if(action==='stop'&&found)found.stopping=true
  else return false
 })
 const link=state.links.find(l=>l.id===id)
 if(action==='stop'){
  if(link)await stopLink(env,path,link.token)
  return response(200,'{}',json)
 }
 if(!link)return response(200,'{}',json)
 if(link.stopping)return response(200,'{"stopping":true}',json)
 if(action!=='get'&&!await syncViews(env,path,id))return response(503)
 return response(200,JSON.stringify({url:readerOrigin(env)+'/#'+link.token,unconfirmed:action==='get'&&!link.hash}),json)
}

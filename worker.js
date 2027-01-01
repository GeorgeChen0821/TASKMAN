// Every workspace is a private, versioned JSON document, including embedded reference images.
const response=(status,body=null,headers={})=>new Response(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',...headers
}})
const json={'Content-Type':'application/json; charset=utf-8'}
function accountPage(headers){
 let name=headers.get('oai-authenticated-user-full-name')||''
 if(headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){
  try{name=decodeURIComponent(name)}catch{name=''}
 }
 const display=name.trim()||headers.get('oai-authenticated-user-email')||'我的账户'
 return html.replace('<body>',()=>`<body data-account="${encodeURIComponent(display)}">`)
}
export default {
 async fetch(req,env,ctx){
  const url=new URL(req.url)
  const user=req.headers.get('oai-authenticated-user-id')
  if(!user)return response(401,'请使用 ChatGPT 账号登录后重试。')
  if(url.pathname==='/'&&req.method==='GET')return response(200,accountPage(req.headers),{
   'Content-Type':'text/html; charset=utf-8',
   'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'self'; worker-src 'self'; connect-src 'self'; img-src data: blob:; base-uri 'none'; form-action 'none'"
  })
  if(req.method==='GET'&&Object.hasOwn(readers,url.pathname))return response(200,readers[url.pathname],{
   'Content-Type':url.pathname.endsWith('.txt')?'text/plain; charset=utf-8':'text/javascript; charset=utf-8',
   'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'none'"
  })
  const path='workspaces/'+encodeURIComponent(user)+'.json'
  const bucket=env.BUCKET
  if(url.pathname==='/mcp')return handleMcp(req,bucket,path,env)
  try{
   if(url.pathname==='/api/share')return await manageShare(req,env,path)
   if(url.pathname!=='/api/workspace')return response(404)
   if(req.method==='GET'){
    const current=req.headers.get('X-Workspace-Version')
    if(current){
     const info=await bucket.head(path)
     if((info?.etag||'empty')===current)return response(304)
    }
    const doc=await bucket.get(path)
    if(!doc)return response(200,'null',{...json,'X-Workspace-Version':'empty'})
    const work=await readJSON(doc)
    let legacy=false
    for(const {content:{tasks}} of work.dashboards){
     const before=tasks.map(deadlineKey)
     deriveDeadlines(tasks)
     if(tasks.some((t,i)=>deadlineKey(t)!==before[i]))legacy=true
    }
    // Refresh existing read-only pages on the owner's first load, without rewriting the source on read.
    if(legacy&&!current&&ctx?.waitUntil&&env.SHARE_WRITER)ctx.waitUntil(syncViews(env,path))
    return response(200,JSON.stringify(work),{...json,'X-Workspace-Version':doc.etag})
   }
   if(req.method!=='PUT')return response(405)
   if(req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.get('Content-Type')!=='application/json')return response(403)
   const version=req.headers.get('X-Workspace-Version')
   if(!version)return response(428)
   if(Number(req.headers.get('Content-Length'))>8000000)return response(413)
   let raw=await req.text()
   if(raw.length>2450000)return response(413)
   let value
   try{value=JSON.parse(raw)}catch{return response(400)}
   if(value?.version!==2||!Array.isArray(value.dashboards)||!value.dashboards.some(b=>b?.id===value.current)
     ||value.dashboards.some(b=>!Array.isArray(b?.content?.tasks)||!b.content.projects?.length))return response(400)
   for(const board of value.dashboards)deriveDeadlines(board.content.tasks)
   raw=JSON.stringify(value)
   if(raw.length>2450000)return response(413)
   const onlyIf=version==='empty'?{etagDoesNotMatch:'*'}:{etagMatches:version}
   const result=await bucket.put(path,raw,{onlyIf,httpMetadata:{contentType:'application/json'}})
   if(!result)return response(409)
   const shared=await syncViews(env,path)
   return response(200,JSON.stringify({version:result.etag,shared}),json)
  }catch{return response(503)}
 }
}

// Every workspace is a private, versioned JSON document, including embedded reference images.
const response=(status,body=null,headers={})=>new Response(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',...headers
}})
const json={'Content-Type':'application/json; charset=utf-8'}
export default {
 async fetch(req,env){
  const url=new URL(req.url)
  const user=req.headers.get('oai-authenticated-user-id')
  if(!user)return response(401,'请使用 ChatGPT 账号登录后重试。')
  if(url.pathname==='/'&&req.method==='GET')return response(200,html,{
   'Content-Type':'text/html; charset=utf-8',
   'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data: blob:; base-uri 'none'; form-action 'none'"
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
    return response(200,doc?doc.body:'null',{...json,'X-Workspace-Version':doc?.etag||'empty'})
   }
   if(req.method!=='PUT')return response(405)
   if(req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.get('Content-Type')!=='application/json')return response(403)
   const version=req.headers.get('X-Workspace-Version')
   if(!version)return response(428)
   if(Number(req.headers.get('Content-Length'))>8000000)return response(413)
   const raw=await req.text()
   if(raw.length>2450000)return response(413)
   let value
   try{value=JSON.parse(raw)}catch{return response(400)}
   if(value?.version!==2||!Array.isArray(value.dashboards)||!value.dashboards.some(b=>b?.id===value.current)
     ||value.dashboards.some(b=>!Array.isArray(b?.content?.tasks)||!b.content.projects?.length))return response(400)
   const onlyIf=version==='empty'?{etagDoesNotMatch:'*'}:{etagMatches:version}
   const result=await bucket.put(path,raw,{onlyIf,httpMetadata:{contentType:'application/json'}})
   if(!result)return response(409)
   const shared=await syncViews(env,path)
   return response(200,JSON.stringify({version:result.etag,shared}),json)
  }catch{return response(503)}
 }
}

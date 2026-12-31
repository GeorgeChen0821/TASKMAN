const respond=(status,body=null,headers={})=>new Response(body,{status,headers:{
 'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive',
 'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',...headers
}})
const json={'Content-Type':'application/json; charset=utf-8'}
export default {
 async fetch(request,env){
  const {pathname}=new URL(request.url)
  const {method,headers}=request
  if(pathname==='/'&&method==='GET')return respond(200,page,{
   'Content-Type':'text/html; charset=utf-8',
   'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  })
  if(pathname==='/health'&&method==='GET')return respond(200,'reader-v1')
  const token=headers.get('X-View-Key')||''
  if(!/^[a-f0-9]{64}$/.test(token))return respond(404)
  const key='views/'+token+'.json'
  const bucket=env.BUCKET
  try{
   if(pathname==='/view'&&method==='GET'){
    const doc=await bucket.get(key)
    if(!doc)return respond(404)
    const value=await new Response(doc.body).json()
    if(value.revoked)return respond(404)
    return respond(200,JSON.stringify(value.board),json)
   }
   if(pathname!=='/publish'||method!=='POST'||!env.SHARE_WRITER||headers.get('X-Share-Writer')!==env.SHARE_WRITER)return respond(404)
   const input=await request.json()
   if(!(input.revoked===true||(Number.isSafeInteger(input.serial)&&input.serial>0&&Array.isArray(input.board?.tasks))))return respond(400)
   // Revocation is permanent. Never let a delayed save re-open a stopped link.
   for(let i=0;i<5;i++){
    const old=await bucket.get(key)
    if(old){
     const value=await new Response(old.body).json()
     if(value.revoked)return respond(input.revoked?200:410,'stopped')
     if(!input.revoked&&value.serial>=input.serial)return respond(200,'saved')
    }
    const next=input.revoked?{revoked:true}:{serial:input.serial,board:input.board}
    const write=await bucket.put(key,JSON.stringify(next),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}})
    if(write)return respond(200,input.revoked?'stopped':'saved')
   }
   return respond(409)
  }catch{return respond(503)}
 }
}

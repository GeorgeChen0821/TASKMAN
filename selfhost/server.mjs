import {createServer} from 'node:http'
import {DatabaseSync,backup} from 'node:sqlite'
import {randomBytes,createHash,scryptSync,timingSafeEqual} from 'node:crypto'
import main from './main.mjs'
import viewer from './viewer.mjs'
process.umask(0o077)
const origin='https://task.example.com'
const rand=()=>randomBytes(32).toString('base64url')
const hash=x=>createHash('sha256').update(x).digest('base64url')
const db=new DatabaseSync(process.env.DB||'/data/taskman.db')
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS objects(k TEXT PRIMARY KEY,body TEXT,etag TEXT);
 CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt TEXT,pw BLOB);
 CREATE TABLE IF NOT EXISTS grants(k TEXT PRIMARY KEY,kind TEXT,owner TEXT,expires INTEGER,info TEXT);`)
const run=(q,...a)=>db.prepare(q).run(...a)
const get=(q,...a)=>db.prepare(q).get(...a)
const [action,name]=process.argv.slice(2)
if(action==='backup'){
 await backup(db,'/data/backup-'+new Date().toISOString().replaceAll(':','-')+'.db')
 process.exit()
}
if(action==='create'||action==='reset'||action==='revoke'){
 if(!/^[a-zA-Z0-9_-]{1,32}$/.test(name||''))throw Error('Use an ASCII account name')
 const exists=get('SELECT name FROM users WHERE name=?',name)
 if(!!exists===(action==='create'))throw Error('Check username and action')
 const password=rand(),salt=rand()
 db.exec('BEGIN IMMEDIATE')
 if(action!=='revoke')run('INSERT OR REPLACE INTO users VALUES(?,?,?)',name,salt,scryptSync(password,salt,64))
 run('DELETE FROM grants WHERE owner=?',name)
 db.exec('COMMIT')
 if(action!=='revoke')console.log('TASKMAN '+name+' 登录密码（仅显示一次） '+password)
 process.exit()
}
if(action)throw Error('Unknown command')
const bucket={
 head:k=>get('SELECT etag FROM objects WHERE k=?',k),
 get:k=>get('SELECT body,etag FROM objects WHERE k=?',k),
 put(k,body,{onlyIf}){
  const etag=rand()
  const result=onlyIf.etagDoesNotMatch==='*'
   ?run('INSERT OR IGNORE INTO objects VALUES(?,?,?)',k,body,etag)
   :run('UPDATE objects SET body=?,etag=? WHERE k=? AND etag=?',body,etag,k,onlyIf.etagMatches)
  return result.changes?{etag}:null
 }}
const env={BUCKET:bucket,SHARE_READER_ORIGIN:origin,SHARE_WRITER:rand(),
 publish:(url,opts)=>viewer.fetch(new Request(url,opts),env)}
function issue(kind,owner,seconds,info={}){
 const key=rand()
 run('INSERT INTO grants VALUES(?,?,?,?,?)',hash(key),kind,owner,Date.now()+seconds*1000,JSON.stringify(info))
 return key
}
function grant(key,kind){
 if(!key)return
 const row=get('SELECT * FROM grants WHERE k=? AND kind=? AND expires>?',hash(key),kind,Date.now())
 if(row)return {...JSON.parse(row.info),owner:row.owner}
}
const forget=key=>run('DELETE FROM grants WHERE k=?',hash(key))
setInterval(()=>run('DELETE FROM grants WHERE expires<=?',Date.now()),3600000).unref()
const cookie=(key,ttl)=>'__Host-taskman='+key+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+ttl
const redirect=(location,c)=>new Response(null,{status:303,headers:{location,...(c?{'Set-Cookie':c}:{})}})
const err=(status=400,error='invalid_request')=>Response.json({error},{status})
const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
function page(title,body){
 return new Response(`<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name="referrer" content="same-origin"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TASKMAN</title>
 <style>*{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100dvh;background:#121315;color:#eee;font:15px system-ui}main{background:#202125;border:1px solid #33353a;border-radius:20px;padding:32px;width:min(92vw,390px)}b,a{color:#c2f76a}h1{font-size:24px}input,button{display:block;width:100%;margin:7px 0 18px;font:inherit;border:1px solid #46474e;background:#17181b;color:white;border-radius:9px;padding:12px}button{background:#c2f76a;color:#161818;font-weight:700;cursor:pointer}p{line-height:1.6}</style>
 <main><b>TASKMAN</b><h1>${title}</h1>${body}</main></html>`,{headers:{'content-type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}})
}
const attempts=new Map()
setInterval(()=>attempts.clear(),60000).unref()
function allowAttempt(key){
 const n=(attempts.get(key)||0)+1
 attempts.set(key,n)
 return n<=8
}
function passwordMatches(user,password){
 const candidate=scryptSync(password,user?.salt||rand(),64)
 return !!user&&timingSafeEqual(candidate,user.pw)
}
// Workspace and share registry keys both follow the authenticated username.
// Move them in a single transaction. Public views are keyed by token, so leave them intact.
function changeAccount(owner,input){
 const {account,username,currentPassword,newPassword}=input||{}
 if(account!==owner)return err(401)
 if(typeof username!=='string'||!/^[a-zA-Z0-9_-]{1,32}$/.test(username)||
    typeof currentPassword!=='string'||!currentPassword||typeof newPassword!=='string'||
    (newPassword&&([...newPassword].length<12||newPassword===currentPassword))||
    (!newPassword&&username===owner))return err()
 if(!allowAttempt('account:'+owner))return err(429)
 const user=get('SELECT * FROM users WHERE name=?',owner)
 if(!passwordMatches(user,currentPassword))return err(403)
 const salt=newPassword?rand():user.salt
 const pw=newPassword?scryptSync(newPassword,salt,64):user.pw
 const keys=name=>['workspaces/'+name+'.json','sharing/workspaces/'+name+'.json']
 db.exec('BEGIN IMMEDIATE')
 try{
  if(username!==owner){
   if(get('SELECT name FROM users WHERE name=?',username)||
      get('SELECT k FROM objects WHERE k IN (?,?)',...keys(username))||
      get('SELECT owner FROM grants WHERE owner=?',username)){
    db.exec('ROLLBACK')
    return err(409)
   }
   const target=keys(username)
   keys(owner).forEach((key,i)=>run('UPDATE objects SET k=? WHERE k=?',target[i],key))
  }
  const result=run('UPDATE users SET name=?,salt=?,pw=? WHERE name=? AND salt=?',username,salt,pw,owner,user.salt)
  if(result.changes!==1)throw Error('Account changed during update')
  run('DELETE FROM grants WHERE owner=?',owner)
  db.exec('COMMIT')
 }catch{
  db.exec('ROLLBACK')
  return err(503)
 }
 return new Response(null,{status:204,headers:{'Set-Cookie':cookie('',0)}})
}
const redirects=['https://chatgpt.com/connector_platform_oauth_redirect','https://chat.openai.com/aip/g-oauth/redirect']
const scope='tasks',resource=origin+'/mcp'
const metadata={issuer:origin,authorization_endpoint:origin+'/authorize',token_endpoint:origin+'/token',registration_endpoint:origin+'/register',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],scopes_supported:[scope]}
async function route(req){
 const url=new URL(req.url),path=url.pathname,method=req.method,h=req.headers
 const post=method==='POST'
 const sid=h.get('cookie')?.match(/(?:^|; *)__Host-taskman=([\w-]+)/)?.[1]
 const user=grant(sid,'web')?.owner
 if(path==='/health')return new Response('taskman-ok')
 if(path==='/shared/'||path==='/view')return viewer.fetch(new Request(origin+(path==='/view'?path:'/'),{headers:{'X-View-Key':h.get('X-View-Key')||''}}),env)
 if(path==='/.well-known/oauth-authorization-server')return Response.json(metadata)
 if(['/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-protected-resource'].includes(path))
  return Response.json({resource,authorization_servers:[origin],scopes_supported:[scope]})
 if(path==='/register'&&post){
  const input=await req.json()
  if(!Array.isArray(input.redirect_uris)||!input.redirect_uris.length||!input.redirect_uris.every(r=>redirects.includes(r)))return err(400,'invalid_redirect_uri')
  return Response.json({client_id:'taskman-chatgpt',redirect_uris:input.redirect_uris,token_endpoint_auth_method:'none',grant_types:metadata.grant_types_supported,response_types:['code']},{status:201})
 }
 if(path==='/token'&&post){
  const p=new URLSearchParams(await req.text()),refresh=p.get('grant_type')==='refresh_token'
  if(!metadata.grant_types_supported.includes(p.get('grant_type'))||p.get('client_id')!=='taskman-chatgpt'||(p.has('resource')&&p.get('resource')!==resource))return err()
  const key=p.get(refresh?'refresh_token':'code'),g=grant(key,refresh?'refresh':'code')
  if(!g||(!refresh&&(g.redirect!==p.get('redirect_uri')||hash(p.get('code_verifier')||'')!==g.challenge)))return err(400,'invalid_grant')
  forget(key)
  return Response.json({access_token:issue('access',g.owner,3600),expires_in:3600,token_type:'Bearer',scope,refresh_token:issue('refresh',g.owner,2592000)})
 }
 let owner=user
 if(path==='/mcp'){
  if(h.has('origin')&&h.get('origin')!==origin)return err(403)
  owner=grant(h.get('authorization')?.match(/^Bearer ([\w-]+)$/i)?.[1],'access')?.owner
  if(!owner)return new Response(null,{status:401,headers:{'WWW-Authenticate':'Bearer resource_metadata="'+origin+'/.well-known/oauth-protected-resource/mcp", scope="tasks"'}})
 }else{
  if(method!=='GET'&&h.get('origin')!==origin)return err(403)
  if(path==='/logout'){
   if(!post)return page('退出登录','<form method=post><button>确认登出</button></form><a href="/">返回</a>')
   if(sid)forget(sid)
   return redirect('/login',cookie('',0))
  }
  if(path==='/login'||(!user&&['/','/authorize'].includes(path))){
   const next=path==='/authorize'?path+url.search:'/'
   if(post){
    const ip=h.get('x-real-ip')||'local'
    if(!allowAttempt('login:'+ip))return err(429)
    const p=new URLSearchParams(await req.text()),u=get('SELECT * FROM users WHERE name=?',p.get('user')||'')
    if(!passwordMatches(u,p.get('password')||''))return page('账号或密码错误','<a href="">重试</a>')
    if(sid)forget(sid)
    return redirect(next,cookie(issue('web',u.name,604800),604800))
   }
   return page(path==='/login'&&url.searchParams.get('updated')==='1'?'账号已更新，请重新登录':'登录工作区','<form method=post><label>账号<input name=user autocomplete=username required></label><label>密码<input type=password name=password autocomplete=current-password required></label><button>登录</button></form>')
  }
  if(!user)return err(401)
  if(path==='/api/account'){
   if(!post||h.get('content-type')!=='application/json'||h.get('sec-fetch-site')==='cross-site')return err(403)
   return changeAccount(user,await req.json())
  }
  if(path==='/authorize'){
   const p=url.searchParams,challenge=p.get('code_challenge'),redirectUri=p.get('redirect_uri')
   if(!redirects.includes(redirectUri)||p.get('client_id')!=='taskman-chatgpt'||p.get('response_type')!=='code'||p.get('code_challenge_method')!=='S256'||!/^[\w-]{43}$/.test(challenge||'')||(p.has('resource')&&p.get('resource')!==resource))return err()
   if(!post)return page('授权 ChatGPT',`<p>允许 ChatGPT 读取 ${esc(user)} 的看板、创建和修改任务。仅在你主动连接 MCP 时授权。</p><form method=post><button name=approve value=yes>同意授权</button></form><a href="/">取消</a>`)
   if(new URLSearchParams(await req.text()).get('approve')!=='yes')return err(403)
   const to=new URL(redirectUri)
   to.searchParams.set('code',issue('code',user,90,{redirect:redirectUri,challenge}))
   if(p.has('state'))to.searchParams.set('state',p.get('state'))
   return redirect(to.href)
  }
 }
 const headers=new Headers()
 for(const k of ['content-type','x-workspace-version','origin','sec-fetch-site'])if(h.has(k))headers.set(k,h.get(k))
 headers.set('oai-authenticated-user-id',owner)
 headers.set('oai-authenticated-user-full-name',owner)
 return main.fetch(new Request(req.url,{method,headers,body:req.body,duplex:'half'}),env)
}
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Content-Type-Options','nosniff')
 try{
  if(!['GET','POST','PUT'].includes(req.method)){res.writeHead(405).end();return}
  const chunks=[]
  let size=0
  for await(const part of req){
   size+=part.length
   if(size>8000000){res.writeHead(413).end();return}
   chunks.push(part)
  }
  const r=await route(new Request(origin+req.url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined}))
  res.writeHead(r.status,Object.fromEntries(r.headers))
  res.end(Buffer.from(await r.arrayBuffer()))
 }catch(e){res.writeHead(e instanceof SyntaxError?400:500).end()}
}).listen(3187,process.env.BIND||'0.0.0.0')

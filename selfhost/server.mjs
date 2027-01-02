import {createServer} from 'node:http'
import {DatabaseSync,backup} from 'node:sqlite'
import {randomBytes,createHash,scryptSync,timingSafeEqual} from 'node:crypto'
import main,{deriveDeadlines,syncViews,themeHead} from './main.mjs'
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
db.exec('PRAGMA foreign_keys=ON')
const [action,name]=process.argv.slice(2)
if(action==='backup'){
 await backup(db,'/data/backup-'+new Date().toISOString().replaceAll(':','-')+'.db')
 process.exit()
}
db.exec(`CREATE TABLE IF NOT EXISTS site_admin(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 name TEXT UNIQUE NOT NULL REFERENCES users(name) ON UPDATE CASCADE ON DELETE RESTRICT);
 CREATE TABLE IF NOT EXISTS disabled_users(
 name TEXT PRIMARY KEY NOT NULL REFERENCES users(name) ON UPDATE CASCADE ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS grants_by_owner ON grants(owner);`)
const disabled=u=>!!get('SELECT 1 FROM disabled_users WHERE name=?',u)
const siteAdmin=()=>get('SELECT name FROM site_admin')?.name
// Only the server operator can assign the site administrator.
if(action==='set-admin'){
 atomic(()=>{
  if(!name||!get('SELECT name FROM users WHERE name=?',name)||disabled(name))
   throw Error('请指定已启用的 TASKMAN 用户名')
  run('INSERT INTO site_admin VALUES(1,?) ON CONFLICT(singleton) DO UPDATE SET name=excluded.name',name)
  run("DELETE FROM grants WHERE kind IN ('admin','operation')")
 })
 console.log('TASKMAN 系统管理员已设置为 '+name)
 process.exit()
}
if(action==='create'||action==='reset'||action==='revoke'){
 if(!/^[a-zA-Z0-9_-]{1,32}$/.test(name||''))throw Error('Use an ASCII account name')
 const exists=get('SELECT name FROM users WHERE name=?',name)
 if(!!exists===(action==='create'))throw Error('Check username and action')
 const password=rand(),salt=rand()
 db.exec('BEGIN IMMEDIATE')
 if(action==='create')run('INSERT INTO users VALUES(?,?,?)',name,salt,scryptSync(password,salt,64))
 if(action==='reset')run('UPDATE users SET salt=?,pw=? WHERE name=?',salt,scryptSync(password,salt,64),name)
 run('DELETE FROM grants WHERE owner=?',name)
 db.exec('COMMIT')
 if(action!=='revoke')console.log('TASKMAN '+name+' 登录密码（仅显示一次） '+password)
 process.exit()
}
if(action)throw Error('Unknown command')
// Additive schema. Dashboard content remains in the owner's versioned document.
// Board IDs are local to a workspace (in particular, every user can have "main").
db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS dashboards(
   ref TEXT PRIMARY KEY NOT NULL,
   owner TEXT NOT NULL REFERENCES users(name) ON UPDATE CASCADE ON DELETE CASCADE,
   local_id TEXT NOT NULL, title TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
   UNIQUE(owner,local_id));
 CREATE TABLE IF NOT EXISTS dashboard_members(
   dashboard TEXT NOT NULL REFERENCES dashboards(ref) ON DELETE CASCADE,
   member TEXT NOT NULL REFERENCES users(name) ON UPDATE CASCADE ON DELETE CASCADE,
   role TEXT NOT NULL CHECK(role IN ('viewer','editor','manager')),
   PRIMARY KEY(dashboard,member));
 CREATE INDEX IF NOT EXISTS member_boards ON dashboard_members(member,dashboard);
 CREATE TRIGGER IF NOT EXISTS member_renamed AFTER UPDATE OF member ON dashboard_members
 BEGIN UPDATE dashboards SET revision=revision+1 WHERE ref=NEW.dashboard; END;`)
const rows=(q,...a)=>db.prepare(q).all(...a)
const workspaceKey=user=>'workspaces/'+user+'.json'
function atomic(fn){
 db.exec('BEGIN IMMEDIATE')
 try{const result=fn();db.exec('COMMIT');return result}
 catch(e){db.exec('ROLLBACK');throw e}
}
function indexBoards(owner,boards){
 const ids=new Set()
 for(const b of boards){
  if(typeof b.id!=='string'||!/^[-a-zA-Z0-9_]{1,128}$/.test(b.id)||ids.has(b.id)||typeof b.name!=='string')throw Error('Invalid dashboard')
  ids.add(b.id)
  run(`INSERT INTO dashboards(ref,owner,local_id,title) VALUES(?,?,?,?)
       ON CONFLICT(owner,local_id) DO UPDATE SET title=excluded.title`,rand(),owner,b.id,b.name)
 }
 for(const {local_id} of rows('SELECT local_id FROM dashboards WHERE owner=?',owner)){
  if(!ids.has(local_id))run('DELETE FROM dashboards WHERE owner=? AND local_id=?',owner,local_id)
 }
}
// Reconcile on restart as well as on all web and MCP writes. Never copy a
// permission from a deleted dashboard to a new one with the same local ID.
atomic(()=>{
 for(const {name} of rows('SELECT name FROM users')){
  const doc=get('SELECT body FROM objects WHERE k=?',workspaceKey(name))
  indexBoards(name,doc?JSON.parse(doc.body).dashboards:[])
 }
})
const bucket={
 head:k=>get('SELECT etag FROM objects WHERE k=?',k),
 get:k=>get('SELECT body,etag FROM objects WHERE k=?',k),
 put(k,body,{onlyIf}){
  return atomic(()=>{
   const etag=rand()
   const result=onlyIf.etagDoesNotMatch==='*'
    ?run('INSERT OR IGNORE INTO objects VALUES(?,?,?)',k,body,etag)
    :run('UPDATE objects SET body=?,etag=? WHERE k=? AND etag=?',body,etag,k,onlyIf.etagMatches)
   if(!result.changes)return null
   const match=/^workspaces\/([-a-zA-Z0-9_]+)\.json$/.exec(k)
   if(match)indexBoards(match[1],JSON.parse(body).dashboards)
   return {etag}
  })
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
 if(row&&!disabled(row.owner))return {...JSON.parse(row.info),owner:row.owner}
}
const forget=key=>run('DELETE FROM grants WHERE k=?',hash(key))
setInterval(()=>run('DELETE FROM grants WHERE expires<=?',Date.now()),3600000).unref()
const cookie=(key,ttl)=>'__Host-taskman='+key+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+ttl
const redirect=(location,c)=>new Response(null,{status:303,headers:{location,...(c?{'Set-Cookie':c}:{})}})
const err=(status=400,error='invalid_request')=>Response.json({error},{status})
const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
function page(title,body,{wide=false,login=false,status=200}={}){
 const nonce=rand()
 return new Response(`<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name="referrer" content="same-origin"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TASKMAN</title>
 <style>*{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100dvh;background:#121315;color:#eee;font:15px system-ui}main{background:#202125;border:1px solid #33353a;border-radius:20px;padding:32px;width:min(92vw,390px)}b,a{color:#c2f76a}h1{font-size:24px}input,button{display:block;width:100%;margin:7px 0 18px;font:inherit;border:1px solid #46474e;background:#17181b;color:white;border-radius:9px;padding:12px}button{background:#c2f76a;color:#161818;font-weight:700;cursor:pointer}p{line-height:1.6}main{position:relative;margin:28px 0}main.wide{width:min(92vw,640px)}h1{font-size:25px;letter-spacing:-.6px}a{text-decoration:none}a:hover{text-decoration:underline}button,.primary{font-weight:650;cursor:pointer}button:hover,.primary:hover{background:#d6ff95;text-decoration:none}
.entry,.back{display:flex;align-items:center;justify-content:center;gap:7px;color:#acaeb9;font-size:14px}.entry{position:absolute;top:calc(100% + 15px);left:0;width:100%;padding:6px 0 24px}.entry:hover,.back:hover{color:#c2f76a}.exit{position:absolute;right:26px;top:25px}.exit button{background:none;color:#b1b2bd;border:0;padding:7px;margin:0;font-size:13px;width:auto}.exit button:hover{color:white}
.primary{border-radius:8px;background:#c2f76a;color:#161818;padding:9px 13px;font-size:14px}.summary,.person,.ops{display:flex;align-items:center;gap:12px}.summary{justify-content:space-between;color:#b8bac5;font-size:13px;margin:20px 0}
article{border-top:1px solid #383940;padding:18px 0}.identity{flex:1;min-width:0}strong{overflow-wrap:anywhere}small{display:block;color:#a6a8b4;margin-top:3px}i{font-style:normal;font-weight:650;display:grid;place-items:center;background:#34373a;border-radius:50%;width:40px;height:40px;color:#d9ff9d}
.tag{color:#bce879;background:#303925;border-radius:6px;padding:4px 8px;font-size:12px}.off{color:#ffbca5;background:#402f2c}.ops{margin-top:12px;gap:8px;flex-wrap:wrap}.ops a{padding:8px 11px;background:#2c2d33;color:#dedfe6;font-size:13px;border-radius:7px}.ops .warn{color:#ffb4a1}
.note{line-height:1.75}code{display:block;background:#121315;color:#c2f76a;padding:14px;border-radius:10px;overflow-wrap:anywhere;user-select:all;margin:16px 0 24px}
@media(max-width:500px){main{padding:24px 19px}.exit{right:14px;top:19px}input{font-size:16px}.ops a{flex:1;text-align:center;padding:10px 4px}main:has(.entry){margin-bottom:70px}}
.ops .warn,.warning{color:#ff9090}.ops .warn{background:#40292e}.destructive{color:#fff;background:#b63542;border-color:#b63542}.destructive:hover{background:#992937}.hint{color:#acafba;font-size:13px}.ops{display:grid;grid-template-columns:repeat(4,1fr);text-align:center}.ops:has(a:only-child),.ops:has(a:nth-child(2):last-child){grid-template-columns:repeat(2,1fr)}@media(max-width:420px){.ops{grid-template-columns:repeat(2,1fr)}}
 .authTheme{position:absolute;top:21px;right:24px}main:has(.exit) .authTheme{right:104px}
 @media(max-width:500px){.authTheme{top:16px;right:14px}main:has(.exit) .authTheme{right:89px}}
 [data-theme=dark]{color-scheme:dark}
 [data-theme=light] body{background:#f6f7f9;color:#1c2028}
 [data-theme=light] main,[data-theme=light] article{background:white;border-color:#dfe3e9}
 [data-theme=light] button:not(.destructive){border-color:transparent}
 [data-theme=light] input{background:#f8fafc;color:#1c2028;border-color:#cdd3dc}
 [data-theme=light] :is(b,a,.exit button:hover){color:#466d15}
 [data-theme=light] :is(.summary,small,.hint,.exit button){color:#5b6371}
 [data-theme=light] :is(i,.tag,code){background:#edf8dc;color:#45651a}
 [data-theme=light] .ops a{background:#eef1f5;color:#333d4b}
 [data-theme=light] :is(.off,.ops .warn,.warning){color:#ac2638;background:#ffeff0}
 [data-theme=light] a.primary{color:#161818}
 </style><meta name="theme-color" content="#121315">${themeHead.replace('<script data-appearance>',`<script nonce="${nonce}">`)}
 <main class="${wide?'wide':''}"><b>TASKMAN</b><tm-theme class="authTheme"></tm-theme><h1>${title}</h1>${body}${login?'<a href="/admin" class="entry"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 3 4 6v6q0 6 8 10 8-4 8-10V6Z"/><path d="m8 12 3 3 5-6"/></svg>管理员页面</a>':''}</main></html>`,{status,headers:{'content-type':'text/html;charset=utf-8','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`}})
}
const attempts=new Map()
setInterval(()=>attempts.clear(),60000).unref()
function allowAttempt(key,limit=8){
 const n=(attempts.get(key)||0)+1
 attempts.set(key,n)
 return n<=limit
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
const memberRoles=['viewer','editor','manager']
function memberBoard(user,ref){
 return get(`SELECT d.*,m.role,m.member FROM dashboards d JOIN dashboard_members m ON m.dashboard=d.ref
   WHERE d.ref=? AND m.member=?`,ref,user)
}
function roster(user,p){
 if(!p||typeof p!=='object'||!['list','set'].includes(p.action))return err()
 const b=typeof p.ref==='string'?memberBoard(user,p.ref):
  typeof p.id==='string'&&get("SELECT *, 'owner' AS role FROM dashboards WHERE owner=? AND local_id=?",user,p.id)
 if(!b||!['owner','manager'].includes(b.role))return err(403)
 if(p.action==='set'){
  const {member,role}=p
  if(p.revision!==b.revision||p.key!==b.ref)return err(409)
  if(typeof member!=='string'||!/^[-a-zA-Z0-9_]{1,32}$/.test(member)||![...memberRoles,'remove'].includes(role))return err()
  if(member===b.owner||member===user)return err(403)
  const before=get('SELECT role FROM dashboard_members WHERE dashboard=? AND member=?',b.ref,member)
  if(b.role==='manager'&&(role==='manager'||before?.role==='manager'))return err(403)
  if(!allowAttempt('members:'+user,60))return err(429)
  if(!get('SELECT 1 FROM users WHERE name=?',member)||(!before&&disabled(member)))return err(404,'unknown_account')
  if(role==='remove')run('DELETE FROM dashboard_members WHERE dashboard=? AND member=?',b.ref,member)
  else run(`INSERT INTO dashboard_members VALUES(?,?,?) ON CONFLICT(dashboard,member)
       DO UPDATE SET role=excluded.role`,b.ref,member,role)
  run('UPDATE dashboards SET revision=revision+1 WHERE ref=?',b.ref)
  b.revision++
 }
 return Response.json({owner:b.owner,title:b.title,key:b.ref,revision:b.revision,role:b.role,
   candidates:rows(`SELECT u.name FROM users u WHERE u.name<>?
     AND NOT EXISTS (SELECT 1 FROM disabled_users d WHERE d.name=u.name)
     AND NOT EXISTS (SELECT 1 FROM dashboard_members m WHERE m.dashboard=? AND m.member=u.name)
     ORDER BY u.name COLLATE NOCASE,u.name`,b.owner,b.ref).map(row=>row.name),
   members:rows('SELECT member,role FROM dashboard_members WHERE dashboard=? ORDER BY member COLLATE NOCASE',b.ref)})
}
async function collaboration(req,user){
 if(req.method==='GET'){
  const boards=rows(`SELECT d.ref,d.title,d.owner,m.role FROM dashboards d
   JOIN dashboard_members m ON d.ref=m.dashboard WHERE m.member=? ORDER BY d.owner,d.title`,user)
  return Response.json({boards})
 }
 if(req.method!=='POST'||req.headers.get('content-type')!=='application/json'||req.headers.get('sec-fetch-site')==='cross-site')return err(403)
 const p=await req.json()
 return atomic(()=>roster(user,p))
}
// Only accept fields that the existing renderer can safely use in attributes.
function validContent(c){
 const id=x=>typeof x==='string'&&/^[a-z0-9_-]{1,128}$/i.test(x)
 const records=a=>Array.isArray(a)&&a.every(x=>id(x?.id))&&new Set(a.map(x=>x.id)).size===a.length
 const date=x=>x&&(!x.due||typeof x.due==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.due))&&
   (!x.dueTime||typeof x.dueTime==='string'&&/^\d\d:\d\d$/.test(x.dueTime))
 if(!records(c?.projects)||!c.projects.length||!records(c.tasks))return false
 if(c.projects.some(p=>typeof p.name!=='string'||p.color!==undefined&&(typeof p.color!=='string'||!/^#[0-9a-f]{6}$/i.test(p.color))||p.icon!==undefined&&!id(p.icon)))return false
 for(const a of [c.groups,c.archiveGroups])if(a!==undefined&&(!records(a)||a.some(g=>typeof g.name!=='string')))return false
 const ids=new Set(c.tasks.map(t=>t.id)),parents=new Map()
 for(const t of c.tasks){
  if(typeof t.title!=='string'||typeof t.notes!=='string'||!Array.isArray(t.subs)||!date(t)||t.manualDeadline&&!date(t.manualDeadline)||
     ![0,1,2].includes(t.status)||![0,1,2,3].includes(t.priority)||!c.projects.some(p=>p.id===t.project)||
     !Array.isArray(t.images)||t.images.some(x=>typeof x!=='string'||!/^data:image\/(png|webp|jpeg);base64,[a-z0-9+/=]+$/i.test(x)))return false
  for(const s of t.subs){
   if(!date(s)||typeof s.name!=='string'||typeof s.done!=='boolean')return false
   if(!s.taskId)continue
   if(!ids.has(s.taskId)||parents.has(s.taskId))return false
   parents.set(s.taskId,t.id)
   let depth=0
   for(let p=t.id;p;p=parents.get(p))if(p===s.taskId||++depth>100)return false
  }
 }
 return c.peerLinks===undefined||Array.isArray(c.peerLinks)&&c.peerLinks.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(i=>ids.has(i)))
}
// A collaborator receives one board only, never the owner's other boards,
// settings, share tokens, or the owner's write precondition.
// Changes to other dashboards must not conflict with an editor's open form.
const teamVersion=(b,board)=>hash(JSON.stringify([b.ref,b.owner,b.member,b.role,board]))
async function teamWorkspace(req,user,ref){
 const write=req.method==='PUT'
 if(!write&&req.method!=='GET')return err(405)
 if(write&&(req.headers.get('content-type')!=='application/json'||req.headers.get('sec-fetch-site')==='cross-site'))return err(403)
 const submitted=write?await req.json():null
 const expected=req.headers.get('x-workspace-version')
 // All authorization and updates happen synchronously in one SQLite transaction.
 const result=atomic(()=>{
  const b=memberBoard(user,ref)
  if(!b||write&&b.role==='viewer')return err(403)
  const path=workspaceKey(b.owner),doc=bucket.get(path)
  if(!doc)return err(403)
  const work=JSON.parse(doc.body),board=work.dashboards.find(x=>x.id===b.local_id)
  if(!board)return err(403)
  const version=teamVersion(b,board)
  const headers={'X-Workspace-Version':version,'X-Board-Role':b.role,'X-Board-Owner':b.owner}
  if(!write&&expected===version)return new Response(null,{status:304,headers})
  if(!write){
   if(!validContent(board.content))return err(422,'invalid_board')
   deriveDeadlines(board.content.tasks)
   return Response.json({version:2,current:board.id,dashboards:[{id:board.id,name:board.name,content:board.content}]},{headers})
  }
  if(!expected)return err(428)
  if(expected!==version)return err(409)
  const next=submitted?.dashboards?.[0]
  if(submitted?.version!==2||!Array.isArray(submitted.dashboards)||submitted.dashboards.length!==1||
    submitted.current!==board.id||next?.id!==board.id||next.name!==board.name||!validContent(next.content))return err(400)
  deriveDeadlines(next.content.tasks)
  board.content=next.content
  const body=JSON.stringify(work)
  if(body.length>2450000)return err(413)
  const etag=rand()
  if(!run('UPDATE objects SET body=?,etag=? WHERE k=? AND etag=?',body,etag,path,doc.etag).changes)return err(409)
  return {path,version:teamVersion(b,board)}
 })
 if(result instanceof Response)return result
 return Response.json({version:result.version,shared:await syncViews(env,result.path)})
}
const redirects=['https://chatgpt.com/connector_platform_oauth_redirect','https://chat.openai.com/aip/g-oauth/redirect']
const scope='tasks',resource=origin+'/mcp'
const metadata={issuer:origin,authorization_endpoint:origin+'/authorize',token_endpoint:origin+'/token',registration_endpoint:origin+'/register',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],scopes_supported:[scope]}
const adminCookie=(key,seconds)=>'__Host-tmadmin='+key+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds
const backAdmin='<a class="back" href="/admin">返回用户管理</a>'
const adminOps={delete:'删除',reset:'重置密码',disable:'停用账号',enable:'启用账号',revoke:'强制下线'}
function adminHome(user){
 const people=rows(`SELECT u.name,d.name IS NOT NULL AS off,
   (SELECT count(*) FROM dashboards WHERE owner=u.name) AS boards
   FROM users u LEFT JOIN disabled_users d ON d.name=u.name
   ORDER BY u.name=? DESC,u.name COLLATE NOCASE`,user)
 const item=p=>{
  const self=p.name===user
  const label=self?'系统管理员':p.off?'已停用':'正常'
  return `<article><div class="person"><i>${esc(p.name[0].toUpperCase())}</i>
   <div class="identity"><strong>${esc(p.name)}</strong><small>${p.boards} 个看板</small></div>
   <span class="tag ${p.off?'off':''}">${label}</span></div>
   ${self?'':`<div class="ops">${(p.off?['enable','delete']:['reset','revoke','disable','delete']).map(op=>`<a class="${op==='delete'?'warn':''}" href="/admin?op=${op}&amp;user=${encodeURIComponent(p.name)}">${adminOps[op]}</a>`).join('')}</div>`}</article>`
 }
 const count=people.filter(p=>p.off).length
 return page('用户管理',`<form class="exit" action="/admin/logout" method="post"><button>退出后台</button></form>
 <div class="summary"><span>共 ${people.length} 人 · 已停用 ${count} 人</span><a class="primary" href="/admin?op=create">＋ 新建用户</a></div>
 ${people.map(item).join('')}<small class="note">后台登录有效期 15 分钟。停用用户会保留其数据，原有公开链接仍然有效。</small>`,{wide:true})
}
function adminForm(user,op,target,message='',name=''){
 if(op!=='create'&&(!Object.hasOwn(adminOps,op)||!target||target===user||!get('SELECT 1 FROM users WHERE name=?',target)))return err(403)
 const details={
  delete:'将永久删除此账号及其拥有的 '+get('SELECT count(*) AS n FROM dashboards WHERE owner=?',target).n+' 个看板、全部任务和分享链接，移除协作权限并退出所有设备。其他用户拥有的看板不受影响。此操作无法撤销。',
  reset:'设置新密码后，原密码立即失效。所有设备和 MCP 都需要重新登录。',
  revoke:'所有设备将退出登录，MCP 授权也会失效。用户可以用原密码重新登录。',
  disable:'立即退出所有设备，撤销 MCP 授权并禁止再次登录。保留看板和成员权限，公开链接仍可访问。',
  enable:'允许用户使用原密码重新登录，已撤销的会话不会恢复。'
 }
 const create=op==='create',title=create?'新建用户':op==='delete'?'删除账号':adminOps[op]
 // Bind the confirmation to this account and credential generation.
 const ticket=issue('operation',user,300,{op,target,version:op==='delete'?bucket.head(workspaceKey(target))?.etag||'empty':null,salt:create?null:get('SELECT salt FROM users WHERE name=?',target).salt})
 return page(title,`<form method="post" action="/admin/apply">
 <input type="hidden" name="ticket" value="${ticket}">
 ${message?`<p class="warning" role="alert">${esc(message)}</p>`:''}
 ${create?`<label>用户名<input name="name" value="${esc(name)}" maxlength="32" pattern="[A-Za-z0-9_\\-]{1,32}" autocomplete="off" autocapitalize="none" required></label>`:`<strong>${esc(target)}</strong><p>${details[op]}</p>`}
 ${create||op==='reset'?`<label>${create?'密码':'新密码'}<input type="password" name="password" minlength="12" maxlength="256" placeholder="至少 12 位" autocomplete="new-password" required></label>
 <label>确认密码<input type="password" name="confirm" minlength="12" maxlength="256" placeholder="请再次输入密码" autocomplete="new-password" required></label>`:''}
 ${op==='delete'?`<label>输入用户名 <b>${esc(target)}</b> 确认删除<input name="confirm" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>`:''}
 <button class="${op==='delete'?'destructive':''}">确认${title}</button></form>${backAdmin}`)
}
function applyAdmin(user,form){
 const key=form.get('ticket'),name=form.get('name')?.trim()||''
 const ticket=grant(key,'operation')
 if(!ticket||ticket.owner!==user)return page('操作已过期','<p>请重新选择操作。</p>'+backAdmin)
 forget(key)
 const {op,salt}=ticket
 const target=op==="create"?name:ticket.target
 const current=get('SELECT salt FROM users WHERE name=?',target)
 if(target===user||!Object.hasOwn(adminOps,op)&&op!=='create')return err(403)
 if(op==='create'){
  if(!/^[a-zA-Z0-9_-]{1,32}$/.test(target)||current)return page('无法创建用户','<p>用户名已存在或格式不正确。</p>'+backAdmin)
 }else if(!current||current.salt!==salt||(op!=='delete'&&disabled(target)!==(op==='enable'))){
  return page('账号状态已变更',backAdmin)
 }
 if(op==='create'||op==='reset'){
  const password=form.get('password')||''
  if([...password].length<12||password.length>256||!password.trim())return adminForm(user,op,target,'密码须为 12 至 256 位，不能全为空格。',target)
  if(password!==form.get('confirm'))return adminForm(user,op,target,'两次输入的密码不一致，请重新输入。',target)
  const nextSalt=rand(),pw=scryptSync(password,nextSalt,64)
  if(op==='create')run('INSERT INTO users VALUES(?,?,?)',target,nextSalt,pw)
  else run('UPDATE users SET salt=?,pw=? WHERE name=?',nextSalt,pw,target)
  run('DELETE FROM grants WHERE owner=?',target)
  return redirect('/admin')
 }
 if(op==='delete'){
  if(form.get('confirm')!==target)return adminForm(user,op,target,'用户名不匹配，未删除账号。')
  const path=workspaceKey(target)
  if((bucket.head(path)?.etag||'empty')!==ticket.version)return page('看板已变化','<p>未删除账号，请重新核对。</p>'+backAdmin)
  const registry=bucket.get('sharing/'+path)
  // Revocation markers prevent delayed publications from restoring old public links.
  if(registry)for(const {token} of JSON.parse(registry.body).links){
   run('INSERT OR REPLACE INTO objects VALUES(?,?,?)','views/'+token+'.json',JSON.stringify({revoked:true}),rand())
  }
  run('DELETE FROM objects WHERE k IN (?,?)',path,'sharing/'+path)
  run('DELETE FROM grants WHERE owner=?',target)
  run('UPDATE dashboards SET revision=revision+1 WHERE ref IN (SELECT dashboard FROM dashboard_members WHERE member=?)',target)
  run('DELETE FROM users WHERE name=?',target)
  return redirect('/admin')
 }
 if(op==='disable')run('INSERT INTO disabled_users VALUES(?)',target)
 if(op==='enable')run('DELETE FROM disabled_users WHERE name=?',target)
 run('DELETE FROM grants WHERE owner=?',target)
 return redirect('/admin')
}
async function adminRoute(req,url){
 const path=url.pathname,h=req.headers,post=req.method==='POST'
 const sid=h.get('cookie')?.match(/(?:^|; *)__Host-tmadmin=([\w-]+)/)?.[1]
 if(post){
  if(h.get('origin')!==origin||!h.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return err(403)
  const form=new URLSearchParams(await req.text())
  if(path==='/admin/logout'){
   if(sid)forget(sid)
   return redirect('/login',adminCookie('',0))
  }
  if(path==='/admin/login'){
   if(!allowAttempt('admin:'+(h.get('x-real-ip')||'local')))return err(429)
   const user=form.get('user')||''
   const u=get('SELECT * FROM users WHERE name=?',user)
   if(!passwordMatches(u,form.get('password')||'')||user!==siteAdmin()||disabled(user))
    return page('无法登录后台','<p>请核对账号、密码和系统管理员权限。</p><a href="/admin">重新登录</a>',{status:403})
   if(sid)forget(sid)
   return redirect('/admin',adminCookie(issue('admin',user,900),900))
  }
  if(path!=='/admin/apply')return err(405)
  return atomic(()=>{
   const user=grant(sid,'admin')?.owner
   if(!user||user!==siteAdmin())return err(403)
   return applyAdmin(user,form)
  })
 }
 if(req.method!=='GET'||path!=='/admin')return err(405)
 const user=grant(sid,'admin')?.owner
 if(!user||user!==siteAdmin())return page('管理员登录',`<form method="post" action="/admin/login">
 <label>管理员账号<input name="user" autocomplete="username" autocapitalize="none" required></label>
 <label>密码<input type="password" name="password" autocomplete="current-password" required></label>
 <button>进入用户管理</button></form><a class="back" href="/login">返回工作区登录</a>`)
 const op=url.searchParams.get('op')
 return op?adminForm(user,op,url.searchParams.get('user')):adminHome(user)
}
async function route(req){
 const url=new URL(req.url),path=url.pathname,method=req.method,h=req.headers
 const post=method==='POST'
 const sid=h.get('cookie')?.match(/(?:^|; *)__Host-taskman=([\w-]+)/)?.[1]
 const user=grant(sid,'web')?.owner
 if(path==='/admin'||path.startsWith('/admin/'))return adminRoute(req,url)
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
    if(!passwordMatches(u,p.get('password')||'')||disabled(u.name))return page('账号或密码错误','<a href="">重试</a>')
    if(sid)forget(sid)
    return redirect(next,cookie(issue('web',u.name,604800),604800))
   }
   return page(path==='/login'&&url.searchParams.get('updated')==='1'?'账号已更新，请重新登录':'登录工作区','<form method=post><label>账号<input name=user autocomplete=username required></label><label>密码<input type=password name=password autocomplete=current-password required></label><button>登录</button></form>',{login:path!=='/authorize'})
  }
  if(!user)return err(401)
  if(path==='/api/collaboration')return collaboration(req,user)
  if(path==='/api/workspace'&&url.searchParams.has('team'))return teamWorkspace(req,user,url.searchParams.get('team'))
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
 const pageResponse=await main.fetch(new Request(req.url,{method,headers,body:req.body,duplex:'half'}),env)
 if(path!=='/'||!pageResponse.ok)return pageResponse
 // Only the application bundle may run scripts, including when displaying
 // data supplied by another account.
 const nonce=rand()
 const html=(await pageResponse.text()).replace('<script data-appearance>',`<script nonce="${nonce}">`).replace('<script>',`<script nonce="${nonce}">`)
 const policy=pageResponse.headers.get('Content-Security-Policy')
 pageResponse.headers.set('Content-Security-Policy',policy.replace("script-src 'unsafe-inline' 'self'",`script-src 'nonce-${nonce}'`))
 return new Response(html,{headers:pageResponse.headers})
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
}).listen(Number(process.env.PORT||3187),process.env.BIND||'0.0.0.0')

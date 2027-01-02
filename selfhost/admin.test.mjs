import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {createServer} from 'node:net'
import {fileURLToPath} from 'node:url'

test('site admin is explicit, isolated and revocable',async t=>{
 const cwd=fileURLToPath(new URL('.',import.meta.url)),dir=mkdtempSync(join(tmpdir(),'tm-admin-'))
 const probe=createServer().listen(0,'127.0.0.1')
 await once(probe,'listening')
 const port=probe.address().port
 probe.close()
 const env={...process.env,BIND:'127.0.0.1',DB:join(dir,'db'),PORT:String(port)}
 const origin='https://task.example.com',base='http://127.0.0.1:'+port
 const cli=(action,user)=>execFileSync(process.execPath,['server.mjs',action,user],{cwd,env,encoding:'utf8'}).trim().split(' ').pop()
 const boss={user:'boss',password:cli('create','boss')}
 const other={user:'admin',password:cli('create','admin')}
 const proc=spawn(process.execPath,['server.mjs'],{cwd,env,stdio:['ignore','ignore','inherit']})
 t.after(async()=>{
  if(proc.exitCode===null){proc.kill();await once(proc,'exit')}
  rmSync(dir,{recursive:true,force:true})
 })
 for(let i=0;i<80;i++){
  try{if((await fetch(base+'/health')).ok)break}catch{}
  await delay(50)
 }
 async function call(path,status=200,cookie='',data,source=origin){
  const res=await fetch(base+path,{method:data?'POST':'GET',headers:{origin:source,cookie},
   redirect:'manual',body:data?new URLSearchParams(data):undefined})
  assert.equal(res.status,status,path)
  return {cookie:res.headers.get('set-cookie')?.split(';')[0],html:await res.text()}
 }
 assert.match((await call('/')).html,/href="\/admin" class="entry"/)
 await call('/admin/login',403,'',other)
 cli('set-admin','boss')
 await call('/admin/login',403,'',other)
 const web=(await call('/login',303,'',boss)).cookie
 assert.doesNotMatch((await call('/admin',200,web)).html,/新建用户/)
 await call('/admin/apply',403,web,{ticket:'invalid'})
 const auth=(await call('/admin/login',303,'',boss)).cookie
 assert.match((await call('/admin',200,auth)).html,/新建用户/)
 await call('/api/workspace',401,auth)
 await call('/admin?op=disable&user=boss',403,auth)
 const form=async op=>(await call('/admin?op='+op+'&user=test',200,auth)).html.match(/name="ticket" value="([^"]+)"/)[1]
 await call('/admin?op=delete&user=boss',403,auth)
 const pass=password=>({password,confirm:password})
 const testUser={user:'test',password:'Example-Test-Manual-001'}
 const create={ticket:await form('create'),name:'test',...pass(testUser.password)}
 assert.match((await call('/admin/apply',200,auth,{...create,ticket:await form('create'),...pass('short')})).html,/12 至 256/)
 assert.match((await call('/admin/apply',200,auth,{...create,ticket:await form('create'),confirm:'other'})).html,/不一致/)
 await call('/admin/apply',403,auth,create,'https://other.invalid')
 const created=await call('/admin/apply',303,auth,create)
 assert.ok(!created.html.includes(testUser.password))
 assert.doesNotMatch((await call('/admin/apply',200,auth,create)).html,/<code>/)
 let session=(await call('/login',303,'',testUser)).cookie
 const operate=async(op,status=303)=>call('/admin/apply',status,auth,{ticket:await form(op)})
 await operate('revoke')
 await call('/api/workspace',401,session)
 session=(await call('/login',303,'',testUser)).cookie
 await operate('disable')
 await call('/api/workspace',401,session)
 await call('/login',200,'',testUser)
 await operate('enable')
 await call('/login',303,'',testUser)
 const fresh='Another-Manual-Test-002'
 await call('/admin/apply',303,auth,{ticket:await form('reset'),...pass(fresh)})
 await call('/login',200,'',testUser)
 const active=(await call('/login',303,'',{user:'test',password:fresh})).cookie
 const api=(path,body,method='POST',cookie=active)=>fetch(base+path,{method,headers:{origin,cookie,'content-type':'application/json','x-workspace-version':'empty'},body:JSON.stringify(body)})
 const board={id:'main',name:'test',content:{tasks:[],projects:[{id:'p0',name:'Test'}]}}
 const doc={version:2,current:'main',dashboards:[board]}
 const stale=await form('delete')
 const {version}=await (await api('/api/workspace',doc,'PUT')).json()
 const {url}=await (await api('/api/share',{action:'start',id:'main',version})).json()
 const link=()=>fetch(base+'/view',{headers:{'X-View-Key':new URL(url).hash.slice(1)}})
 assert.equal((await link()).status,200)
 assert.match((await call('/admin/apply',200,auth,{ticket:stale,confirm:'test'})).html,/看板已变化/)
 assert.match((await call('/admin/apply',200,auth,{ticket:await form('delete'),confirm:'wrong'})).html,/不匹配/)
 await call('/api/workspace',200,active)
 await operate('disable')
 await call('/admin/apply',303,auth,{ticket:await form('delete'),confirm:'test'})
 assert.equal((await link()).status,404)
 await call('/api/workspace',401,active)
 await call('/admin/apply',303,auth,{...create,ticket:await form('create')})
 const rejoined=(await call('/login',303,'',testUser)).cookie
 assert.equal((await call('/api/workspace',200,rejoined)).html,'null')
 await call('/admin/apply',303,auth,{ticket:await form('delete'),confirm:'test'})
 await call('/api/workspace',401,rejoined)
 await call('/admin/logout',303,auth,{})
 assert.doesNotMatch((await call('/admin',200,auth)).html,/新建用户/)
 const old=(await call('/admin/login',303,'',boss)).cookie
 cli('set-admin','admin')
 await call('/admin/apply',403,old,{ticket:'invalid'})
 await call('/admin/login',403,'',boss)
 await call('/admin/login',303,'',other)
})

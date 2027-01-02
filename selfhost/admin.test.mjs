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
 const create={ticket:await form('create'),name:'test'}
 await call('/admin/apply',403,auth,create,'https://other.invalid')
 const created=await call('/admin/apply',200,auth,create)
 const testUser={user:'test',password:created.html.match(/<code>([^<]+)<\/code>/)[1]}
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
 const reset=await operate('reset',200)
 await call('/login',200,'',testUser)
 await call('/login',303,'',{user:'test',password:reset.html.match(/<code>([^<]+)<\/code>/)[1]})
 await call('/admin/logout',303,auth,{})
 assert.doesNotMatch((await call('/admin',200,auth)).html,/新建用户/)
 const old=(await call('/admin/login',303,'',boss)).cookie
 cli('set-admin','admin')
 await call('/admin/apply',403,old,{ticket:'invalid'})
 await call('/admin/login',403,'',boss)
 await call('/admin/login',303,'',other)
})

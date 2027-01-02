import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {createServer} from 'node:net'
import {fileURLToPath} from 'node:url'

test('v1.1 private workspaces migrate to scoped, revocable collaboration',async t=>{
 const cwd=fileURLToPath(new URL('.',import.meta.url)),dir=mkdtempSync(join(tmpdir(),'tm-roles-'))
 const probe=createServer().listen(0,'127.0.0.1')
 await once(probe,'listening')
 const port=probe.address().port
 probe.close()
 const env={...process.env,BIND:'127.0.0.1',DB:join(dir,'db'),PORT:String(port)}
 const origin='https://task.example.com',base='http://127.0.0.1:'+port
 const cli=(action,user)=>execFileSync(process.execPath,['server.mjs',action,user],{cwd,env,encoding:'utf8'}).trim().split(' ').pop()
 const credentials=Object.fromEntries(['alice','bob','eve','dev','guest'].map(u=>[u,cli('create',u)]))
 const db=new DatabaseSync(env.DB)
 let proc
 t.after(async()=>{
  if(proc?.exitCode===null){proc.kill();await once(proc,'exit')}
  db.close()
  rmSync(dir,{recursive:true,force:true})
 })
 const board=(id,name)=>({id,name,content:{projects:[{id:'p0',name:'Test',color:'#b397ff',icon:'Folder'}],tasks:[]}})
 const original={version:2,current:'hidden',dashboards:[board('main','Team'),board('hidden','Private')]}
 db.prepare('INSERT INTO objects VALUES(?,?,?)').run('workspaces/alice.json',JSON.stringify(original),'initial')
 async function start(){
  proc=spawn(process.execPath,['server.mjs'],{cwd,env,stdio:['ignore','ignore','inherit']})
  for(let i=0;i<80;i++){
   try{if((await fetch(base+'/health')).ok)return}catch{}
   await delay(50)
  }
  throw Error('Test server failed to start')
 }
 await start()
 const acl='/api/collaboration',space='/api/workspace',cookies={}
 async function call(user,path,status=200,body,v,extra={}){
  const res=await fetch(base+path,{method:v?'PUT':body?'POST':'GET',headers:{origin,cookie:cookies[user]||'',
   'content-type':'application/json',...(v?{'x-workspace-version':v}:{}),...extra},body:body?JSON.stringify(body):undefined})
  assert.equal(res.status,status,[user,path,body?.action].join(' '))
  return res
 }
 async function login(user){
  const res=await fetch(base+'/login',{method:'POST',headers:{origin},redirect:'manual',body:new URLSearchParams({user,password:credentials[user]})})
  assert.equal(res.status,303)
  cookies[user]=res.headers.get('set-cookie').split(';')[0]
 }
 for(const user in credentials)await login(user)
 await call('',acl,401)
 await call('alice',acl,403,{action:'list',id:'main'},null,{origin:'https://other.example.com'})
 const page=await call('alice','/')
 for(const [response,count] of [[page,2],[await call('','/login'),1],[await call('','/admin'),1]]){
  const nonce=response.headers.get('content-security-policy').match(/script-src 'nonce-([^']+)'/)[1]
  const html=await response.text()
  assert.equal(html.split('<script nonce="'+nonce+'">').length-1,count)
  assert.match(html,/<tm-theme/)
 }
 const shared=await (await call('','/shared/')).text()
 assert.match(shared,/<tm-theme>/)
 assert.match(shared,/taskman\.theme/)
 assert.deepEqual(await (await call('alice',space)).json(),original)
 const own={version:2,current:'main',dashboards:[board('main','Personal')]}
 await call('bob',space,200,own,'empty')
 assert.deepEqual((await (await call('bob',acl)).json()).boards,[])
 const list=async(user,target)=>(await call(user,acl,200,{action:'list',...target})).json()
 let roster=await list('alice',{id:'main'})
 assert.deepEqual(roster.candidates,['bob','dev','eve','guest'])
 const ref=roster.key,url=space+'?team='+ref
 const set=async(by,member,role,status=200,rev=roster.revision)=>{
  const res=await call(by,acl,status,{action:'set',member,role,key:ref,revision:rev,...(by==='dev'?{ref}:{id:'main'})})
  if(res.ok)roster=await res.json()
 }
 await set('alice','alice','viewer',403)
 await set('alice','missing','viewer',404)
 db.exec("INSERT INTO disabled_users VALUES('guest')")
 assert.deepEqual((await list('alice',{id:'main'})).candidates,['bob','dev','eve'])
 await set('alice','guest','editor',404)
 db.exec("DELETE FROM disabled_users WHERE name='guest'")
 await set('alice','bob','viewer')
 await set('alice','eve','editor',409,1)
 await set('alice','dev','manager')
 assert.deepEqual((await list('dev',{ref})).candidates,['eve','guest'])
 await set('dev','eve','manager',403)
 await set('dev','alice','editor',403)
 await set('dev','dev','remove',403)
 await set('dev','eve','editor')
 assert.deepEqual(roster.candidates,['guest'])
 await set('alice','guest','manager')
 assert.deepEqual(roster.candidates,[])
 await set('dev','guest','remove',403)
 await set('alice','guest','remove')
 assert.deepEqual(roster.candidates,['guest'])
 await call('guest',url,403)
 await call('guest',acl,403,{action:'list',ref})
 await call('bob',acl,403,{action:'list',ref})
 await call('eve',acl,403,{action:'list',ref})
 assert.notEqual((await list('bob',{id:'main'})).key,ref)
 const ver=r=>r.headers.get('x-workspace-version')
 const viewed=await call('bob',url),v=ver(viewed),value=await viewed.json()
 assert.deepEqual(value.dashboards,[original.dashboards[0]])
 assert.equal(viewed.headers.get('x-board-role'),'viewer')
 assert.equal(await (await call('eve',space)).json(),null)
 await call('bob',url,403,value,v)
 const edit=await call('eve',url),token=ver(edit)
 await call('eve',url,400,original,token)
 await call('eve',url,400,own,token)
 value.dashboards[0].content.tasks.push({id:'abc',title:'Review',project:'p0',notes:'',subs:[],images:[],priority:0,status:1})
 // A change in the owner's other dashboard does not invalidate this board.
 original.dashboards[1].name='Unrelated change'
 await call('alice',space,200,original,'initial')
 await call('eve',url,304,undefined,undefined,{'x-workspace-version':token})
 await call('eve',url,200,value,token)
 await call('eve',url,409,value,token)
 await call('alice',space,409,original,'initial')
 const changed=await (await call('alice',space)).json()
 assert.deepEqual(changed.dashboards,[value.dashboards[0],original.dashboards[1]])
 assert.equal(changed.current,'hidden')
 await set('dev','eve','viewer')
 await call('eve',url,403,value,token)
 await set('dev','eve','remove')
 await call('eve',url,403)
 await call('alice','/api/account',204,{account:'alice',username:'alice2',currentPassword:credentials.alice,newPassword:''})
 await call('bob','/api/account',204,{account:'bob',username:'bob2',currentPassword:credentials.bob,newPassword:''})
 await call('bob',url,401)
 credentials.bob2=cli('reset','bob2')
 credentials.alice2=credentials.alice
 proc.kill();await once(proc,'exit')
 await start()
 await login('bob2');await login('alice2')
 assert.deepEqual((await (await call('bob2',acl)).json()).boards,[{ref,title:'Team',owner:'alice2',role:'viewer'}])
 assert.equal((await list('alice2',{id:'main'})).key,ref)
 assert.deepEqual(await (await call('bob2',space)).json(),own)
 const version=ver(await call('alice2',space))
 const deleted=await call('alice2',space,200,{...original,dashboards:[original.dashboards[1]]},version)
 await call('bob2',url,403)
 await call('alice2',space,200,original,(await deleted.json()).version)
 assert.notEqual((await list('alice2',{id:'main'})).key,ref)
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
 await call('dev',url,403)
})

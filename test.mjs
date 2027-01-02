import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker from './dist/server/index.js'
import {memory} from './preview.mjs'
const BUCKET=memory()
const value=JSON.stringify({version:2,current:'main',dashboards:[{id:'main',name:'工作',content:{tasks:[],projects:[{name:'分类'}]}}]})
const call=(user,body,rev,path='/api/workspace')=>worker.fetch(new Request('https://example.test'+path,
 {headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(rev?{'X-Workspace-Version':rev}:{}),'Content-Type':'application/json'},method:body?'PUT':'GET',body}),{BUCKET})
test('browser client compiles and requests private workspace',async()=>{
 const res=await call('me',undefined,undefined,'/')
 const html=await res.text()
 new Function(html.split('<script>')[1].split('</script>')[0])
 assert.match(html,/api\/workspace/)
})
test('owner, second user, stale client, malformed import and concurrent writes',async()=>{
 assert.equal((await call()).status,401)
 assert.equal((await call('',value,'empty')).status,401)
 assert.equal(await (await call('me')).json(),null)
 assert.equal((await call('me','{}','empty')).status,400)
 const saved=await call('me',value,'empty')
 assert.equal(saved.status,200)
 const {version}=await saved.json()
 assert.equal((await call('me',value,'empty')).status,409)
 assert.equal(await (await call('me')).text(),value)
 assert.equal((await call('me',undefined,version)).status,304)
 assert.equal(await (await call('other')).json(),null)
 const results=await Promise.all(['A','B'].map(name=>call('me',value.replace('工作',name),version)))
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
 assert.equal((await call('me',value,version)).status,409)
})
import {runInNewContext} from 'node:vm'
const clientSource=readFileSync('deadlines.js','utf8')+'\n'+readFileSync('app.js','utf8')
import {readFileSync} from 'node:fs'
import {setImmediate as tick} from 'node:timers/promises'
test('two clients, conflict protection, offline retry and cold reload',async()=>{
 const bucket=memory()
 async function client(){
  const c={AbortSignal,window:{addEventListener(){}},document:{body:{append(){}},createElement:()=>({setAttribute(){}}),addEventListener(){}},
   setInterval(){},app:{},dlg:{open:false},drag:'',msg:{},label:{},$:selector=>selector===".saved"?c.label:selector.startsWith("#")?{}:null,sample:()=>({projects:[{id:'p0'}]}),
   wrapDashboard:content=>({version:2,current:'main',dashboards:[{id:'main',content}]}),
   loadWorkspace(value){c.workspace=value},render(){},scope:'all',proj(){},scopes:{all:true},I:()=>'',esc:x=>x,
   fetch:async(path,opts)=>{
    if(c.offline)throw Error()
    const req=new Request('https://example.test'+path,opts)
    req.headers.set('oai-authenticated-user-id','owner')
    return worker.fetch(req,{BUCKET:bucket})
   }}
  runInNewContext('let restore,current;var workspace=null;'+readFileSync('sync.js','utf8')+';globalThis.state=()=>({problem,pending,writing})',c)
  await tick()
  return c
 }
 const a=await client(),b=await client()
 a.workspace.dashboards[0].content.tasks.push({title:'first'})
 assert.equal(a.label.innerHTML,'已经更新至云端')
 a.save()
 assert.equal(a.label.innerHTML,'正在保存…')
 a.workspace.dashboards[0].content.tasks.push({title:'second'})
 a.save()
 await tick()
 assert.equal(a.state().pending,null)
 assert.match(a.label.innerHTML,/syncSuccess.*已经更新至云端/)
 b.workspace.dashboards[0].content.tasks.push({title:'independent'})
 b.save()
 await tick()
 assert.match(b.state().problem,/另一台/)
 const c=await client()
 assert.equal(c.workspace.dashboards[0].content.tasks.length,2)
 c.offline=true
 c.workspace.dashboards[0].name='同步测试'
 c.save()
 await tick()
 assert.ok(c.state().pending)
 assert.equal(c.label.innerHTML,'同步暂停')
 c.offline=false
 c.resume()
 await tick()
 assert.match(c.label.innerHTML,/syncSuccess/)
 await a.refresh()
 assert.equal(a.label.innerHTML,'已经更新至云端')
 assert.equal(a.workspace.dashboards[0].name,'同步测试')
})

test('dashboard menu, confirmation, cancel, current and inactive deletion, final board and undo',()=>{
 const events={},form={},button={focus(){}},popup={style:{},offsetWidth:180,offsetHeight:94}
 const dialog={setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false},querySelector:q=>q==='form'?form:button}
 const nodes={'#app':{addEventListener(){},classList:{remove(){}}},'#import':{},'#pop':{querySelector:()=>button},'#msg':{},dialog,'.menu':popup}
 const env={document:{querySelector:q=>nodes[q],addEventListener:(k,f)=>events[k]=f},window:{addEventListener(){}},
  setInterval(){},clearTimeout(){},setTimeout(fn,ms){env.duration=ms},icons:{},structuredClone,FormData:class extends Map{},
  innerWidth:390,innerHeight:780,matchMedia:()=>({matches:false}),save(){env.writes++},writes:0}
 runInNewContext(clientSource+`
 render=()=>{}
 const main=sample()
 main.tasks[0].subs.push(taskRow(main.tasks[1]))
 const original=wrapDashboard(main)
 original.dashboards.push({id:'other',name:'B & <test>',content:sample()})
 loadWorkspace(original)
 drawer=true
 globalThis.snapshot=()=>JSON.stringify(workspace)
 globalThis.side=sidebar
 globalThis.isOpen=()=>drawer`,env)
 const click=a=>events.click({target:{closest:q=>q==='[data-a]'?{dataset:{a},getBoundingClientRect:()=>({right:200,bottom:90})}:null}})
 const confirm=()=>form.onsubmit({preventDefault(){}})
 const initial=env.snapshot()
 assert.match(env.side(),/boardMenu:other/)
 click('boardMenu:other')
 assert.match(nodes['#pop'].innerHTML,/deleteBoard:other/)
 assert.ok(env.isOpen())
 click('deleteBoard:other')
 assert.match(dialog.innerHTML,/B &amp; &lt;test&gt;/)
 click('close')
 assert.equal(env.writes,0)
 assert.equal(env.snapshot(),initial)
 for(const id of ['other','main']){
  click('deleteBoard:'+id)
  if(id==='main')assert.match(dialog.innerHTML,/9 个主任务/)
  confirm()
  const after=JSON.parse(env.snapshot())
  assert.equal(after.dashboards.length,1)
  assert.equal(after.current,id==='main'?'other':'main')
  assert.deepEqual(after.dashboards[0],JSON.parse(initial).dashboards.find(b=>b.id!==id))
  assert.equal(env.duration,10000)
  click('undo')
  assert.equal(env.snapshot(),initial)
 }
 click('deleteBoard:other');confirm()
 const beforeLast=env.snapshot()
 click('deleteBoard:main')
 assert.match(dialog.innerHTML,/空白/)
 confirm()
 const last=JSON.parse(env.snapshot())
 assert.equal(last.current,last.dashboards[0].id)
 assert.equal(last.dashboards[0].content.tasks.length,0)
 click('undo')
 assert.equal(env.snapshot(),beforeLast)
})

test('deadline quick view groups actionable dates once and keeps normal status lanes',()=>{
 const stub={addEventListener(){}}
 const env={document:{...stub,querySelector:()=>stub},window:stub,icons:{},setInterval(){},assert}
 runInNewContext(clientSource+`
 loadWorkspace(wrapDashboard(sample()))
 scope='today'
 const task=(n,status=0)=>({...sample().tasks[0],id:uid(),due:n===null?'':day(n),status,subs:[]})
 const items=[-1,0,1,3,4,6,7,8,12].map(n=>task(n))
 assert.equal(items.map(t=>dueTone(t.due,false)).join(','),'overdue,dueToday,red,yellow,yellow,,,,')
 assert.equal(dueTone(day(-1),true),'')
 assert.equal(dueTone(day(),true),'')
 assert.equal(dueTone('',false),'')
 assert.equal(items.map(laneFor).join(','),'3,2,2,2,1,1,1,0,0')
 const parent=task(8,1),child=task(1)
 parent.subs=[taskRow(child)]
 data.tasks=[...items,parent,child,task(null),task(3,2),{...task(1),archived:true}]
 assert.equal(results().length,10)
 assert.equal(laneFor(parent),2)
 assert.ok(deadline(parent).includes('Deadline 明天'))
 parent.subs[0].done=true
 assert.equal(results().length,10)
 assert.equal(parent.due,day(8))
 assert.equal(laneFor(parent),0)
 parent.due=''
 assert.equal(results().length,9)
 assert.equal(laneFor(parent),-1)
 const html=board(results())
 assert.equal(html.split('class="lane"').length-1,4)
 assert.ok(html.includes('deadlineBoard'))
 assert.ok(deadlineGroups.every(label=>html.includes(label)))
 assert.ok([8,7,3,-1].every(n=>html.includes('new:1:'+day(n))))
 assert.equal(html.split('class="card"').length-1,9)
 scope='all'
 assert.equal(laneFor(parent),1)
 assert.equal(board(results()).split('class="lane"').length-1,2)
 assert.ok(board(results()).includes('进行中'))
 `,env)
})

async function rpc(method,params={},user='agent'){
 const res=await worker.fetch(new Request('https://example.test/mcp',{method:'POST',
  headers:{'Content-Type':'application/json','oai-authenticated-user-id':user},
  body:JSON.stringify({jsonrpc:'2.0',id:2,method,params})}),{BUCKET})
 if(!res.ok)return res.status
 return (await res.json()).result
}
async function invoke(name,args={},user){
 const res=await rpc('tools/call',{name,arguments:args},user)
 if(res.isError)return {error:res.content[0].text}
 return JSON.parse(res.content[0].text)
}
test('MCP discovery, schedule import, revisions, completion and isolation',async()=>{
 assert.equal(await rpc('tools/list',{},''),401)
 assert.ok((await rpc('server/discover')).capabilities.tools)
 assert.equal((await rpc('tools/list')).tools.length,4)
 const w=JSON.parse(value)
 w.dashboards.push({id:'second',name:'OOH',content:{tasks:[],projects:[{id:'p1',name:'户外广告'}]}})
 await call('agent',JSON.stringify(w),'empty')
 const {version,dashboards}=await invoke('list_dashboards')
 assert.equal(dashboards.length,2)
 assert.ok((await invoke('read_tasks',{},'stranger')).error)
 const batch={dashboard:'OOH',version,tasks:[{title:'01A',category:'户外广告',due:'2027-01-10',dueTime:'00:00',subtasks:[{name:'商场 LED',due:'2027-01-08',dueTime:'11:45'}]}]}
 const run=extra=>invoke('import_schedule',{...batch,...extra})
 assert.equal((await run({preview:true})).saved,false)
 assert.equal((await invoke('read_tasks')).tasks.length,0)
 assert.ok((await run({dashboard:'unknown'})).error)
 assert.ok((await run({tasks:[{title:'a',due:'2027-02-29'}]})).error)
 assert.ok((await run({tasks:[{title:'a',dueTime:'09:00'}]})).error)
 assert.ok((await run({tasks:[{title:'a',due:'2027-01-01',dueTime:'24:00'}]})).error)
 const first=await run({})
 assert.equal(first.changeCount,2)
 assert.ok((await run({})).error)
 batch.version=first.version
 batch.tasks[0].title='０１a'
 assert.equal((await run({})).skipped,2)
 batch.tasks[0].subtasks.unshift({name:'广场'})
 batch.tasks[0].subtasks[1].due='2027-01-09'
 assert.ok((await run({})).error)
 assert.equal((await invoke('read_tasks')).tasks[0].subtasks.length,1)
 assert.equal((await run({updateDates:true})).changeCount,2)
 const read=await invoke('read_tasks',{from:'2027-01-09',to:'2027-01-09'})
 assert.equal(read.tasks[0].subtasks.length,1)
 assert.equal(read.tasks[0].dueTime,'11:45')
 assert.equal(read.tasks[0].due,'2027-01-09')
 const lock=await invoke('update_tasks',{dashboard:'OOH',version:read.version,changes:[{taskId:read.tasks[0].taskId,due:'2027-01-02'}]})
 assert.match(lock.error,/自动确定/)
 assert.equal(read.tasks[0].subtasks[0].dueTime,'11:45')
 const taskId=read.tasks[0].taskId
 const edit={dashboard:'OOH',version:read.version,changes:[{taskId,subtask:'商场 LED',done:true,due:'2027-01-12',dueTime:'12:09'}]}
 const results=await Promise.all([invoke('update_tasks',edit),invoke('update_tasks',edit)])
 assert.equal(results.filter(r=>r.saved).length,1)
 const after=await invoke('read_tasks')
 assert.equal(after.tasks[0].subtasks[0].dueTime,'12:09')
 assert.equal(after.tasks[0].status,'进行中')
 assert.equal(after.tasks[0].due,'')
 assert.equal(after.tasks[0].dueTime,undefined)
 assert.equal(after.tasks[0].subtasks[0].done,true)
 assert.equal(after.tasks[0].subtasks[0].due,'2027-01-12')
 const completed=await invoke('update_tasks',{...edit,version:after.version,changes:[{taskId,subtask:'广场',done:true}]})
 const restored=(await invoke('read_tasks')).tasks[0]
 assert.equal(restored.due,'2027-01-10')
 assert.equal(restored.dueTime,'00:00')
 const manual=await invoke('update_tasks',{...edit,version:completed.version,changes:[
  {taskId,due:'2027-01-16',dueTime:'18:45'}]})
 assert.equal(manual.saved,true)
 const finished=(await invoke('read_tasks')).tasks[0]
 assert.equal(finished.due,'2027-01-16')
 assert.equal(finished.dueTime,'18:45')
 assert.equal((await invoke('update_tasks',{...edit,version:manual.version,changes:[{taskId,status:'已完成'}]})).saved,true)
 assert.equal((await invoke('read_tasks',{unfinishedOnly:true})).tasks.length,0)
 assert.deepEqual((await (await call('agent')).json()).dashboards[0],w.dashboards[0])
})

test('nested task dialogs, draft navigation, cycle exclusion and root-only cards',()=>{
 const events={}
 const stub={addEventListener(){},setAttribute(){},focus(){},style:{setProperty(){}},value:'p0'}
 const form={fields:{},requestSubmit(){this.onsubmit({preventDefault(){},target:this})}}
 const dialog={...stub,querySelector:q=>q==='form'?form:stub,showModal(){this.open=true},close(){this.open=false}}
 const env={document:{querySelector:q=>q==='dialog'?dialog:stub,addEventListener:(key,f)=>events[key]=f},
  window:stub,icons:{},setInterval(){},assert,structuredClone,matchMedia:()=>({matches:true}),
  FormData:class extends Map{constructor(f){super(Object.entries(f.fields))}},form,dialog,
  click:a=>events.click({target:{closest:q=>q==='[data-a]'?{dataset:{a}}:null}})}
 runInNewContext(clientSource+`
 initNotes=()=>{}
 commit=()=>dlg.close()
 loadWorkspace(wrapDashboard(sample()))
 const root=data.tasks[0]
 data.tasks=[root]
 root.subs=[{name:'二级',due:'',done:false}]
 root.open=true
 const original=JSON.stringify(workspace)
 click('sub:'+root.id+':0')
 assert.match(dialog.innerHTML,/二级任务/)
 assert.equal(draft.title,'二级')
 assert.equal(candidates(draft,'',null).length,0)
 click('close')
 assert.equal(JSON.stringify(workspace),original)
 editSub(root,0)
 draft.notes='二级备注'
 draft.subs.push({name:'三级',due:'',done:false})
 draft.due=day(2)
 form.fields={title:'二级改名'}
 form.openDetail(0)
 assert.equal(root.subs[0].name,'二级改名')
 assert.equal(root.subs[0].due,'')
 assert.equal(data.tasks[1].manualDeadline.due,day(2))
 assert.equal(draft.title,'三级')
 assert.match(dialog.innerHTML,/三级任务/)
 assert.equal(candidates(draft,'',null).length,0)
 draft.subs.push({name:'四级',due:'',done:true})
 form.fields={title:'三级'}
 form.openDetail(0)
 assert.match(dialog.innerHTML,/四级任务/)
 assert.equal(draft.title,'四级')
 draft.notes='四级资料'
 draft.due=day(4)
 form.fields={title:'四级'}
 form.requestSubmit()
 assert.equal(draft.title,'三级')
 assert.equal(draft.subs[0].done,true)
 click('upTask')
 assert.equal(draft.notes,'二级备注')
 assert.equal(draft.title,'二级改名')
 assert.equal(data.tasks.length,4)
 assert.equal(results().length,1)
 assert.equal(board(results()).split('class="card"').length-1,1)
 assert.equal(active().length,1)
 loadWorkspace(JSON.parse(JSON.stringify(workspace)))
 const saved=data.tasks[0]
 editSub(saved,0)
 form.openDetail(0)
 form.openDetail(0)
 assert.equal(draft.title,'四级')
 assert.equal(draft.notes,'四级资料')
 assert.equal(draft.status,2)
 saved.subs[0].done=true
 updateLinked(saved.subs[0])
 editSub(saved,0)
 form.fields={title:'二级改名'}
 form.requestSubmit()
 assert.equal(saved.subs[0].done,true)
 assert.equal(saved.status,1)
 showTask(saved)
 draft.subs=[]
 form.fields={title:saved.title}
 form.requestSubmit()
 assert.equal(data.tasks.length,1)
 assert.equal(data.tasks[0].subs.length,0)
 `,env)
})

test('copy via card menu preserves a private task hierarchy, categories, progress and undo',()=>{
 const events={},popup={style:{},offsetWidth:210,offsetHeight:300}
 const stub={addEventListener(){},setAttribute(){},focus(){},scrollIntoView(){},classList:{remove(){}}}
 const dialog={...stub,querySelector:()=>stub,showModal(){this.open=true},close(){this.open=false}}
 const nodes={dialog,'#pop':{},'.menu':popup,'#msg':{}}
 const env={document:{querySelector:q=>nodes[q]||stub,addEventListener:(k,f)=>events[k]=f},window:stub,icons:{},structuredClone,
  setTimeout(){},clearTimeout(){},setInterval(){},matchMedia:()=>({matches:true}),innerWidth:900,innerHeight:680,save(){},assert,nodes,
  click:a=>events.click({target:{closest:q=>q==='[data-a]'?{dataset:{a},getBoundingClientRect:()=>({right:300,bottom:80})}:null}})}
 runInNewContext(clientSource+`
 render=()=>{}
 loadWorkspace(wrapDashboard(sample()))
 const [root,child,leaf]=data.tasks
 root.status=1
 root.subs.push({...taskRow(child),nested:true})
 child.subs.push(taskRow(leaf))
 deriveDeadlines(data.tasks)
 leaf.notes='保留资料'
 leaf.images=['data:image/png;base64,YQ==']
 const dest={id:'ooh',name:'OOH & <B>',content:{projects:[{...data.projects[0],id:'vid'}],tasks:[]}}
 const snapshot=()=>JSON.stringify(workspace)
 click('more:'+root.id)
 assert.match(nodes['#pop'].innerHTML,/复制到其他 Dashboard/)
 click('copyTask:'+root.id)
 assert.match(nodes.dialog.innerHTML,/新建 Dashboard/)
 click('close')
 workspace.dashboards.push(dest)
 const original=snapshot()
 click('copyTask:'+root.id)
 assert.match(nodes.dialog.innerHTML,/OOH &amp; &lt;B&gt;/)
 assert.ok(!nodes.dialog.innerHTML.includes(':'+root.id+':main'))
 click('copyTo:'+root.id+':ooh')
 assert.equal(current.id,'main')
 assert.equal(JSON.stringify(data),JSON.stringify(JSON.parse(original).dashboards[0].content))
 const [a,b,c]=dest.content.tasks
 assert.equal(dest.content.tasks.length,3)
 assert.equal(a.status,1)
 assert.equal(a.due,root.due)
 assert.equal(a.project,'vid')
 assert.equal(dest.content.projects.length,2)
 assert.equal(c.project,dest.content.projects[1].id)
 assert.ok(!get(a.id)&&!get(b.id)&&!get(c.id))
 assert.equal(a.subs.at(-1).taskId,b.id)
 assert.equal(b.subs.at(-1).taskId,c.id)
 assert.equal(c.notes,leaf.notes)
 c.images.pop()
 assert.equal(leaf.images.length,1)
 a.subs[0].done=true
 assert.equal(root.subs[0].done,false)
 click('undo')
 assert.equal(snapshot(),original)
 copyToDashboard(root,'main')
 assert.equal(snapshot(),original)
 copyToDashboard(get(root.id),'ooh')
 copyToDashboard(get(root.id),'ooh')
 loadWorkspace(workspace,'ooh')
 assert.equal(results().length,2)
 assert.equal(results()[0].title,root.title+'（副本）')
 assert.equal(data.projects.length,2)
 data.tasks[0].notes='a'.repeat(1300000)
 const before=snapshot()
 copyToDashboard(data.tasks[0],'main')
 assert.equal(snapshot(),before)
 `,env)
})

import {JSDOM} from 'jsdom'
test('task note editor formats a range and pastes a picture at the cursor, then reopens it',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:false})
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.Range.prototype.getBoundingClientRect=()=>new w.DOMRect()
  w.Range.prototype.getClientRects=()=>[]
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
  var save=()=>{};render=()=>{}
  loadWorkspace(wrapDashboard(sample()))
  data.tasks[0].notes='旧备注 <b>原文</b>'
  window.openFirst=()=>showTask(data.tasks[0])
  window.first=()=>data.tasks[0]
  window.editor=()=>Quill.find($('#noteEditor'))
  window.compress=fn=>{compressImage=fn}
  window.openSecond=()=>editSub(data.tasks[0],0)
  `)
  const find=s=>w.document.querySelector(s)
  w.openFirst()
  const remove=find('#lines [data-a="removeLine"]')
  const count=w.first().subs.length
  let message=''
  w.confirm=text=>{message=text;return false}
  remove.click()
  assert.ok(message.includes(w.first().subs[0].name))
  assert.equal(remove.isConnected,true)
  w.confirm=()=>true
  remove.click()
  assert.equal(remove.isConnected,false)
  assert.equal(w.first().subs.length,count)
  w.openFirst()
  const editor=w.editor()
  assert.equal(editor.getText(),'旧备注 <b>原文</b>\n')
  editor.setSelection(0,3)
  find('[data-ink="#d83240"]').click()
  const select=find('#noteSize')
  select.value='24px'
  select.dispatchEvent(new w.Event('change'))
  assert.equal(editor.getFormat(0,3).color,'#d83240')
  assert.equal(editor.getFormat(0,3).size,'24px')
  assert.equal(editor.getFormat(5,2).size,undefined)
  const url='data:image/webp;base64,YQ=='
  w.compress(async()=>url)
  editor.setSelection(3,0)
  const paste=new w.Event('paste',{bubbles:true,cancelable:true})
  Object.defineProperty(paste,'clipboardData',{value:{files:[{type:'image/png'}]}})
  editor.root.dispatchEvent(paste)
  await tick()
  assert.ok(paste.defaultPrevented)
  assert.equal(editor.getContents(3,1).ops[0].insert.image,url)
  find('dialog form').requestSubmit()
  assert.equal(w.first().notes,'旧备注 <b>原文</b>')
  assert.equal(w.first().images.length,0)
  w.openFirst()
  assert.equal(w.editor().getFormat(0,3).color,'#d83240')
  assert.equal(w.editor().getFormat(0,3).size,'24px')
  assert.equal(w.editor().getContents(3,1).ops[0].insert.image,url)
  assert.equal(find('#noteEditor b'),null)
  w.openSecond()
  w.editor().setText('二级任务备注')
  w.editor().setSelection(0,2)
  find('#noteColor').value='#123abc'
  find('#noteColor').dispatchEvent(new w.Event('change'))
  find('dialog form').requestSubmit()
  w.openSecond()
  assert.equal(w.editor().getFormat(0,2).color,'#123abc')
  assert.equal(w.editor().getText(),'二级任务备注\n')
 }finally{await tick();w.close()}
})

test('drag widths persist per dashboard and deadline view and reset independently',()=>{
 const events={},stub={addEventListener(){}}
 const env={assert,window:stub,document:{...stub,querySelector:q=>q==='#app'?{addEventListener:(k,f)=>events[k]=f}:stub},events,setInterval(){},save(){}}
 runInNewContext(clientSource+`
 loadWorkspace(wrapDashboard(sample()))
 const first=data
 const lane={dataset:{index:'1'},getBoundingClientRect:()=>({width:800}),parentElement:{style:{setProperty(){}}}}
 const h={parentElement:lane,setAttribute(){},setPointerCapture(){},classList:{add(){},remove(){}}}
 const target={closest:()=>h}
 events.pointerdown({target,isPrimary:true,button:0,clientX:100,preventDefault(){}})
 h.onpointermove({clientX:180})
 h.onpointerup({type:'pointerup',clientX:180})
 assert.equal(columnSizes(),'880px var(--default-width)')
 const original=data.tasks
 data.tasks=original.slice(0,4)
 assert.equal(columnSizes(),'var(--default-width) var(--default-width)')
 resizeLane(h,345,true)
 assert.equal(columnSizes(),'345px var(--default-width)')
 data.tasks=original
 assert.equal(columnSizes(),'880px var(--default-width)')
 scope='today'
 assert.ok(!columnSizes().includes('880px'))
 resizeLane(h,310,true)
 scope='all'
 loadWorkspace(wrapDashboard(sample()))
 assert.ok(!columnSizes().includes('880px'))
 loadWorkspace(wrapDashboard(JSON.parse(JSON.stringify(first))))
 assert.ok(columnSizes().includes('880px'))
 events.dblclick({target})
 assert.ok(!columnSizes().includes('880px'))
 scope='today'
 assert.ok(columnSizes().includes('310px'))
 `,env)
})

test('minute deadlines only show while editing and survive draft, nested and stored task round trips',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:false})
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{};render=()=>{}
   loadWorkspace(wrapDashboard(sample()))
   const first=data.tasks[0]
   first.status=1
   first.priority=3
   window.newInLane=lane=>showTask(null,lane)
   delete first.manualDeadline
   first.due='2026-12-28'
   first.notes='子任务标题开头为原表发布时间'
   first.subs=[{name:'11:45 Release',due:'2026-12-28',done:false},{name:'Notes',due:'',done:false}]
   first.open=true
   window.rootTask=()=>data.tasks[0]
   window.openFirst=()=>showTask(data.tasks[0])
   window.openChild=()=>editSub(data.tasks[0],0)
   window.readCard=()=>card(data.tasks[0])
   window.snapshot=()=>JSON.stringify(workspace)
   window.reloadTasks=raw=>loadWorkspace(JSON.parse(raw))
  `)
  const find=q=>w.document.querySelector(q),click=q=>find(q).click()
  w.rootTask().images=['first.png','second.png']
  w.openFirst()
  const remove='#assets [data-a="removeImage:0"]'
  w.confirm=()=>false
  click(remove)
  assert.equal(w.document.querySelectorAll('#assets .assetTile').length,2)
  w.confirm=()=>true
  click(remove)
  assert.equal(find('#assets img').getAttribute('src'),'second.png')
  assert.equal(w.rootTask().images.length,2)
  click('#dialog [data-a="close"]')
  w.rootTask().images=[]
  const pick='.taskProperties .dateButton',child='#lines .dateButton'
  const checkFields=()=>{
   assert.equal(find('#dialog [name=status],#dialog [name=priority]'),null)
   assert.equal(w.document.querySelectorAll('.taskProperties label').length,1)
   assert.ok(find(pick))
   assert.ok(find('#dialog [name=project]'))
  }
  const change=(label,val)=>{
   const field=find('.datePicker select[aria-label="'+label+'"]')
   field.value=val
   field.dispatchEvent(new w.Event('change',{bubbles:true}))
  }
  const apply=()=>click('[data-apply]'),save=()=>find('#dialog form').requestSubmit()
  const clock=()=>[...w.document.querySelectorAll('.datePicker select')].map(s=>s.value).join(':')
  assert.ok(!w.readCard().includes('11:45'))
  w.openFirst()
  checkFields()
  click(child)
  assert.equal(clock(),'11:45')
  change('分钟','47')
  click('[data-cancel]')
  click(child)
  assert.equal(clock(),'11:45')
  change('小时','00');change('分钟','00');apply()
  assert.equal(find(pick).disabled,true)
  click(pick)
  assert.equal(find('.datePicker'),null)
  assert.equal(find(pick).textContent,'2026/12/28')
  assert.ok(!find('#dialog').textContent.includes('00:00'))
  assert.equal(w.rootTask().due,'2026-12-28')
  save()
  const response=await call('clock',w.snapshot(),'empty')
  assert.equal(response.status,200)
  w.reloadTasks(await (await call('clock')).text())
  assert.equal(w.rootTask().status,1)
  assert.equal(w.rootTask().priority,3)
  assert.equal(w.rootTask().dueTime,'00:00')
  assert.equal(w.rootTask().subs[0].dueTime,'00:00')
  assert.equal(w.rootTask().subs[0].name,'Release')
  assert.ok(!w.readCard().match(/00:00|23:59/))
  w.openChild()
  checkFields()
  click(pick)
  assert.equal(clock(),'00:00')
  change('分钟','08');apply();save()
  assert.equal(w.rootTask().subs[0].dueTime,'00:08')
  assert.equal(w.rootTask().dueTime,'00:08')
  w.openFirst()
  click(child);click('[data-clear-time]');apply()
  save()
  assert.equal(w.rootTask().due,'2026-12-28')
  assert.equal(w.rootTask().dueTime,'')
  assert.equal(w.rootTask().subs[0].due,'2026-12-28')
  assert.equal(w.rootTask().subs[0].dueTime,'')
  w.openChild();click(pick)
  assert.equal(clock(),':')
  click('[data-today]');change('小时','14');apply()
  click('[data-a="close"]')
  assert.equal(w.rootTask().subs[0].dueTime,'')
  for(const lane of [0,1,2]){
   w.newInLane(lane)
   checkFields()
   find('#dialog [name=title]').value='新建测试 '+lane
   save()
   assert.equal(w.rootTask().status,lane===2?2:1)
   assert.equal(w.rootTask().priority,0)
  }
 }finally{await tick();w.close()}
})

test('each dashboard uses the earliest unfinished descendant and leaves undated parents last',()=>{
 const stub={addEventListener(){}}
 const env={document:{...stub,querySelector:()=>stub},window:stub,icons:{},setInterval(){},assert}
 runInNewContext(clientSource+`
 const base=sample()
 const root=(id,due='',subs=[],dueTime='')=>({...base.tasks[0],id,title:id,status:0,subs,due,dueTime,open:false})
 const row=(due,dueTime='',done=false)=>({name:'item',due,dueTime,done})
 const today=day(),tomorrow=day(1)
 const imported=root('imported','',[{name:'09:15 Release',due:today,done:false}])
 imported.notes='子任务标题开头为原表发布时间'
 const nested=root('nested',day(6),[row(today,'08:10'),row(day(-3),'',true)])
 const deep=root('deep',day(9),[taskRow(nested)])
 const multi=root('multi',day(-7),[row(tomorrow),row(today,'09:10'),row(day(-4),'',true)])
 const tasks=[
  root('none'),root('finished',day(-3)),root('dateOnly',today),root('tie1',today,[],'23:59'),
  root('tie2',today,[],'23:59'),imported,multi,root('fallback',today,[row(day(-4),'',true),row('')],'00:00'),
  deep,nested,root('overdue',day(2),[row(day(-1),'23:59')])]
 tasks[1].status=2
 base.tasks=tasks
 loadWorkspace(wrapDashboard(base))
 const order=()=>results().map(t=>t.id).join(',')
 const manual=tasks.filter(t=>t!==nested).map(t=>t.id).join(',')
 const initial=JSON.stringify(base)
 assert.equal(order(),'overdue,deep,multi,imported,tie1,tie2,dateOnly,none,fallback,finished')
 assert.equal(JSON.stringify(base),initial)
 multi.subs[1].done=true
 assert.equal(order(),'overdue,deep,imported,tie1,tie2,dateOnly,multi,none,fallback,finished')
 deep.subs[0].done=true
 assert.equal(order(),'overdue,imported,tie1,tie2,dateOnly,multi,deep,none,fallback,finished')
 deep.subs[0].done=false
 sort='manual'
 assert.equal(order(),manual)
 const other={id:'second',name:'Other',content:structuredClone(base)}
 workspace.dashboards.push(other)
 activate(other)
 assert.equal(sort,'urgent')
 assert.ok(order().startsWith('overdue,deep,imported,'))
 sort='priority'
 activate(workspace.dashboards[0])
 assert.equal(sort,'urgent')
 commit=()=>{}
 move(multi,2,tasks[1])
 assert.equal(sort,'urgent')
 assert.equal(multi.status,2)
 assert.equal(tasks[6],multi)
 sort='manual'
 move(multi,1,imported)
 assert.equal(tasks[5],multi)
 `,{...env,structuredClone})
})

test('peer links search, save, navigate both ways, preserve independent cards and support plain sibling rows',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:false})
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{};render=()=>{}
   loadWorkspace(wrapDashboard(sample()))
   const [left,right,hidden]=data.tasks
   left.title='Gold';right.title='CNY Film';right.status=1;hidden.archived=true
   data.tasks=[left,right,hidden]
   left.subs=[{name:'Cut',done:false,due:day(2)},{name:'Mix',done:true,due:day(1),dueTime:'12:45'}]
   right.subs=[{name:'Lighting',done:false,due:day(3)}]
   window.openTask=title=>showTask(data.tasks.find(t=>t.title===title))
   window.openRow=(title,i)=>editSub(data.tasks.find(t=>t.title===title),i)
   window.rootNames=()=>active().map(t=>t.title).join(',')
   window.readDoc=()=>JSON.stringify(workspace)
   window.reload=doc=>loadWorkspace(JSON.parse(doc))
   window.removeTask=title=>deleteTree(data.tasks.find(t=>t.title===title))
   window.planMove=()=>planPeerMove(get(data.tasks[0].id),[...data.tasks[0].subs,taskRow(data.tasks[1])])
   window.copyLeft=()=>{
    const dest={id:'target',name:'Personal',content:{tasks:[],projects:[]}}
    workspace.dashboards.push(dest)
    copyToDashboard(data.tasks.find(t=>t.title==='Gold'),dest.id)
    return JSON.stringify(dest.content)
   }
  `)
  const q=s=>w.document.querySelector(s),click=s=>q(s).click()
  const save=()=>q('#dialog form').requestSubmit()
  const toggle=()=>click('.peerToggle'),choose=()=>click('[data-peer]')
  const related=()=>q('#peerRows').textContent
  const content=()=>JSON.parse(w.readDoc()).dashboards[0].content
  const query=term=>{
   const input=q('#peerSearch input')
   input.value=term
   input.dispatchEvent(new w.Event('input',{bubbles:true}))
  }
  const old=w.readDoc()
  w.openTask('Gold');toggle()
  assert.equal(w.document.querySelectorAll('[data-peer]').length,1)
  query('unrelated');assert.equal(q('[data-peer]'),null)
  query('film cny');choose()
  assert.ok(related().includes('CNY Film'))
  toggle();assert.equal(q('[data-peer]'),null)
  click('[data-a="close"]')
  assert.equal(w.readDoc(),old)
  w.openTask('Gold');toggle();choose();save()
  assert.equal(content().peerLinks.length,1)
  assert.equal(w.rootNames(),'Gold,CNY Film')
  const saved=content()
  assert.equal(saved.tasks[0].subs.length,2)
  assert.equal(saved.tasks[1].status,1)
  w.reload(w.readDoc());w.openTask('CNY Film')
  assert.ok(related().includes('Gold'))
  w.confirm=()=>false
  assert.equal(w.planMove(),null)
  assert.equal(content().peerLinks.length,1)
  q('[name=title]').value='CNY Final'
  click('#peerRows .detailLink')
  assert.equal(q('[name=title]').value,'Gold')
  assert.ok(related().includes('CNY Final'))
  click('#peerRows .detailLink')
  assert.equal(q('[name=title]').value,'CNY Final')
  w.confirm=()=>false
  click('#peerRows .icon');assert.ok(related().includes('Gold'))
  w.confirm=()=>true
  click('#peerRows .icon');save()
  w.openTask('Gold')
  assert.equal(related(),'')
  assert.equal(w.rootNames(),'Gold,CNY Final')
  w.openRow('Gold',0);toggle()
  assert.equal(w.document.querySelectorAll('[data-peer]').length,2)
  query('mix');choose()
  toggle()
  assert.equal(w.document.querySelectorAll('[data-peer]').length,1)
  query('mix');assert.equal(q('[data-peer]'),null)
  click('[data-a="close"]')
  assert.equal(content().tasks.length,3)
  w.openRow('Gold',0);toggle();query('mix');choose()
  click('#peerRows .detailLink')
  assert.equal(q('[name=title]').value,'Mix')
  assert.ok(related().includes('Cut'))
  assert.equal(w.rootNames(),'Gold,CNY Final')
  const sub=content().tasks.find(t=>t.title==='Mix')
  assert.equal(sub.status,2);assert.equal(sub.dueTime,'12:45')
  toggle();query('lighting');choose();save()
  assert.equal(content().peerLinks.length,2)
  w.openRow('CNY Final',0)
  assert.ok(related().includes('Mix'))
  click('[data-a="close"]')
  const copy=JSON.parse(w.copyLeft())
  assert.equal(copy.peerLinks.length,1)
  assert.ok(copy.peerLinks[0].every(id=>copy.tasks.some(t=>t.id===id)))
  w.removeTask('Gold')
  assert.equal(content().peerLinks.length,0)
  assert.equal(w.rootNames(),'CNY Final')
  assert.ok(content().tasks.find(t=>t.title==='Lighting'))
 }finally{await tick();w.close()}
})

test('hover lights only direct peer cards across lanes and clears without editing tasks',()=>{
 const dom=new JSDOM('<div id="app"></div><div id="pop"></div><dialog></dialog><div id="msg"></div><input id="import">',{runScripts:'outside-only'})
 const w=dom.window
 try{
  w.eval('const icons={};'+clientSource+`
   const base=sample()
   base.tasks=base.tasks.slice(0,5)
   base.tasks.forEach((task,i)=>{task.id='abcde'[i];task.status=i%2;task.open=true;task.due=day(i===1?6:i+1);task.subs=[{name:'Part',due:task.due,done:false}]})
   base.peerLinks=[['a','b'],['c','a'],['b','d']]
   loadWorkspace(wrapDashboard(base))
   window.snapshot=()=>JSON.stringify(workspace)
   window.display=scopeName=>{scope=scopeName;get('b').status=scope==='all'?2:1;app.innerHTML=board(results())}
  `)
  const before=w.snapshot()
  const card=id=>w.document.querySelector('.card[data-id="'+id+'"]')
  const lit=()=>[...w.document.querySelectorAll('.peerLit')].map(c=>c.dataset.id).sort().join('')
  function pointer(el,event,relatedTarget=null,pointerType='mouse'){
   const ev=new w.MouseEvent(event,{bubbles:true,relatedTarget})
   Object.defineProperty(ev,'pointerType',{value:pointerType})
   el.dispatchEvent(ev)
  }
  for(const scope of ['all','today']){
   w.display(scope)
   const a=card('a'),b=card('b'),title=a.querySelector('.title'),sub=a.querySelector('.subname')
   assert.notEqual(a.closest('.lane'),b.closest('.lane'))
   Object.defineProperty(a.closest('.board'),'scrollWidth',{value:800})
   a.getBoundingClientRect=()=>({left:10,right:310,top:20,height:320})
   card('c').getBoundingClientRect=()=>({left:10,right:310,top:500,height:90})
   b.getBoundingClientRect=()=>({left:324,right:624,top:20,height:120})
   pointer(title,'pointerover')
   const paths=[...w.document.querySelectorAll('.peerLines>path')].map(p=>p.getAttribute('d'))
   assert.ok(paths.some(p=>/^M310 180 C.+ 310 545$/.test(p)))
   assert.ok(paths.some(p=>/^M310 180 C.+ 324 80$/.test(p)))
   assert.equal(w.document.querySelector('.peerLines marker'),null)
   assert.equal(lit(),'abc')
   assert.equal(w.document.querySelectorAll('.peerLines>path').length,2)
   pointer(title,'pointerout',sub)
   pointer(sub,'pointerover',title)
   assert.equal(lit(),'abc')
   assert.equal(w.document.querySelectorAll('.peerLines>path').length,2)
   pointer(sub,'pointerout',b)
   pointer(b,'pointerover',sub)
   assert.equal(lit(),'abd')
   pointer(b,'pointerout')
   assert.equal(w.document.querySelector('.peerLines'),null)
   assert.equal(lit(),'')
   pointer(card('e'),'pointerover')
   assert.equal(lit(),'')
   pointer(a,'pointerover',null,'touch')
   assert.equal(lit(),'')
   pointer(a,'pointerover')
   w.dispatchEvent(new w.Event('blur'))
   assert.equal(lit(),'')
  }
  assert.equal(w.snapshot(),before)
 }finally{w.close()}
})

test('legacy pending and active tasks share a two-column lane with one header and one total',()=>{
 const dom=new JSDOM('<div id="app"></div><div id="pop"></div><dialog></dialog><div id="msg"></div><input id="import">',{runScripts:'outside-only'})
 const w=dom.window
 try{
  w.matchMedia=()=>({matches:true})
  w.eval('const icons={};'+clientSource+`
   const base=sample()
   base.tasks=base.tasks.slice(0,6)
   base.tasks.forEach((t,i)=>{t.id='abcdef'[i];t.status=i===5?2:i%2;t.due=day(5-i);t.subs=[]})
   base.statusWidths=[800,365,320]
   loadWorkspace(wrapDashboard(base))
   window.toggleFifth=()=>{base.tasks[4].archived=!base.tasks[4].archived}
   window.before=JSON.stringify(base)
   window.snapshot=()=>JSON.stringify(data)
   window.mount=mode=>{scope=mode;app.innerHTML=board(results())+list(results())}
  `)
  w.mount('all')
  const q=s=>w.document.querySelector(s)
  const items=s=>[...w.document.querySelectorAll(s)]
  assert.equal(items('.lane').length,2)
  assert.equal(items('.laneHead b').map(e=>e.textContent).join(','),'进行中,已完成')
  assert.equal(items('.laneHead .badge').map(e=>e.textContent).join(','),'5,1')
  assert.equal(items('.activeStack').length,2)
  assert.equal(items('.activeStack:first-child .card').map(e=>e.dataset.id).join(''),'eca')
  assert.equal(items('.activeStack:last-child .card').map(e=>e.dataset.id).join(''),'db')
  assert.equal(items('.activeCards .card').sort((a,b)=>a.style.order-b.style.order).map(e=>e.dataset.id).join(''),'edcba')
  assert.equal(q('.lane[data-index="2"] .card').dataset.id,'f')
  assert.equal(q('.board').style.getPropertyValue('--columns'),'calc(2 * 365px + var(--lane-gap)) 320px')
  assert.equal(items('.lane:first-child .outeradd').length,1)
  assert.equal(q('.lane:first-child .outeradd').dataset.a,'new:1')
  q('[data-a="more:a"]').click()
  assert.equal(items('#pop [data-a^="move:"]').length,2)
  assert.ok(q('#pop [data-a="move:a:1"]').classList.contains('chosen'))
  assert.ok(!w.document.body.innerHTML.includes('待办'))
  assert.equal(w.snapshot(),w.before)
  w.toggleFifth()
  w.mount('all')
  assert.equal(items('.activeStack').length,0)
  assert.equal(items('.lane:first-child > .card').length,4)
  assert.equal(q('.board').style.getPropertyValue('--columns'),'365px 320px')
  w.toggleFifth()
  w.mount('all')
  assert.equal(items('.activeStack').length,2)
  w.mount('today')
  assert.equal(items('.lane').length,4)
  assert.equal(items('.activeCards').length,0)
  assert.equal(items('.card').length,5)
 }finally{w.close()}
})

test('sharing requires an explicit scoped grant, sends only visible task fields, and revokes on delete',async t=>{
 const env={BUCKET:memory(),SHARE_WRITER:'private-test-value',SHARE_READER_ORIGIN:'https://reader.example.test'}
 const sent=[]
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  assert.equal(url,'https://reader.example.test/publish')
  assert.equal(options.headers['X-Share-Writer'],env.SHARE_WRITER)
  const body=JSON.parse(options.body)
  sent.push({token:options.headers['X-View-Key'],...body})
  return new Response(body.revoked?'stopped':'saved')
 })
 const send=(path,method,body,user='alice',origin='https://example.test')=>worker.fetch(new Request('https://example.test/api/'+path,{
  method,headers:{'Content-Type':'application/json','X-Workspace-Version':version,'oai-authenticated-user-id':user,Origin:origin},body:JSON.stringify(body)}),env)
 let version='empty'
 const task={id:'a',title:'Active',due:'2027-01-02',status:1,notes:'PRIVATE',images:['PRIVATE'],subs:[{name:'Sub',taskId:'b',done:false}]}
 const data={version:2,current:'main',dashboards:[
  {id:'main',name:'Shared',content:{projects:[{name:'PRIVATE'}],tasks:[task,
   {...task,id:'b',title:'Sub',subs:[{name:'Nested',done:true}]},
   {...task,id:'c',title:'PRIVATE',archived:true,subs:[]}]}},
  {id:'other',name:'PRIVATE',content:{projects:[{}],tasks:[]}}]}
 const save=async()=>{version=(await (await send('workspace','PUT',data)).json()).version}
 const share=(action,...args)=>send('share','POST',{action,id:'main',version},...args)
 await save()
 assert.deepEqual(await (await share('get')).json(),{})
 assert.equal((await share('start','')).status,401)
 assert.equal((await share('start','bob')).status,409)
 assert.equal((await share('start','alice','https://untrusted.test')).status,403)
 assert.equal(sent.length,0)
 const first=await (await share('start')).json()
 const link=new URL(first.url)
 assert.equal(link.hash.slice(1),sent[0].token)
 assert.equal(sent[0].board.tasks.length,1)
 assert.equal(sent[0].board.tasks[0].subs[0].subs[0].title,'Nested')
 assert.ok(!JSON.stringify(sent).includes('PRIVATE'))
 assert.equal((await (await share('get')).json()).url,first.url)
 task.title='Changed'
 await save()
 assert.equal(sent.at(-1).board.tasks[0].title,'Changed')
 assert.equal(sent.at(-1).token,sent[0].token)
 assert.equal((await share('stop')).status,200)
 assert.equal(sent.at(-1).revoked,true)
 assert.deepEqual(await (await share('get')).json(),{})
 const second=await (await share('start')).json()
 assert.notEqual(second.url,first.url)
 data.dashboards.shift();data.current='other'
 await save()
 assert.equal(sent.at(-1).revoked,true)
 assert.equal(sent.at(-1).token,new URL(second.url).hash.slice(1))
})

test('mobile and desktop sidebar search, sorting and selected board share controls',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const fixture=JSON.parse(value)
 const task=(id,title,subs=[])=>({id,title,subs,status:1,notes:'',due:''})
 fixture.dashboards[0].content.tasks=[
  task('clip','ABC Clip'),task('other','Other'),task('video','ABC Video',[{taskId:'clip',name:'ABC Clip',nested:true}]),
  task('root','Production',[{taskId:'video',name:'ABC Video'}]),task('art','ABC Artwork')
 ]
 for(const desktop of [false,true]){
  const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
  const w=dom.window
  try{
   let copied=''
   const url='https://example.test/#test'
   const requests=[]
   w.innerWidth=desktop?1366:390
   w.matchMedia=()=>({matches:desktop})
   w.structuredClone=structuredClone
   w.AbortSignal=AbortSignal
   w.confirm=()=>true
   w.navigator.clipboard={writeText:async str=>{copied=str}}
   w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
   w.HTMLDialogElement.prototype.close=function(){this.open=false}
   w.fetch=async (path,opts)=>{
    if(path==='/api/workspace')return new Response(JSON.stringify(fixture),{headers:{'X-Workspace-Version':'test'}})
    const body=JSON.parse(opts.body)
    requests.push(body.action+':'+body.id)
    return Response.json(body.action==='start'?{url}:{})
   }
   w.eval(w.document.querySelector('body script').textContent)
   await tick()
   const q=s=>w.document.querySelector(s)
   q('.foot').click()
   assert.equal(q('.accountExit').pathname,'/signout-with-chatgpt')
   assert.equal(q('.accountExit').target,'_top')
   q('.foot').click()
   assert.equal(q('.accountExit'),null)
   assert.equal(q('.brand .grow').textContent,'TASKMAN')
   assert.ok(q('.brand > svg[shape-rendering="crispEdges"]'))
   assert.equal(q('.search').textContent,'搜索任务')
   assert.ok(q('[data-a="scope:today"]').textContent.includes('截止日期'))
   assert.equal(w.document.querySelectorAll('[data-a="settings"]').length,1)
   q('.tools [data-a="sort"] + [data-a="settings"]').click()
   assert.equal(q('#dialog h2').textContent,'设置')
   q('#dialog [data-a="close"]').click()
   q('[data-a="sort"]').click()
   assert.deepEqual([...w.document.querySelectorAll('#pop .menu button')].map(b=>b.textContent),['紧急优先','手动排序','优先级'])
   assert.ok(q('#pop [data-a="setsort:urgent"].chosen'))
   q('#pop [data-a="setsort:urgent"]').click()
   w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'k',bubbles:true,ctrlKey:desktop,metaKey:!desktop}))
   const input=q('#dialog [name=query]')
   assert.equal(w.document.activeElement===input,desktop)
   input.focus()
   assert.equal(w.document.activeElement,input)
   const matches=()=>[...w.document.querySelectorAll('#matches button')].map(b=>b.dataset.a)
   assert.deepEqual(matches(),['edit:other','edit:root','edit:art','edit:clip','edit:video'])
   input.value='abc'
   input.dispatchEvent(new w.Event('input'))
   assert.deepEqual(matches(),['edit:root','edit:art','edit:clip','edit:video'])
   q('#dialog [data-a="close"]').click()
   q('.heading .shareButton').click();await tick()
   assert.deepEqual(requests,['get:main'])
   q('#sharePanel .primary').click();await tick()
   q('.shareCopy button').click();await tick()
   assert.equal(copied,url)
   q('.shareOps .danger').click();await tick()
   assert.equal(q('.shareCopy'),null)
   assert.deepEqual(requests,['get:main','start:main','stop:main'])
  }finally{w.close()}
 }
})

test('automatic deadlines unlock on last completion or removal and restore manual edits after reopening',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:false})
  w.confirm=()=>true
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{},syncLabel=()=>''
   const content=sample(), root=content.tasks[0]
   root.id='gold';root.open=true;root.due='2027-01-05';root.dueTime='13:05'
   root.subs=[
    {name:'Clip',due:'2027-01-08',dueTime:'15:00',done:false},
    {name:'Main',due:'2027-01-08',dueTime:'09:30',done:false},
    {name:'Social',due:'2027-01-11',done:false},
    {name:'ID',due:'2027-01-15',done:false}]
   content.tasks=[root]
   loadWorkspace(wrapDashboard(content))
   window.currentDue=()=>get('gold').due+' '+get('gold').dueTime
   window.draftDue=()=>draft.due+' '+draft.dueTime
   render()
  `)
  const q=s=>w.document.querySelector(s),click=s=>q(s).click()
  const toggle=i=>click('[data-a="check:gold:'+i+'"]')
  const field=()=>q('.taskProperties .dateButton')
  const open=()=>click('.card .title')
  assert.equal(w.currentDue(),'2027-01-08 09:30')
  toggle(1)
  assert.equal(w.currentDue(),'2027-01-08 15:00')
  toggle(0)
  assert.equal(w.currentDue(),'2027-01-11 ')
  toggle(1)
  assert.equal(w.currentDue(),'2027-01-08 09:30')
  open()
  assert.equal(field().disabled,true)
  assert.equal(field().textContent,'2027/01/08')
  const tickRow=i=>w.document.querySelectorAll('#lines input[type=checkbox]')[i].click()
  tickRow(1);assert.equal(field().textContent,'2027/01/11')
  tickRow(2);assert.equal(field().textContent,'2027/01/15')
  tickRow(3)
  assert.equal(field().disabled,false)
  assert.equal(field().textContent,'2027/01/05')
  assert.equal(w.draftDue(),'2027-01-05 13:05')
  assert.equal(q('.taskProperties small'),null)
  field().click()
  click('[data-today]')
  q('.datePicker [aria-label="小时"]').value='16'
  q('.datePicker [aria-label="分钟"]').value='24'
  click('[data-apply]')
  const manual=w.draftDue()
  assert.ok(manual.endsWith(' 16:24'))
  tickRow(1)
  assert.equal(field().disabled,true)
  assert.equal(w.draftDue(),'2027-01-08 09:30')
  tickRow(1)
  assert.equal(w.draftDue(),manual)
  click('#dialog [data-a="close"]')
  assert.equal(w.currentDue(),'2027-01-08 09:30')
  open()
  for(let n=0;n<4;n++)click('#lines [data-a="removeLine"]')
  assert.equal(field().disabled,false)
  assert.equal(w.draftDue(),'2027-01-05 13:05')
  field().click()
  click('[data-day="2027-01-04"]')
  click('[data-apply]')
  assert.equal(field().textContent,'2027/01/04')
  click('#dialog [data-a="newLine"]')
  assert.equal(field().disabled,true)
  assert.equal(field().textContent,'暂无截止日期')
  assert.equal(q('#lines .dateButton').textContent,'Pending')
  assert.equal(q('#lines .dateButton svg'),null)
  click('#lines .dateButton')
  click('[data-today]')
  click('[data-apply]')
  assert.equal(field().textContent,q('#lines .dateButton').textContent)
  q('#lines input[type=text]').value='New'
  q('#lines input[type=text]').dispatchEvent(new w.Event('input',{bubbles:true}))
  const newDue=w.draftDue()
  q('#dialog form').requestSubmit()
  assert.equal(w.currentDue(),newDue)
  toggle(0)
  assert.equal(w.currentDue(),'2027-01-04 13:05')
  open()
  assert.equal(field().disabled,false)
  field().click()
  click('[data-today]')
  q('.datePicker [aria-label="小时"]').value='16'
  q('.datePicker [aria-label="分钟"]').value='24'
  click('[data-apply]')
  q('#dialog form').requestSubmit()
  assert.equal(w.currentDue(),manual)
  toggle(0)
  assert.equal(w.currentDue(),newDue)
  toggle(0)
  assert.equal(w.currentDue(),manual)
  open()
  field().click()
  click('[data-clear]')
  q('#dialog form').requestSubmit()
  assert.equal(w.currentDue(),' ')
  toggle(0);toggle(0)
  assert.equal(w.currentDue(),' ')

  // The second-level dialog and its date button in the parent share the lock.
  toggle(0)
  click('[data-a="sub:gold:0"]')
  click('#dialog [data-a="newLine"]')
  const input=q('#lines input[type=text]')
  input.value='Edit'
  input.dispatchEvent(new w.Event('input',{bubbles:true}))
  assert.equal(field().disabled,true)
  q('#dialog form').requestSubmit()
  open()
  assert.equal(q('#lines .dateButton').textContent,'Pending')
  assert.equal(q('#lines .dateButton').disabled,true)
  assert.equal(q('#lines .dateButton svg'),null)
  click('#lines .detailLink')
  tickRow(0)
  assert.equal(field().disabled,false)
  field().click()
  click('[data-today]')
  click('[data-apply]')
  const nestedDate=w.draftDue()
  q('#dialog form').requestSubmit()
  assert.equal(w.currentDue(),nestedDate)
  open()
  assert.equal(field().disabled,true)
  assert.equal(q('#lines .dateButton').disabled,false)
  click('#lines .dateButton')
  q('.datePicker [aria-label="小时"]').value='16'
  q('.datePicker [aria-label="分钟"]').value='24'
  click('[data-apply]')
  assert.equal(w.draftDue(),manual)
  q('#dialog form').requestSubmit()
  assert.equal(w.currentDue(),manual)
 }finally{await tick();w.close()}
})

test('nested deadlines propagate the restored date through linked rows',()=>{
 const tasks=[
  {id:'a',due:'2026-09-01',subs:[{taskId:'b',due:'2026-10-01',done:false},{due:'2027-01-11',done:false}]},
  {id:'c',due:'2027-01-08',dueTime:'10:02',subs:[]},
  {id:'b',due:'2026-10-01',subs:[{taskId:'c',done:false},{due:'2027-01-08',done:false}]}]
 const env={tasks}
 runInNewContext(readFileSync('deadlines.js','utf8')+';globalThis.derive=()=>deriveDeadlines(tasks)',env)
 const [root,leaf,parent]=tasks
 env.derive()
 assert.equal(root.due,'2027-01-08')
 assert.equal(root.dueTime,'10:02')
 assert.equal(root.subs[0].dueTime,'10:02')
 parent.subs[0].done=true
 env.derive()
 assert.equal(root.dueTime,'')
 assert.equal(root.due,'2027-01-08')
 parent.subs[1].done=true
 env.derive()
 assert.equal(parent.due,'2026-10-01')
 assert.equal(root.due,'2026-10-01')
 parent.due='2027-01-10'
 parent.dueTime='08:29'
 env.derive()
 assert.equal(root.due,'2027-01-10')
 assert.equal(root.dueTime,'08:29')
 leaf.due='2027-01-03'
 parent.subs[0].done=false
 env.derive()
 assert.equal(root.due,'2027-01-03')
 root.subs[0].done=true
 env.derive()
 assert.equal(root.due,'2027-01-11')
})

test('legacy dates in existing shared boards refresh without altering the stored workspace on read',async t=>{
 const env={BUCKET:memory(),SHARE_WRITER:'test-only',SHARE_READER_ORIGIN:'https://reader.example.test'}
 const path='workspaces/old.json'
 const original=JSON.parse(value)
 const task={title:'Parent',id:'abc',due:'2027-01-05',status:1,subs:[{name:'Next',due:'2027-01-08',done:false}]}
 original.dashboards[0].content.tasks.push(task)
 const raw=JSON.stringify(original),first={onlyIf:{etagDoesNotMatch:'*'}}
 await env.BUCKET.put(path,raw,first)
 await env.BUCKET.put('sharing/'+path,JSON.stringify({serial:1,links:[{id:'main',token:'test'}]}),first)
 let sent
 t.mock.method(globalThis,'fetch',async (_,opts)=>{
  sent=JSON.parse(opts.body).board
  return new Response('saved')
 })
 const jobs=[]
 const res=await worker.fetch(new Request('https://example.test/api/workspace',{headers:{'oai-authenticated-user-id':'old'}}),env,{waitUntil:promise=>jobs.push(promise)})
 const data=await res.json()
 await Promise.all(jobs)
 assert.equal(data.dashboards[0].content.tasks[0].due,'2027-01-08')
 assert.equal(sent.tasks[0].due,'2027-01-08')
 assert.equal(sent.tasks[0].manualDeadline,undefined)
 assert.equal((await env.BUCKET.get(path)).body,raw)
})

test('parent creation date survives storage and legacy blank fields restore only when appropriate',async()=>{
 const work=JSON.parse(value)
 const row={name:'Child',due:'2027-01-15',dueTime:'09:00',done:false}
 const task={id:'parent',title:'Parent',due:'2027-01-31',dueTime:'17:30',subs:[row]}
 const legacy={due:'2027-01-31',dueTime:'17:30',unlocked:true}
 const complete={due:'',subs:[{...row,done:true}]}
 work.dashboards[0].content.tasks.push(task,
  {...complete,id:'blank',manualDeadline:legacy},
  {...complete,id:'cleared',manualDeadline:{...legacy,due:'',dueTime:'',afterCompletion:true}},
  {...complete,id:'unset'})
 let version='empty'
 async function roundtrip(data){
  const res=await call('restore-parent',JSON.stringify(data),version)
  assert.equal(res.status,200)
  version=(await res.json()).version
  return (await call('restore-parent')).json()
 }
 const stored=await roundtrip(work)
 const [parent,blank,cleared,unset]=stored.dashboards[0].content.tasks
 assert.equal(parent.due,'2027-01-15')
 assert.equal(blank.due,'2027-01-31')
 assert.equal(blank.dueTime,'17:30')
 assert.equal(cleared.due,'')
 assert.equal(unset.due,'')
 parent.subs[0].done=true
 const restored=(await roundtrip(stored)).dashboards[0].content.tasks[0]
 assert.equal(restored.due,'2027-01-31')
 assert.equal(restored.dueTime,'17:30')
 assert.equal(restored.manualDeadline.unlocked,true)
})

test('parent deletion offers keep or cascade, protects linked records and supports undo and nested drafts',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:false})
  w.confirm=()=>true
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{},syncLabel=()=>''
   const content=sample()
   const task=(id,subs=[])=>({...content.tasks[0],id,title:id,subs,status:1,open:true,notes:id+' note',due:''})
   const plain={name:'Plain',due:'2027-01-15',dueTime:'13:10',done:true}
   const grand=task('grand')
   const child=task('child',[{...taskRow(grand),nested:true},plain])
   const linked=task('linked'),peer=task('peer')
   const root=task('root',[{...taskRow(child),nested:true},plain,taskRow(linked)])
   content.tasks=[root,child,grand,linked,peer]
   content.peerLinks=[['root','peer'],['child','linked']]
   loadWorkspace(wrapDashboard(content))
   window.doc=()=>JSON.stringify(data)
   render()
  `)
  const q=s=>w.document.querySelector(s),click=s=>q(s).click()
  const original=w.doc(),state=()=>JSON.parse(w.doc())
  const start=()=>{click('[data-a="more:root"]');click('[data-a="delete:root"]')}
  const undo=()=>{click('#msg [data-a="undo"]');assert.equal(w.doc(),original)}
  start()
  assert.equal(q('.deleteChoices :checked').value,'delete')
  assert.equal(q('#dialog footer .primary').textContent,'一同删除')
  assert.match(q('#dialog').textContent,/关联进来的已有任务会保留/)
  click('#dialog footer .soft')
  assert.equal(w.doc(),original)
  start()
  click('.deleteChoices input[value="keep"]')
  assert.equal(q('#dialog footer .primary').textContent,'仅删除母任务')
  click('#dialog footer .primary')
  const kept=state()
  assert.equal(kept.tasks.length,5)
  assert.equal(kept.tasks.find(t=>t.id==='child').subs[0].taskId,'grand')
  assert.equal(kept.tasks.find(t=>t.id==='grand').notes,'grand note')
  const item=kept.tasks.find(t=>t.title==='Plain')
  assert.equal(item.status,2)
  assert.equal(item.due,'2027-01-15')
  assert.equal(item.dueTime,'13:10')
  assert.ok(q('.card[data-id="child"]'))
  assert.ok(q('.card[data-id="linked"]'))
  assert.equal(q('.card[data-id="grand"]'),null)
  assert.deepEqual(kept.peerLinks,[['child','linked']])
  undo()
  start()
  assert.equal(q('.deleteChoices :checked').value,'delete')
  assert.equal(q('#dialog footer .primary').textContent,'一同删除')
  click('#dialog footer .primary')
  assert.deepEqual(state().tasks.map(t=>t.id),['linked','peer'])
  assert.deepEqual(state().peerLinks,[])
  undo()
  for(const mode of ['cancel','keep','delete']){
   click('.card[data-id="root"] .title')
   const remove=()=>click('#lines [data-a="removeLine"]')
   remove()
   click('dialog:not(#dialog) footer .soft')
   assert.equal(q('#dialog').open,true)
   assert.equal(w.document.querySelectorAll('#lines .sub').length,3)
   remove()
   assert.equal(q('.deleteChoices :checked').value,'delete')
   if(mode==='keep')click('.deleteChoices input[value="keep"]')
   click('dialog:not(#dialog) footer .primary')
   assert.equal(w.doc(),original)
   if(mode==='cancel'){
    click('#dialog footer .soft')
    assert.equal(w.doc(),original)
    continue
   }
   click('#dialog footer .primary')
   assert.equal(state().tasks.some(t=>t.id==='child'),false)
   assert.equal(state().tasks.some(t=>t.id==='grand'),mode==='keep')
   assert.equal(state().tasks.some(t=>t.title==='Plain'),mode==='keep')
   undo()
  }
  click('[data-a="more:peer"]');click('[data-a="delete:peer"]')
  assert.equal(q('.deleteChoices'),null)
  click('#dialog footer .primary')
  assert.equal(state().tasks.some(t=>t.id==='peer'),false)
  undo()
 }finally{await tick();w.close()}
})

test('custom groups support task creation, moves, rename and removal within one dashboard',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:true})
  w.scrollTo=()=>{}
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{},syncLabel=()=>''
   const content=sample()
   content.tasks=[{...content.tasks[0],id:'old',status:2,subs:[]}]
   window.seedLanes=()=>{
    data.tasks=Array.from({length:6},(_,i)=>({...sample().tasks[0],id:'test'+i,status:i===5?2:1,open:i===0,subs:[{name:'Check',done:false}]}))
    render()
   }
   window.expanded=()=>data.tasks.map(t=>Number(t.open)).join('')
   loadWorkspace(wrapDashboard(content))
   workspace.dashboards.push({id:'second',name:'Other',content:sample()})
   window.reload=()=>{loadWorkspace(JSON.parse(JSON.stringify(workspace)));render()}
   render()
  `)
  const q=s=>w.document.querySelector(s),click=a=>q('[data-a="'+a+'"]').click()
  const submit=()=>q('#dialog form').requestSubmit()
  const name=n=>{q('#dialog [name=name]').value=n;submit()}
  const count=i=>q('.lane[data-index="'+i+'"] .badge').textContent
  const order=()=>[...w.document.querySelectorAll('.lane')].map(l=>+l.dataset.index)
  const shift=(id,key)=>q('.lane[data-index="'+id+'"] .laneGrip').dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true}))
  click('newGroup');name('进行中')
  assert.ok(q('#error').textContent)
  name('Review')
  click('new:3')
  q('#dialog [name=title]').value='Draft'
  submit()
  assert.equal(count(3),'1')
  click('more:old');click('move:old:3')
  assert.equal(count(3),'2')
  assert.equal(count(2),'0')
  click('lane:3');click('renameGroup:3');name('Review & <test>')
  shift(3,'ArrowLeft')
  shift(1,'ArrowRight')
  assert.deepEqual(order(),[3,1,2])
  w.reload()
  assert.deepEqual(order(),[3,1,2])
  assert.equal(q('.lane[data-index="3"] b').textContent,'Review & <test>')
  assert.equal(count(3),'2')
  click('scope:today')
  assert.equal(q('.addGroup'),null)
  assert.equal(w.document.querySelectorAll('.lane').length,4)
  assert.deepEqual(order(),[0,1,2,3])
  shift(3,'ArrowLeft')
  w.reload()
  assert.deepEqual(order(),[0,1,3,2])
  click('switch:second')
  assert.deepEqual(order(),[1,2])
  assert.equal(w.document.querySelectorAll('.lane').length,2)
  click('switch:main')
  assert.deepEqual(order(),[3,1,2])
  click('lane:3');click('deleteGroup:3');submit()
  assert.equal(count(1),'2')
  assert.equal(q('.lane[data-index="3"]'),null)
  assert.deepEqual(order(),[1,2])
  click('undo')
  assert.deepEqual(order(),[3,1,2])
  assert.equal(count(3),'2')
  w.seedLanes()
  assert.equal(q('[data-a="expandAll"]'),null)
  click('openLane:1')
  assert.equal(w.expanded(),'111110')
  click('openLane:2')
  click('shutLane:1')
  assert.equal(w.expanded(),'000001')
 }finally{w.close()}
})

test('drop onto another dashboard is atomic, remaps nested tasks, confirms external links and supports undo',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:true})
  w.scrollTo=()=>{}
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{},syncLabel=()=>''
   const sourceBoard=sample()
   const task=(id,extra={})=>({...sourceBoard.tasks[0],id,title:id,subs:[],due:'',...extra})
   const leaf=task('leaf',{due:'2027-01-05',dueTime:'12:15',notes:'原始备注',project:'p1'})
   const a=task('a',{subs:[taskRow(leaf)]}),b=task('b',{status:2})
   const root=task('root',{groupId:'old',subs:[{...taskRow(a),nested:true},taskRow(b)]})
   sourceBoard.tasks=[root,a,b,leaf,task('other'),task('done',{status:2})]
   sourceBoard.groups=[{id:'old',name:'Review'}]
   sourceBoard.peerLinks=[['a','b'],['root','other']]
   const value=wrapDashboard(sourceBoard)
   value.dashboards.push({id:'dest',name:'Personal',content:{
    tasks:[task('a')],projects:[sourceBoard.projects[0]],groups:[{id:'new',name:'review'}]
   }})
   loadWorkspace(value)
   window.snapshot=()=>JSON.stringify(workspace)
   render()
  `)
  const q=s=>w.document.querySelector(s),click=a=>q('[data-a="'+a+'"]').click()
  const start=w.snapshot(),drop=(id,board)=>{
   const card=q('.card[data-id="'+id+'"]'),row=q('[data-board="'+board+'"] .nav')
   const dataTransfer={setData(){}}
   for(const [type,target] of [['dragstart',card],['dragover',row],['drop',row],['dragend',card]]){
    target.dispatchEvent(Object.assign(new w.Event(type,{bubbles:true,cancelable:true}),{dataTransfer,clientX:100,clientY:250}))
    if(type==='dragover')assert.equal(!!q('.dropBoard'),board!=='main')
   }
   assert.equal(q('.dragging,.dropBoard,.dragBoards'),null)
  }
  drop('root','main')
  assert.equal(w.snapshot(),start)
  drop('root','dest')
  assert.match(q('dialog').textContent,/解除.*1 组/)
  click('close')
  assert.equal(w.snapshot(),start)
  drop('root','dest')
  q('dialog form').requestSubmit()
  const [src,dest]=JSON.parse(w.snapshot()).dashboards.map(d=>d.content)
  assert.deepEqual(src.tasks.map(t=>t.id),['other','done'])
  assert.deepEqual(src.peerLinks,[])
  const [root,a,b,leaf,existing]=dest.tasks
  assert.equal(root.groupId,'new')
  assert.equal(root.dueTime,'12:15')
  assert.equal(existing.id,'a')
  assert.notEqual(a.id,existing.id)
  assert.equal(root.subs[0].taskId,a.id)
  assert.equal(root.subs[1].done,true)
  assert.equal(a.subs[0].taskId,leaf.id)
  assert.equal(leaf.notes,'原始备注')
  assert.equal(leaf.project,dest.projects[1].id)
  assert.deepEqual(dest.peerLinks,[[a.id,b.id]])
  click('undo')
  assert.equal(w.snapshot(),start)
  click('more:done');click('moveTask:done');click('moveTo:done:dest')
  assert.equal(JSON.parse(w.snapshot()).dashboards[1].content.tasks[0].status,2)
 }finally{w.close()}
})

test('archive groups support an empty mobile board and keep original task state on restore',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.innerWidth=390
  w.matchMedia=()=>({matches:false})
  w.scrollTo=()=>{}
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{},syncLabel=()=>''
   loadWorkspace(wrapDashboard(sample()))
   data.groups=[{id:'original',name:'Review'}]
   data.tasks=[{...data.tasks[0],id:'open',groupId:'original'},{...data.tasks.at(-1),id:'done'}]
   window.fillArchive=()=>{data.tasks.forEach(t=>t.archived=true);render()}
   window.reload=()=>{loadWorkspace(JSON.parse(JSON.stringify(workspace)));render()}
   render()
  `)
  const q=s=>w.document.querySelector(s),click=a=>q('[data-a="'+a+'"]').click()
  const names=()=>[...w.document.querySelectorAll('.laneGrip')].map(el=>el.textContent)
  const name=n=>{q('#dialog [name=name]').value=n;q('#dialog form').requestSubmit()}
  click('scope:archive')
  assert.deepEqual(names(),['已完成'])
  assert.equal(q('.outeradd'),null)
  assert.equal(q('.heading [data-a=newGroup]'),null)
  assert.ok(q('.archiveBoard > .lane + .addGroup:last-child'))
  click('newGroup');name('2026')
  click('lane:3');click('renameGroup:3');name('Q4')
  w.fillArchive()
  assert.deepEqual(names(),['已完成','未分组','Q4'])
  for(const id of ['open','done']){
   click('more:'+id)
   assert.equal(q('[data-a="move:'+id+':1"]'),null)
   click('move:'+id+':3')
  }
  w.reload()
  assert.deepEqual(names(),['已完成','Q4'])
  assert.equal(q('.lane[data-index="3"] .badge').textContent,'2')
  click('lane:3');click('deleteGroup:3');q('#dialog form').requestSubmit()
  assert.ok(q('.lane[data-index="2"] [data-id="done"]'))
  assert.ok(q('.lane[data-index="0"] [data-id="open"]'))
  click('undo')
  for(const id of ['open','done']){click('more:'+id);click('archive:'+id)}
  click('scope:all')
  assert.deepEqual(names(),['进行中','已完成','Review'])
  assert.ok(q('.lane[data-index="3"] [data-id="open"]'))
  assert.ok(q('.lane[data-index="2"] [data-id="done"]'))
 }finally{w.close()}
})

test('document schedules recognize matrix, vertical and text layouts without executing cells',()=>{
 const parse=runInNewContext(readFileSync('schedule.js','utf8')+'\nextractSchedule')
 const read=rows=>parse([{name:'Sheet1',rows}],'Campaign','2027-01-01')
 const matrix=read([['','2027-12-28','2027-01-01'],['00:00','','Launch'],['12:00','Teaser','']])
 assert.equal(matrix.cards.length,1)
 assert.equal(matrix.cards[0].subs[0].due,'2026-12-28')
 assert.match(matrix.cards[0].subs[0].warning,/2027-12-28/)
 assert.equal(matrix.cards[0].subs[1].dueTime,'00:00')
 const vertical=read([['任务','子任务','截止日期','时间','负责人'],['Campaign','Shoot','2027/1/3','14:30','Ted'],['','Edit','2027/1/4','',''],['Materials','Post','','','']])
 assert.equal(vertical.cards.length,2)
 assert.equal(vertical.cards[0].subs.length,2)
 assert.equal(vertical.cards[0].subs[0].notes,'负责人 · Ted')
 assert.equal(vertical.cards[0].subs[0].dueTime,'14:30')
 assert.equal(vertical.cards[1].subs[0].due,'')
 const text=read([['年度排期'],['2027年1月3日 12:30 首发'],['2027/01/04 2:15 PM 复盘']])
 assert.equal(text.cards[0].title,'年度排期')
 assert.equal(text.cards[0].subs.length,2)
 assert.equal(text.cards[0].subs[1].dueTime,'14:15')
 assert.throws(()=>read([]),/没有识别到任务/)
})
test('document preview imports only confirmed edits into the selected dashboard with working child links and undo',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.matchMedia=()=>({matches:true})
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{},syncLabel=()=>''
   loadWorkspace(wrapDashboard({...sample(),tasks:[]}))
   workspace.dashboards.push({id:'personal',name:'Personal',content:{...sample(),tasks:[]}})
   window.snapshot=()=>JSON.stringify(workspace)
   window.preview=()=>documentImport({name:'Timeline.txt',text:async()=>'发布计划\\n2027-01-03 12:30 发布\\n2027-01-05 复盘'})
   render()
  `)
  const q=s=>w.document.querySelector(s)
  assert.ok(q('.heading [data-a=parseDoc]'))
  assert.ok(q('.lane [data-a="new:1"]'))
  const before=w.snapshot()
  w.preview()
  await new Promise(r=>setTimeout(r,5))
  assert.equal(w.snapshot(),before)
  const board=q('[name=boardId]')
  board.value='personal'
  board.dispatchEvent(new w.Event('change'))
  q('.docChild .docTitle').value='<img src=x>'
  q('.docChild [type=time]').value='11:15'
  q('dialog form').requestSubmit()
  const [origin,dest]=JSON.parse(w.snapshot()).dashboards
  assert.equal(origin.content.tasks.length,0)
  const [parent,child]=dest.content.tasks
  assert.equal(parent.status,1)
  assert.equal(parent.subs.length,2)
  assert.equal(parent.subs[0].taskId,child.id)
  assert.equal(parent.dueTime,'11:15')
  assert.equal(q('.subname').textContent,'<img src=x>')
  assert.equal(q('.subname img'),null)
  q('[data-a=undo]').click()
  assert.equal(w.snapshot(),before)
 }finally{w.close()}
})

test('sidebar category editing, reassignment of archived and nested tasks, last category and undo',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.matchMedia=()=>({matches:true})
  w.scrollTo=()=>{}
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{},syncLabel=()=>''
   loadWorkspace(wrapDashboard(sample()))
   workspace.dashboards.push({id:'second',name:'Personal',content:sample()})
   data.projects=data.projects.slice(0,2)
   data.tasks=data.tasks.slice(0,2)
   data.tasks[0].archived=true
   data.tasks[0].subs=[{...taskRow(data.tasks[1]),nested:true}]
   loadWorkspace(workspace)
   window.snapshot=()=>JSON.stringify(workspace)
   render()
  `)
  const q=s=>w.document.querySelector(s),click=a=>q('[data-a="'+a+'"]').click()
  const submit=()=>q('dialog form').requestSubmit()
  const edit=id=>q('.projectRow [data-a="project:'+id+'"]').click()
  const content=()=>JSON.parse(w.snapshot()).dashboards[0].content
  edit('p0')
  q('input[name=name]').value='户外广告'
  submit()
  assert.match(q('#error').textContent,/不重复/)
  q('input[name=name]').value='Campaign'
  q('.swatch[data-color="#f187af"]').click()
  assert.equal(q('#projectColor').value,'#f187af')
  q('#projectColor').value='#12ab34'
  submit()
  assert.equal(content().projects[0].color,'#12ab34')
  assert.equal(q('.projectRow .clip').textContent,'Campaign')
  click('scope:p0')
  const before=w.snapshot()
  edit('p0');click('deleteProject:p0');click('close')
  assert.equal(w.snapshot(),before)
  edit('p0');click('deleteProject:p0');submit()
  const moved=content()
  assert.equal(moved.projects.length,1)
  assert.deepEqual(moved.tasks.map(t=>t.project),['p1','p1'])
  assert.equal(moved.tasks[0].archived,true)
  assert.equal(moved.tasks[0].subs[0].taskId,moved.tasks[1].id)
  assert.equal(JSON.parse(w.snapshot()).dashboards[1].content.projects.length,4)
  click('undo')
  assert.equal(w.snapshot(),before)
  edit('p1');click('deleteProject:p1');submit()
  edit('p0');click('deleteProject:p0');submit()
  const last=content()
  assert.equal(last.projects[0].name,'未分类')
  assert.ok(last.tasks.every(t=>t.project===last.projects[0].id))
 }finally{w.close()}
})
test('nested project inheritance, explicit override and resuming follow mode',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/'})
 const w=dom.window
 try{
  w.structuredClone=structuredClone
  w.matchMedia=()=>({matches:false})
  w.HTMLElement.prototype.scrollIntoView=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  w.eval(w.document.querySelector('body script').textContent.split('// Write one document')[0]+`
   var save=()=>{};render=()=>{}
   loadWorkspace(wrapDashboard(sample()))
   data.tasks=data.tasks.slice(0,4)
   const [a,b,c,d]=data.tasks
   data.tasks.forEach((t,i)=>{t.project=i===3?'p2':'p0';t.subs=[];t.title='Task '+i})
   a.subs=[taskRow(b),taskRow(d)]
   b.subs=[taskRow(c)]
   window.openAt=i=>showTask(data.tasks[i])
   window.categories=()=>data.tasks.map(t=>t.project).join(',')
   window.reload=()=>loadWorkspace(JSON.parse(JSON.stringify(workspace)))
  `)
  function change(i,value){
   w.openAt(i)
   assert.equal(w.document.querySelector('#dialog footer [data-a^="archive:"]'),null)
   const field=w.document.querySelector('#dialog [name=project]')
   field.value=value
   field.dispatchEvent(new w.Event('change'))
   field.form.requestSubmit()
   w.reload()
  }
  change(0,'p1')
  assert.equal(w.categories(),'p1,p1,p1,p2')
  change(1,'p2')
  change(0,'p2')
  change(0,'p0')
  assert.equal(w.categories(),'p0,p2,p2,p2')
  change(1,'')
  assert.equal(w.categories(),'p0,p0,p0,p2')
  change(0,'p1')
  assert.equal(w.categories(),'p1,p1,p1,p2')
 }finally{await tick();w.close()}
})
test('account display uses authenticated name safely and falls back to email',async()=>{
 const headers={'oai-authenticated-user-id':'abc','oai-authenticated-user-email':'test@example.test'}
 async function name(){
  const res=await worker.fetch(new Request('https://example.test/',{headers}),{})
  return decodeURIComponent((await res.text()).match(/<body data-account="([^"]*)">/)[1])
 }
 assert.equal(await name(),'test@example.test')
 headers['oai-authenticated-user-full-name-encoding']='percent-encoded-utf-8'
 headers['oai-authenticated-user-full-name']=encodeURIComponent('陈 "<&>')
 assert.equal(await name(),'陈 "<&>')
})

test('read-only header matches the TASKMAN pixel logo and retains its viewing badge',()=>{
 const preview=readFileSync('reader/reader.html','utf8')
 const logo=readFileSync('app.js','utf8').split('const deskPixel=`')[1].split('`')[0]
 assert.ok(preview.includes(logo+'TASKMAN</span>'))
 assert.match(preview,/仅供浏览/)
 assert.doesNotMatch(preview,/Workspace/)
})

test('appearance follows this browser across views, including when storage is unavailable',async()=>{
 const html=await (await call('me',undefined,undefined,'/')).text()
 const theme=readFileSync('reader/theme.html','utf8')
 assert.ok(html.includes(theme))
 const dom=new JSDOM('<meta name="theme-color">'+theme+'<tm-theme></tm-theme>',{runScripts:'outside-only',url:'https://example.test/'})
 const w=dom.window,d=w.document
 try{
  w.eval(d.querySelector('script[data-appearance]').textContent)
  const button=d.querySelector('.themeToggle')
  assert.equal(d.documentElement.dataset.theme,'dark')
  assert.equal(button.getAttribute('aria-label'),'切换到浅色模式')
  button.click()
  assert.equal(w.localStorage.getItem('taskman.theme'),'light')
  d.body.innerHTML='<tm-theme></tm-theme>'
  assert.equal(d.querySelector('button').title,'切换到深色模式')
  w.dispatchEvent(new w.StorageEvent('storage',{key:'taskman.theme',newValue:'dark'}))
  assert.equal(d.documentElement.dataset.theme,'dark')
  Object.defineProperty(w,'localStorage',{get(){throw Error('disabled')}})
  d.querySelector('button').click()
  assert.equal(d.documentElement.dataset.theme,'light')
 }finally{w.close()}
})

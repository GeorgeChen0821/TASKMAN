
'use strict'
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)]
const app=$('#app'),pop=$('#pop'),dlg=$('dialog'),msg=$('#msg')

const hosted=document.body?.dataset?.selfHosted==='true'
const teamRef=hosted?new URLSearchParams(location.search).get('team')||'':''
let sharedBoards=[],teamRole='',teamOwner=''
const accountName=decodeURIComponent(document.body?.dataset?.account||'我的账户')
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const I=name=>`<svg aria-hidden="true" viewBox="0 0 24 24">${icons[name]||''}</svg>`
const btn=(action,label,icon,cls='icon',extra='')=>`<button type="button" data-a="${action}" aria-label="${esc(label)}" title="${esc(label)}" class="${cls}" ${extra}>${I(icon)}</button>`
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9)
const iso=d=>[String(d.getFullYear()).padStart(4,'0'),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
function day(offset=0){const d=new Date();d.setDate(d.getDate()+offset);return iso(d)}
const fullDate=d=>d?d.replaceAll('-','/'):''
function dateText(d){
 if(!d)return ''
 // Compare calendar dates, independent of the local hour and daylight-saving changes.
 const days=(Date.parse(d)-Date.parse(day()))/86400000
 if(days<0||days>7)return fullDate(d)
 return ['今天','明天','后天'][days]??days+'天后'
}
// Legacy status 0 is displayed as active without rewriting existing workspaces.
const groupStatus=code=>code===2?2:1
const statuses={1:'进行中',2:'已完成'}
// Archive filing is independent of task completion and the live board's groups.
const groupsKey=()=>scope==='archive'?'archiveGroups':'groups'
const customGroups=()=>data[groupsKey()]||[]
const customGroup=i=>customGroups()[i-3]
function groupName(i,task){
 if(i===0)return '未分组'
 const groups=task&&!task.archived?data.groups:customGroups()
 return statuses[i]??groups?.[i-3]?.name
}
const groupKey=i=>customGroup(i)?.id??i
function groupIds(){
 const defaults=scope==='archive'?[2,0]:[1,2]
 return orderedLanes([...defaults,...customGroups().map((_,index)=>index+3)],scope==='archive'?data.archiveOrder:data.groupOrder,groupKey)
}
const archiveDefault=t=>t.status===2?2:0
function taskGroup(t){
 if(scope==='archive'&&t.archived){
  const index=customGroups().findIndex(g=>g.id===t.archiveGroupId)
  return index<0?archiveDefault(t):index+3
 }
 if(t.status===2||!t.groupId)return groupStatus(t.status)
 const index=(data.groups||[]).findIndex(g=>g.id===t.groupId)
 return index<0?1:index+3
}
const moveGroups=t=>groupIds().filter(i=>scope!=='archive'||i>=3||i===archiveDefault(t))
function editGroup(i){
 const group=customGroup(i)
 modal(group?'重命名分组':'新建分组',
  textField('name',group?.name||'','分组名称','text','aria-label="分组名称" required maxlength="32"'),f=>{
   const name=f.name.trim()
   if(!name)return fail('请输入分组名称')
   if(groupIds().some(n=>n!==i&&normal(groupName(n))===normal(name)))return fail('已有同名分组')
   backup()
   if(group)group.name=name
   else (data[groupsKey()]??=[]).push({id:uid(),name})
   if(scope==='archive'){view=0;filter='all'}
   commit(group?'分组已重命名':'已新建分组',true)
   const lane=$('.lane[data-index="'+(group?i:customGroups().length+2)+'"]')
   if(lane)lane.parentElement.scrollLeft=lane.offsetLeft-$('.lane').offsetLeft
  },group?'保存':'创建')
}
function removeGroup(i){
 const group=customGroup(i)
 if(!group)return
 const archive=scope==='archive'
 const note=archive?'组内任务会保留在归档中，按原状态回到「已完成」或「未分组」。':'组内任务将移回「进行中」，不会删除任务。'
 confirmAction('删除分组','确定删除「'+group.name+'」？'+note,()=>{
  const key=archive?'archiveGroupId':'groupId',order=laneOrderKey(),widths=widthKey()
  for(const t of data.tasks)if(t[key]===group.id)delete t[key]
  if(Array.isArray(data[order]))data[order]=data[order].filter(id=>id!==group.id)
  customGroups().splice(i-3,1)
  if(Array.isArray(data[widths]))data[widths].splice(i,1)
 })
}
const colors=['#b397ff','#7cb5ff','#f1ae7b','#f187af','#69d7ba','#edce69','#a5b4ca']
const projectIcons=['Clapperboard','PanelsTopLeft','Aperture','BriefcaseBusiness']
function sample(){
 const projects=['视频制作','户外广告','视觉设计','日常事务'].map((name,i)=>({name,id:'p'+i,color:colors[i],icon:projectIcons[i]}))
 function task(title,p,s,offset,priority,items=[],count=0,cover='',open=false,star=false){
  return {title,project:'p'+p,status:groupStatus(s),due:offset===null?'':day(offset),priority,id:uid(),cover,open,star,archived:false,notes:'',images:[],subs:items.map((x,i)=>({name:Array.isArray(x)?x[0]:x,done:i<count,due:Array.isArray(x)?day(x[1]):''}))}
 }
 const tasks=[
 task('春季宣传主片',0,0,8,3,['确认分镜脚本','粗剪与配乐','输出主片'],0,'red',false,true),
 task('春季社交短片',0,0,11,2,['确定竖版构图','剪辑与字幕','平台适配','导出交付'],0),
 task('差旅报销',3,0,0,0),
 task('品牌介绍短片',0,0,15,1,['素材整理','ID 视频输出']),
 task('春季创意项目',0,1,5,3,['整理拍摄素材',['开场片段',8],'包装动效调整','输出 Final 版本'],1,'',true,true),
 task('春季户外广告投放',1,1,10,2,['商场入口 LED','广场大屏','机场出发大厅 LED','地铁站灯箱','车站巨型 LED'],2),
 task('人像修图',2,1,-1,3,['初修','精修与交付'],1),
 task('冬季户外广告投放',1,2,-2,0,['商业街灯箱','商场天幕 LED','中心广场','步行街 LED','海滨广场','公园入口','灯箱套装 B','机场航站楼','体育馆 LED','品牌通道','商场外墙','街道路旗'],12,'blue'),
 task('产品视觉精修',2,2,-4,0,['选片','首轮精修','反馈调整','交付'],4),
 task('夏季主视觉',2,2,-6,0,['主视觉提案','排版','输出'],3)
 ]
 return {projects,tasks,auto:false,covers:true}
}
// The workspace owns dashboard records. Task operations always target the active record.
function wrapDashboard(content){
 return {version:2,current:'main',dashboards:[{id:'main',name:'任务总览',content}]}
}
let workspace,current,data,local=true,notice,restore=null
function loadWorkspace(value,id=value.current){
 workspace=value
 current=value.dashboards.find(b=>b.id===id)||value.dashboards[0]
 workspace.current=current.id
 data=current.content
 for(const board of workspace.dashboards)deriveDeadlines(board.content.tasks)
}
const defaultSort='urgent'
let scope='all',view=0,filter='all',sort=defaultSort,compact=false,drawer=false,month=new Date(),drag='',draft,mobileLane=0
month.setDate(1)
function toast(t,undo=false,duration=3800){clearTimeout(notice);msg.innerHTML=esc(t)+(undo?'<button data-a="undo">撤销</button>':'');msg.className='show';notice=setTimeout(()=>msg.className='',duration)}
const get=id=>data.tasks.find(t=>t.id===id)
const proj=id=>data.projects.find(p=>p.id===id)
const completed=t=>t.subs.filter(s=>s.done).length
const soon=(t,fn)=>t.status!==2&&(fn(t.due)||t.subs.some(s=>!s.done&&fn(s.due)))
const deadlineGroups=['大于 7 天','7 天内','3 天内','OVERDUE']
const nextDue=t=>t.status===2?'':t.due
const taskDate=t=>t.due
function laneFor(t){
 if(scope!=='today')return taskGroup(t)
 const d=nextDue(t)
 return !d?-1:d<day()?3:d<=day(3)?2:d<=day(7)?1:0
}
const late=t=>soon(t,d=>d&&d<day())
const scopes={all:['全部任务','LayoutDashboard'],today:['截止日期','CalendarCheck2'],star:['我的收藏','Star'],archive:['已归档','Archive']}
const filters={all:'全部任务',late:'已逾期',next:'7天内截止',empty:'无截止日期'}
const sorts={urgent:'紧急优先',manual:'手动排序',priority:'优先级'}
const active=()=>data.tasks.filter(t=>!t.archived&&!parentOf(t.id))
function inScope(t){
 if(parentOf(t.id))return false
 if(scope==='archive')return t.archived
 return !t.archived&&(scope==='all'||scope==='star'&&t.star||scope==='today'&&nextDue(t)||scope===t.project)
}
function results(){
 deriveDeadlines(data.tasks)
 const f={all:()=>true,late,next:t=>soon(t,d=>d>=day()&&d<=day(7)),empty:t=>!taskDate(t)}
 let arr=data.tasks.filter(t=>inScope(t)&&f[filter](t))
 if(sort==='urgent'){
  const key=t=>(t.status===2?'1':'0')+deadlineKey(t)
  arr.sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0)
 }else if(sort==='priority')arr.sort((a,b)=>b.priority-a.priority)
 return arr
}
const deskPixel=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 18" role="img" aria-label="对着电脑工作的像素小人" shape-rendering="crispEdges">
 <path fill="#705485" d="M3 2h8v1h1v2h1v3h-1v2h-2v1H3v-1H2V9H1V5h1V3h1z"/>
 <path fill="#ad8dca" d="M5 2h5v1H8v1H5zM2 4h2v1H2z"/>
 <path fill="#ffba87" d="M5 5h7v5h-1v1H8v2H5z"/>
 <path fill="#ffdab2" d="M7 5h5v5H7z"/>
 <path fill="#533957" d="M5 4h5v2H8v1H6v3H4V6h1zM11 4h1v2h-1z"/>
 <path fill="#221f36" d="M8 7h1v2H8zM11 7h1v2h-1z"/>
 <path fill="#ff927e" d="M7 9h2v1H7z"/>
 <path fill="#c2f76a" d="M4 1h6v1H4zM3 2h1v2H3zM2 4h1v2H2zM1 6h4v4H1z"/>
 <path fill="#77b14d" d="M1 9h4v1H1zM4 7h1v2H4z"/>
 <path fill="#efffc2" d="M2 6h1v2H2z"/>
 <path fill="#74ae52" d="M3 11h5v1h1v4H1v-3h1v-1h1z"/>
 <path fill="#c2f76a" d="M3 11h3v1h2v2h1v1H5v-2H4v2H2v-3h1z"/>
 <path fill="#ffce99" d="M6 14h3v1H6zM9 13h2v1H9z"/>
 <path fill="#dae5ff" d="M13 9h7v3h-1v3h-1v1H6v-1h5v-2h1v-2h1z"/>
 <path fill="#859bcf" d="M14 10h6v2h-1v3h-7v-2h1v-2h1z"/>
 <path fill="#edffce" d="M15 12h2v1h-2z"/>
 <path fill="#657098" d="M0 16h20v1H0z"/>
</svg>`
function sidebar(){
 const count={today:active().filter(nextDue).length,star:active().filter(t=>t.star).length,archive:data.tasks.filter(t=>t.archived).length}
 const nav=(id,label,icon,n)=>`<button class="nav ${scope===id?'on':''}" data-a="scope:${id}">${icon}<span class="clip">${esc(label)}</span>${n?`<small>${n}</small>`:''}</button>`
 return `<div class="scrim" data-a="panel"></div><aside>
 <div class="brand row">${deskPixel}<span class="grow">TASKMAN</span>${btn('panel','收起侧栏','PanelLeft')}</div>
 <button class="search" data-a="search" aria-keyshortcuts="Control+k Meta+k">${I('Search')}搜索任务</button>
 <div class="navscroll">
 ${teamRef?`<a class="nav sharedNav" href="/">${I('ArrowLeft')}我的工作空间</a>`:`<div class="section row between dashboardLabel"><button data-a="workspace">工作空间 ${I('ChevronRight')}</button>${btn('workspace','管理 Dashboard','Ellipsis')}</div>
 <div class="dashboards">
 ${workspace.dashboards.map(b=>`<div class="dashboardRow" data-sort-kind="boards" data-board="${b.id}">
   <button class="nav ${b===current&&scope==='all'?'on':''}" title="${esc(b.name)}" data-a="${b===current?'scope:all':'switch:'+b.id}">${I('LayoutDashboard')}<span class="clip">${esc(b.name)}</span></button>
   ${btn('boardMenu:'+b.id,b.name+' 的操作','Ellipsis','icon boardMenu')}
 </div>`).join('')}
 <button class="nav addDashboard" data-a="dashboard">${I('Plus')}新建 Dashboard</button></div>`}
 ${hosted?`<section ${sharedBoards.length?'':'hidden'}><div class="section row">与我共享</div><div id="sharedBoards">${sharedNav()}</div></section>`:''}
 <div class="section row dashboardScope"><span class="clip" title="${esc(current.name)}">${esc(current.name)} · 快捷视图</span></div>
 ${quickIds().map(k=>`<div data-sort-kind="quick">${nav(k,scopes[k][0],I(scopes[k][1]),count[k])}</div>`).join('')}
 <div class="projects"><div class="section row between">项目分类${btn('project','新建分类','Plus')}</div>
 ${data.projects.map(p=>`<div class="projectRow" data-sort-kind="projects">
  ${nav(p.id,p.name,`<span class="sq" title="上下拖动排序" style="--t:${p.color}"></span>`,active().filter(t=>t.project===p.id).length)}
  ${btn('project:'+p.id,'编辑分类「'+p.name+'」','Ellipsis','icon editProject')}
 </div>`).join('')}</div></div>
 <button type="button" class="foot row" data-a="account" title="${esc(accountName)}" aria-expanded="false"><span class="avatar" aria-hidden="true">${esc([...accountName][0].toUpperCase())}</span><span class="grow clip"><b class="clip">${esc(accountName)}</b><small>${teamRef?'协作看板':'个人工作区'}</small></span>${I('ChevronUp')}</button></aside>`
}
function status(code,task){
 if(code===0)return `<span class="status muted" title="未分组">${I('Archive')}</span>`
 if(code>=3)return `<span class="status customStatus" title="${esc(groupName(code,task))}">${I('CircleDot')}</span>`
 const i=groupStatus(code)
 return `<span class="status s${i}" title="${statuses[i]}">${i===1?'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.3"/><path d="M12 5.6a6.4 6.4 0 0 1 0 12.8Z" fill="currentColor" stroke="none"/></svg>':I('CircleCheck')}</span>`
}
function dueTone(date,done){
 if(!date||done)return ''
 const today=day()
 if(date<today)return 'overdue'
 if(date===today)return 'dueToday'
 return date<=day(2)?'red':date<=day(5)?'yellow':''
}
function deadline(t){
 const d=taskDate(t)
 return d?`<span class="date row ${dueTone(d,t.status===2)}" title="${fullDate(d)}">Deadline ${dateText(d)}</span>`:''
}
function progress(t){
 let n=t.subs.length,m=completed(t)
 return `<button data-a="expand:${t.id}" aria-expanded="${!!t.open}" class="disclose ${n&&n===m?'all':''}" title="${t.open?'收起':'展开'}子任务">${I(n&&n===m?'CheckCheck':'ListChecks')}${n?m+' / '+n:'子任务'}${I(t.open?'ChevronUp':'ChevronDown')}</button>`
}
function subs(t){
 let n=t.subs.length
 return `<div class="sublist">${n?`<div class="progress"><div style="width:${completed(t)*100/n}%"></div></div>`:''}
 ${t.subs.map(s=>scheduledRow(t,s)).map((s,i)=>`<div class="sub row ${s.done?'done':''}">
 <button role="checkbox" aria-label="${esc(s.name)}" aria-checked="${s.done}" class="box ${s.done?'yes':''}" data-a="check:${t.id}:${i}">${s.done?I('Check'):''}</button>
 <button class="grow subname" data-a="sub:${t.id}:${i}" title="打开子任务详情"><span>${esc(s.name)}</span></button>
 <button aria-label="编辑子任务日期" class="subtime ${dueTone(s.due,s.done||t.status===2)}" data-a="sub:${t.id}:${i}" title="${fullDate(s.due)}">${dateText(s.due)}</button></div>`).join('')}
 <button class="inneradd" data-a="addsub:${t.id}">${I('Plus')}添加子任务</button></div>`
}
function card(t,order){
 return `<article class="card" data-id="${t.id}"${order==null?'':' style="order:'+order+'"'} draggable="true">
 <div class="inside"><div class="row cardHeading"><button class="title grow" data-a="edit:${t.id}">${esc(t.title)}</button>${btn('more:'+t.id,'任务操作','Ellipsis','icon more')}</div>
 <div class="meta row">${deadline(t)}<span class="grow"></span>${progress(t)}</div>
 ${t.open?subs(t):''}</div></article>`
}
function activeCards(group){
 // Two independently flowing columns, with a single urgency order on phones.
 const columns=[[],[]]
 group.forEach((t,i)=>columns[i%2].push(card(t,i)))
 return `<div class="activeCards">${columns.map(cards=>'<div class="activeStack">'+cards.join('')+'</div>').join('')}</div>`
}
const widthKey=()=>scope==='today'?'deadlineWidths':scope==='archive'?'archiveWidths':'workWidths'
// Store stable dashboard group IDs, keeping widths and task membership independent.
function orderedLanes(ids,order,key){
 if(!Array.isArray(order))return ids
 const remaining=new Map(ids.map(i=>[key(i),i]))
 const ordered=[]
 for(const id of order)if(remaining.has(id)){
  ordered.push(remaining.get(id))
  remaining.delete(id)
 }
 return ordered.concat([...remaining.values()])
}
const laneOrderKey=()=>scope==='today'?'deadlineOrder':scope==='archive'?'archiveOrder':'groupOrder'
const laneKey=i=>scope==='today'?i:groupKey(i)
function reorderLane(from,to,restoreFocus=false){
 const order=laneIds()
 if(from===to||from<0||to<0||from>=order.length||to>=order.length)return
 const [id]=order.splice(from,1)
 order.splice(to,0,id)
 backup()
 data[laneOrderKey()]=order.map(laneKey)
 commit('已调整分组顺序',true)
 const lane=$('.lane[data-index="'+id+'"]')
 const board=lane.parentElement
 const left=lane.offsetLeft-board.querySelector('.lane').offsetLeft
 if(innerWidth<=770||left<board.scrollLeft||left+130>board.scrollLeft+board.clientWidth)board.scrollLeft=left
 if(restoreFocus)lane.querySelector('.laneGrip').focus({preventScroll:true})
}
function startLaneDrag(e,handle){
 if(!handle||drag)return
 e.preventDefault()
 closeMenu()
 const lane=handle.closest('.lane'),board=lane.parentElement
 const lanes=[...board.querySelectorAll('.lane')],from=lanes.indexOf(lane)
 let x=e.clientX,to=from,ghost,frame
 handle.blur()
 handle.setPointerCapture(e.pointerId)
 function update(){
  const box=board.getBoundingClientRect()
  const edge=Math.min(60,box.width/6)
  const speed=Math.max(-1,Math.min(1,(x-box.right+edge)/edge))
  const delta=x<box.left+edge?-Math.min(1,(box.left+edge-x)/edge):Math.max(0,speed)
  const before=board.scrollLeft
  if(delta)board.scrollLeft+=Math.round(delta*16)
  const next=lanes.findIndex(l=>x<=l.getBoundingClientRect().right)
  to=next<0?lanes.length-1:next
  lanes.forEach((l,i)=>{
   l.classList.toggle('insertLeft',i===to&&to<from)
   l.classList.toggle('insertRight',i===to&&to>from)
  })
  if(before!==board.scrollLeft)frame=requestAnimationFrame(update)
 }
 function move(ev){
  if(ev.pointerId!==e.pointerId)return
  x=ev.clientX
  if(!ghost){
   if(Math.abs(x-e.clientX)<5)return
   ghost=document.createElement('div')
   ghost.className='laneGhost'
   ghost.textContent=handle.textContent
   ghost.setAttribute('aria-hidden','true')
   document.body.append(ghost)
   board.classList.add('sortingLanes')
   lane.classList.add('laneSource')
  }
  ghost.style.left=Math.max(8,Math.min(innerWidth-ghost.offsetWidth-8,x-ghost.offsetWidth/2))+'px'
  ghost.style.top=Math.max(4,ev.clientY-50)+'px'
  cancelAnimationFrame(frame)
  update()
 }
 function cancel(){finish()}
 function escape(ev){if(ev.key==='Escape')cancel()}
 function finish(ev){
  if(ev&&ev.pointerId!==e.pointerId)return
  handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null
  window.removeEventListener('blur',cancel)
  window.removeEventListener('keydown',escape)
  if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId)
  cancelAnimationFrame(frame)
  ghost?.remove()
  board.classList.remove('sortingLanes')
  lanes.forEach(l=>l.classList.remove('laneSource','insertLeft','insertRight'))
  if(ev?.type==='pointerup'&&ghost&&board.isConnected)reorderLane(from,to)
 }
 handle.onpointermove=move
 handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=finish
 window.addEventListener('keydown',escape)
 window.addEventListener('blur',cancel)
}
function laneIds(){
 if(scope==='today')return orderedLanes(deadlineGroups.map((_,i)=>i),data.deadlineOrder,laneKey)
 const ids=groupIds()
 if(scope==='archive'&&!data.tasks.some(t=>t.archived&&taskGroup(t)===0&&!parentOf(t.id)))return ids.filter(i=>i!==0)
 return ids
}
// Count visible root cards only. Keep existing double-column widths independent.
const wideIndex=tasks=>widthKey()==='workWidths'&&tasks.filter(t=>taskGroup(t)===1).length>4?1:-1
const singleActive=(i,wide)=>widthKey()==='workWidths'&&i===1&&wide!==1
const widthBounds=(i,wide)=>i===wide?[540,2400]:[260,1200]
function clampWidth(n,i,wide){
 const [min,max]=widthBounds(i,wide)
 return Math.min(max,Math.max(min,Math.round(n)))
}
function columnSizes(index,value,wide=wideIndex(results())){
 const saved=data[widthKey()]
 return laneIds().map(i=>{
  const n=i===index?value:singleActive(i,wide)?data.singleActiveWidth:saved?.[i]
  if(Number.isFinite(n))return clampWidth(n,i,wide)+'px'
  // A saved width from the three-group layout describes one column.
  const old=scope!=='today'&&scope!=='archive'&&n===undefined?data.statusWidths?.[i]:null
  const unit=Number.isFinite(old)?clampWidth(old,2)+'px':'var(--default-width)'
  return i===wide?'calc(2 * '+unit+' + var(--lane-gap))':unit
 }).join(' ')
}
function resizeLane(handle,width,persist){
 const lane=handle.parentElement,board=lane.parentElement,index=+lane.dataset.index
 const wide=board.querySelector?(board.querySelector('.activeCards')?1:-1):wideIndex(results())
 board.style.setProperty('--columns',columnSizes(index,width,wide))
 if(persist){
  const key=widthKey()
  const next=width===null?null:clampWidth(width,index,wide)
  if(singleActive(index,wide))data.singleActiveWidth=next
  else{
   if(!Array.isArray(data[key]))data[key]=[]
   data[key][index]=next
  }
  save()
 }
 handle.setAttribute('aria-valuenow',Math.round(lane.getBoundingClientRect().width))
}
// Lists are sorted independently. Quick views belong to the current dashboard.
const quickIds=()=>orderedLanes(Object.keys(scopes).slice(1),data.quickOrder,id=>id)
function reorderSidebar(kind,from,to){
 const items=kind==='boards'?workspace.dashboards:kind==='quick'?quickIds():data.projects
 if(from===to||from<0||to<0||to>=items.length)return
 backup()
 const [item]=items.splice(from,1)
 items.splice(to,0,item)
 if(kind==='quick')data.quickOrder=items
 commit('已调整'+({boards:'看板',quick:'快捷视图',projects:'分类'})[kind]+'顺序',true)
}
const sidebarRows=kind=>$$('[data-sort-kind="'+kind+'"]')
app.addEventListener('keydown',e=>{
 const button=e.target.closest('[data-sort-kind] > .nav')
 if(!button||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return
 e.preventDefault()
 const row=button.parentElement,kind=row.dataset.sortKind
 const from=sidebarRows(kind).indexOf(row),to=from+(e.key==='ArrowUp'?-1:1)
 reorderSidebar(kind,from,to)
 sidebarRows(kind)[to]?.querySelector('.nav').focus()
})
app.addEventListener('pointerdown',e=>{
 const button=e.target.closest('[data-sort-kind] > .nav')
 if(!button||e.button!==0||!e.isPrimary||drag)return
 if(e.pointerType==='touch'&&!e.target.closest('.sq,svg'))return
 const row=button.parentElement,kind=row.dataset.sortKind,rows=sidebarRows(kind),nav=button.closest('.navscroll')
 if(rows.length<2)return
 const from=rows.indexOf(row)
 let y=e.clientY,to=from,frame,ghost
 button.setPointerCapture(e.pointerId)
 function update(){
  const box=nav.getBoundingClientRect()
  const speed=y<box.top+24?-6:y>box.bottom-24?6:0
  const old=nav.scrollTop
  nav.scrollTop+=speed
  const next=rows.findIndex(r=>y<r.getBoundingClientRect().bottom)
  rows[to].classList.remove('sortBefore','sortAfter')
  to=next<0?rows.length-1:next
  if(to!==from)rows[to].classList.add(to<from?'sortBefore':'sortAfter')
  if(old!==nav.scrollTop)frame=requestAnimationFrame(update)
 }
 button.onpointermove=ev=>{
  if(ev.pointerId!==e.pointerId)return
  y=ev.clientY
  if(!ghost){
   if(Math.abs(y-e.clientY)<5)return
   ghost=document.createElement('div')
   ghost.className='laneGhost'
   ghost.textContent=button.querySelector('.clip').textContent
   document.body.append(ghost)
   nav.classList.add('sortingSidebar')
   row.classList.add('dragging')
  }
  ghost.style.left=Math.min(innerWidth-ghost.offsetWidth-6,ev.clientX+14)+'px'
  ghost.style.top=y-20+'px'
  cancelAnimationFrame(frame)
  update()
 }
 function cancel(){finish()}
 function escape(ev){if(ev.key==='Escape')cancel()}
 function finish(ev){
  if(ev&&ev.pointerId!==e.pointerId)return
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=button.onpointermove=null
  window.removeEventListener('blur',cancel)
  window.removeEventListener('keydown',escape)
  if(button.hasPointerCapture(e.pointerId))button.releasePointerCapture(e.pointerId)
  if(!ghost)return
  cancelAnimationFrame(frame)
  ghost.remove()
  row.classList.remove('dragging')
  nav.classList.remove('sortingSidebar')
  rows[to].classList.remove('sortBefore','sortAfter')
  if(ev?.type==='pointerup'&&row.isConnected){
   button.onclick=click=>click.stopPropagation()
   setTimeout(()=>button.onclick=null,0)
   if(ev.clientX<=nav.getBoundingClientRect().right+20)reorderSidebar(kind,from,to)
  }
 }
 button.onpointerup=button.onpointercancel=button.onlostpointercapture=finish
 window.addEventListener('blur',cancel)
 window.addEventListener('keydown',escape)
})
app.addEventListener('pointerdown',e=>{
 const h=e.target.closest('.resizeLane')
 if(e.button!==0||!e.isPrimary)return
 if(!h)return startLaneDrag(e,e.target.closest('.laneGrip'))
 e.preventDefault()
 const lane=h.parentElement,start=lane.getBoundingClientRect().width
 h.setPointerCapture(e.pointerId)
 h.classList.add('resizing')
 let moved=false
 h.onpointermove=ev=>{
  if(ev.pointerId!==e.pointerId)return
  if(Math.abs(ev.clientX-e.clientX)>2)moved=true
  if(moved)resizeLane(h,start+ev.clientX-e.clientX,false)
 }
 h.onpointerup=h.onpointercancel=h.onlostpointercapture=ev=>{
  if(ev.pointerId!==e.pointerId)return
  h.onpointermove=h.onpointerup=h.onpointercancel=h.onlostpointercapture=null
  h.classList.remove('resizing')
  if(!moved)return
  if(ev.type==='pointerup')resizeLane(h,start+ev.clientX-e.clientX,true)
  else lane.parentElement.style.setProperty('--columns',columnSizes())
 }
})
app.addEventListener('dblclick',e=>{
 const h=e.target.closest('.resizeLane')
 if(h)resizeLane(h,null,true)
})
app.addEventListener('keydown',e=>{
 if(e.target.matches('.laneGrip')&&['ArrowLeft','ArrowRight'].includes(e.key)){
  e.preventDefault()
  const from=laneIds().indexOf(+e.target.closest('.lane').dataset.index)
  return reorderLane(from,from+(e.key==='ArrowLeft'?-1:1),true)
 }
 const h=e.target.closest('.resizeLane')
 if(!h||!['ArrowLeft','ArrowRight','Enter'].includes(e.key))return
 e.preventDefault()
 resizeLane(h,e.key==='Enter'?null:h.parentElement.getBoundingClientRect().width+(e.key==='ArrowLeft'?-12:12),true)
})
app.addEventListener('focusin',e=>{
 if(e.target.matches('.resizeLane'))e.target.setAttribute('aria-valuenow',e.target.parentElement.offsetWidth)
})
function board(tasks){
 const byDate=scope==='today',wide=wideIndex(tasks)
 return `<div style="--columns:${columnSizes(undefined,undefined,wide)}" class="board${byDate?' deadlineBoard':scope==='archive'?' archiveBoard':''}">${laneIds().map(i=>{
  const s=byDate?deadlineGroups[i]:groupName(i)
  const [min,max]=widthBounds(i,wide)
  const group=tasks.filter(t=>laneFor(t)===i)
  const expandable=group.filter(t=>t.subs.length||t.open)
  const collapse=expandable.length>0&&expandable.every(t=>t.open)
  const toggle=btn((collapse?'shutLane:':'openLane:')+i,(collapse?'收起':'展开')+'「'+s+'」全部子任务',collapse?'ChevronsDownUp':'ChevronsUpDown','icon laneToggle',expandable.length?'':'disabled')
  const manage=!byDate&&(i>=3||i===2&&scope!=='archive')
  const count=manage?`<button type="button" class="badge laneMenu" data-a="lane:${i}" aria-label="${esc(s)}，${group.length} 个任务，分组操作" title="分组操作">${group.length}${I('ChevronDown')}</button>`:`<span class="badge">${group.length}</span>`
  const add=byDate?'new:1:'+day([8,7,3,-1][i]):'new:'+i
  const icon=byDate?`<span class="status ${['muted','amber','red','red'][i]}">${I(i===3?'AlertCircle':'CalendarDays')}</span>`:status(i)
  return `<section class="lane" data-index="${i}"><div class="resizeLane" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="${min}" aria-valuemax="${max}" aria-label="调整${esc(s)}列宽" title="拖动调整列宽，双击恢复默认"></div><div class="laneHead row">${icon}<b class="clip laneGrip" tabindex="0" aria-label="${esc(s)}，拖动或按左右方向键调整分组顺序" title="${esc(s)} · 拖动调整分组顺序">${esc(s)}</b>${count}<span class="grow"></span>${toggle}${scope==='archive'?'':btn(add,'添加'+s+'任务','Plus')}</div>
  ${i===wide?activeCards(group):group.map(t=>card(t)).join('')}${scope==='archive'?'':`<button class="outeradd" data-a="${add}">${I('Plus')}添加任务</button>`}</section>`
 }).join('')}${byDate?'':`<button type="button" class="addGroup" data-a="newGroup">${I('Plus')}新建分组</button>`}</div>`
}
function list(tasks){
 return tasks.map(t=>`<div class="listrow row" data-a="edit:${t.id}">${status(taskGroup(t),t)}<button class="title grow" data-a="edit:${t.id}">${esc(t.title)}</button>${deadline(t)}${progress(t)}${btn('more:'+t.id,'任务操作','Ellipsis')}</div>${t.open?`<div class="listbody">${subs(t)}</div>`:''}`).join('')
}
function calendar(tasks){
 let start=new Date(month);start.setDate(1-(month.getDay()+6)%7)
 let events=[]
 for(const t of tasks){
  if(t.due)events.push({t,d:t.due,title:t.title,done:t.status===2})
  t.subs.forEach((s,i)=>{if(s.due&&(scope!=='today'||!s.done))events.push({t,d:s.due,title:'↳ '+scheduledRow(t,s).name,done:s.done,i})})
 }
 let html=`<div class="month row"><b class="grow">${month.getFullYear()} 年 ${month.getMonth()+1} 月</b>${btn('month:-1','上个月','ChevronLeft')}<button class="action" data-a="month:0">今天</button>${btn('month:1','下个月','ChevronRight')}</div><div class="cal">`+Array.from('一二三四五六日',d=>'<div class="weekday"><span>周</span>'+d+'</div>').join('')
 for(let i=0;i<42;i++){
  let d=iso(start)
  html+=`<div class="day ${start.getMonth()===month.getMonth()?'':'outside'}"><div class="row between"><span class="${d===day()?'today':''}">${start.getDate()}</span>${scope==='archive'?'':btn('new:1:'+d,'添加任务','Plus')}</div>`+events.filter(e=>e.d===d).map(({t,title,done,i})=>`<button class="calitem clip ${done?'done':''}" data-a="${i==null?'edit:'+t.id:'sub:'+t.id+':'+i}" title="${esc(title)}" style="--t:${proj(t.project).color}">${esc(title)}</button>`).join('')+'</div>'
  start.setDate(start.getDate()+1)
 }
 return html+'</div>'
}
let renderedDay
function refreshDay(){
 if(workspace&&renderedDay!==day()&&!document.hidden&&!drag&&!dlg.open&&!$('.entry'))render()
}
setInterval(refreshDay,30000)
document.addEventListener('visibilitychange',refreshDay)
function render(){
 clearPeerHighlight()
 renderedDay=day()
 const oldBoard=$('.board')
 const boardLeft=oldBoard?.scrollLeft||0
 if(oldBoard && oldBoard.classList.contains('deadlineBoard')===(scope==='today') && oldBoard.classList.contains('archiveBoard')===(scope==='archive') && innerWidth<=770){
  const lanes=oldBoard.querySelectorAll('.lane')
  const step=lanes.length>1?lanes[1].offsetLeft-lanes[0].offsetLeft:0
  mobileLane=step?Math.round(oldBoard.scrollLeft/step):0
 }
 let y=$('.navscroll')?.scrollTop||0
 let tasks=results(),all=tasks.some(t=>t.open)
 app.className=(compact?'noside ':'')+(drawer?'drawer':'')
 const title=scope==='all'?current.name:scopes[scope]?.[0]||proj(scope).name
 document.title=title+' · Q Workspace'
 app.innerHTML=sidebar()+`<main>
 <div class="heading row">${btn('panel','展开侧栏','PanelLeft','icon '+(compact?'':'mobile'))}
 <div class="dashboardTitle"><button data-a="workspace" class="crumb" aria-label="切换 Dashboard">工作空间 ${I('ChevronRight')}${scope==='all'?'':`<span class="clip">${esc(current.name)}</span>${I('ChevronRight')}`}</button>
 <h1 class="clip" title="${esc(title)}">${esc(title)}</h1></div>${proj(scope)?btn('project:'+scope,'修改分类','Pencil'):''}
 <span class="grow"></span><span class="row saved" role="status">${syncLabel()}</span>
 ${teamRef?(teamRole==='manager'?'<button class="soft" data-a="members">'+I('Users')+'成员权限</button>':'<span class="memberBadge row">'+I(teamRole==='viewer'?'Eye':'Pencil')+roles[teamRole]+'</span>'):`<button class="soft shareButton" data-a="share:${current.id}" title="分享看板" aria-label="分享看板">${I('Share')}<span>分享</span></button>`}
 ${scope==='archive'?'':`<button class="primary" data-a="parseDoc">${I('FileText')}解析文档</button>`}</div>
 ${workspace.dashboards.length===1&&!data.tasks.length&&scope==='all'?`<div class="startCloud row">
 <span class="grow">从原看板迁移？在原页面的「设置」导出备份，再导入这里。</span>
 <button data-a="import">${I('Upload')}导入备份</button><button data-a="example">查看示例</button></div>`:''}
 <div class="tabs row">${['看板','列表','日历'].map((v,i)=>`<button class="tab ${view===i?'active':''}" data-a="view:${i}">${I(['Columns3','List','CalendarDays'][i])}${v}</button>`).join('')}
 <div class="tools row"><button data-a="filter" class="action ${filter==='all'?'':'activeFilter'}" aria-label="筛选">${I('ListFilter')}<span>${filter==='all'?'筛选':filters[filter]}</span></button>
 ${view!==2?`<button class="action ${sort===defaultSort?'':'activeFilter'}" aria-label="排序" title="${sort==='urgent'?'按最早的未完成截止时间排序，无日期的任务排在最后':sorts[sort]}" data-a="sort">${I('ArrowUpDown')}<span>${sorts[sort]}</span></button>` : ''}
 <button class="action" type="button" data-a="settings" aria-label="设置" title="设置">${I('Settings')}<span>设置</span></button>
 <tm-theme></tm-theme>
 ${view===1?`<span class="vline"></span>${btn('expandAll',all?'收起全部子任务':'展开全部子任务',all?'ChevronsDownUp':'ChevronsUpDown')}`:''}</div></div>
 ${filter!=='all'?`<div class="row" style="margin-top:12px"><button data-a="setfilter:all" class="action activeFilter">${filters[filter]} ${I('X')}</button></div>`:''}
 ${view===2?calendar(tasks):tasks.length||(!view&&filter==='all'&&(scope==='all'||scope==='today'||scope==='archive'||proj(scope)))?view===0?board(tasks):list(tasks):`<div class="empty">这里暂时没有任务<br><button class="action" data-a="scope:all">返回当前 Dashboard</button></div>`}</main>`
 if(teamRef){
  sharedControls()
  $('.crumb').textContent='与我共享 · '+teamOwner
  $('.crumb').title='返回我的工作空间'
 }
 if(innerWidth>770&&boardLeft&&$('.board')&&oldBoard.className===$('.board').className)$('.board').scrollLeft=boardLeft
 if($('.board') && innerWidth<=770){
  const lanes=$$('.lane')
  if(!lanes[mobileLane])mobileLane=0
  if(!lanes[mobileLane].querySelector('.card')&&tasks.length)mobileLane=Math.max(0,lanes.findIndex(l=>+l.dataset.index===laneFor(tasks[0])))
  $('.board').scrollLeft=lanes[mobileLane].offsetLeft-lanes[0].offsetLeft
 }
 $('.navscroll').scrollTop=y
}


function closeMenu(){
 if(pop.querySelector?.('.accountExit'))$('.foot')?.setAttribute('aria-expanded','false')
 pop.innerHTML=''
}
function editAccount(focus){
 if(writing||pending!==null)return toast('请先等看板同步完成，再修改账号。')
 const fields=`
  ${field('用户名',textField('username',accountName,'','text','autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required'))}
  <p class="accountHint">可使用英文字母、数字、下划线和短横线，最多 32 位。</p>
  ${field('当前密码',textField('currentPassword','','请输入当前密码','password','autocomplete="current-password" required'))}
  ${field('新密码',textField('newPassword','','只改用户名时留空','password','autocomplete="new-password"'))}
  ${field('确认新密码',textField('confirmPassword','','再次输入新密码','password','autocomplete="new-password"'))}
  <p class="accountNotice">新密码至少 12 位。保存后，所有设备都需要重新登录，ChatGPT 也需要重新连接 TASKMAN。看板和分享链接会保留。</p>`
 modal('用户名和密码',fields,async values=>{
  if(busy)return
  if(writing||pending!==null)return fail('请等待看板同步完成。')
  if(!/^[a-zA-Z0-9_-]{1,32}$/.test(values.username))return fail('请检查用户名格式。')
  if(values.newPassword!==values.confirmPassword)return fail('两次输入的新密码不一致。')
  if(values.newPassword&&[...values.newPassword].length<12)return fail('新密码至少需要 12 位。')
  if(!values.newPassword&&values.username===accountName)return fail('请输入新的用户名或密码。')
  busy=true
  $('#error').textContent=''
  form.querySelectorAll('button,input').forEach(el=>el.disabled=true)
  submit.textContent='正在保存…'
  try{
   const response=await fetch('/api/account',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({account:accountName,username:values.username,currentPassword:values.currentPassword,newPassword:values.newPassword}),
    signal:AbortSignal.timeout(20000)})
   if(response.status===204){form.reset();location.replace('/login?updated=1');return}
   const errors={400:'请检查用户名和新密码，不能使用原密码。',401:'登录已失效，请重新登录。',403:'当前密码验证失败，请重试。',409:'该用户名已被使用，请换一个。',429:'尝试次数过多，请稍后重试。'}
   fail(errors[response.status]||'账号更新未完成，请稍后重试。')
  }catch{fail('未收到服务器确认，请在新标签页核对登录状态。')}
  finally{
   form.elements.currentPassword.value=''
   form.querySelectorAll('button,input').forEach(el=>el.disabled=false)
   submit.textContent='保存并重新登录'
   busy=false
  }
 },'保存并重新登录')
 let busy=false
 const form=dlg.querySelector('form'),submit=form.querySelector('.primary')
 form.method='post'
 form.className='accountForm'
 $('#error').setAttribute('role','alert')
 const preventDismiss=e=>{if(busy)e.preventDefault()}
 dlg.addEventListener('cancel',preventDismiss)
 dlg.addEventListener('close',()=>{
  dlg.removeEventListener('cancel',preventDismiss)
  form.reset()
  form.remove()
 },{once:true})
 if(manualDialogFocus())return
 form.elements[focus].focus()
 form.elements[focus].select()
}
function accountMenu(el){
 const r=el.getBoundingClientRect()
 const settings=document.body?.dataset?.selfHosted==='true'?`
  <button type="button" data-a="editAccount:username">${I('CircleUserRound')}修改用户名</button>
  <button type="button" data-a="editAccount:newPassword">${I('LockKeyhole')}修改密码</button><hr>`:''
 pop.innerHTML=`<div class="menu">${settings}<a class="accountExit row" href="/signout-with-chatgpt?return_to=%2F" target="_top">${I('LogOut')}登出</a></div>`
 const link=pop.querySelector('a')
 Object.assign(link.parentElement.style,{left:r.left+'px',bottom:Math.max(6,innerHeight-r.top+4)+'px',width:r.width+'px'})
 el.setAttribute('aria-expanded','true')
 link.onclick=e=>{
  e.stopPropagation()
  if(writing||pending!==null){
   e.preventDefault()
   closeMenu()
   toast('还有修改未保存到云端，请同步完成后再登出。')
  }
 }
 pop.querySelector('button,a').focus({preventScroll:true})
}
function menu(el,items){
 closeMenu()
 const r=el.getBoundingClientRect()
 pop.innerHTML=`<div class="menu">${items.map(row=>{
  if(!row)return '<hr>'
  const [a,title,ic,yes]=row
  if(!a)return `<div class="label">${esc(title)}</div>`
  return `<button class="${yes?'chosen':''}" data-a="${a}">${typeof ic==='number'?status(ic):ic?I(ic):''}${esc(title)}${yes?'<span class="grow"></span>'+I('Check'):''}</button>`
 }).join('')}</div>`
 let m=$('.menu')
 m.style.left=Math.max(6,Math.min(innerWidth-m.offsetWidth-7,r.right-m.offsetWidth))+'px'
 m.style.top=Math.max(6,r.bottom+5+m.offsetHeight<innerHeight?r.bottom+5:r.top-m.offsetHeight-4)+'px'
}
const options=(items,selected)=>items.map(([k,v])=>`<option value="${k}" ${k==selected?'selected':''}>${esc(v)}</option>`).join('')
const field=(label,content)=>`<label class="grow">${label}${content}</label>`
const textField=(name,val,placeholder='',type='text',req='')=>`<input type="${type}" class="field" name="${name}" value="${esc(val)}" placeholder="${placeholder}" ${req}>`
// Avoid opening the soft keyboard on phones, including landscape orientation.
const manualDialogFocus=()=>window.innerWidth<=770||
 (window.navigator?.maxTouchPoints>0&&window.matchMedia?.('(pointer: coarse)').matches)
function modal(title,html,submit,saveTitle='保存',left='',tools='',panel=dlg){
 clearPeerHighlight()
 closeMenu()
 panel.setAttribute('aria-label',title)
 const manual=manualDialogFocus()
 panel.innerHTML=`<form><header class="row between"${manual?' tabindex="-1" autofocus':''}>${tools||'<h2>'+esc(title)+'</h2>'}${btn('close','关闭','X')}</header>${html}<div id="${panel===dlg?'error':'nestedError'}" class="red"></div>
 ${submit?`<footer>${left}<div class="grow"></div><button type="button" class="soft" data-a="close">取消</button><button class="primary">${saveTitle}</button></footer>`:''}</form>`
 panel.querySelector('form').onsubmit=e=>{e.preventDefault();if(submit)submit(Object.fromEntries(new FormData(e.target)))}
 if(!panel.open)panel.showModal()
 panel.scrollTop=0
 if(manual)panel.querySelector('header')?.focus({preventScroll:true})
 else panel.querySelector('input:not([type=hidden])')?.focus()
}
function fail(t){if(!dlg.open){toast(t);return}$('#error').textContent=t;$('#error').scrollIntoView({block:'nearest'})}
function commit(tip,undo=false,duration){
 if(dlg.open)dlg.close()
 closeMenu();deriveDeadlines(data.tasks);save();render()
 if(tip&&local)toast(tip,undo,duration)
}
function backup(){msg.className='';restore=JSON.stringify(workspace)}
// Older records only stored the effective category. Preserve distinct choices.
function followsProject(task,parent){
 return !task.manualProject && task.project===parent.project
}
function inheritProject(record,previous){
 if(!previous||previous.project===record.project)return
 const byId=new Map(data.tasks.map(t=>[t.id,t]))
 const pending=[record],seen=new Set([record.id])
 while(pending.length){
  const parent=pending.pop()
  for(const row of parent.subs){
   const child=byId.get(row.taskId)
   if(!child||seen.has(child.id))continue
   seen.add(child.id)
   if(!followsProject(child,previous)){
    child.manualProject=true
    continue
   }
   child.project=record.project
   pending.push(child)
  }
 }
}
function taskTools(task,owner){
 const project=owner&&followsProject(task,owner)?'':task.project
 const inherit=owner?`<option value="" ${project?'':'selected'}>跟随母任务 · ${esc(proj(owner.project).name)}</option>`:''
 const items=data.projects.map(p=>`<option value="${esc(p.id)}" style="--t:${p.color}" ${p.id===project?'selected':''}>${esc(p.name)}</option>`).join('')
 return `<div class="categoryBadge">
  <span class="tag" aria-hidden="true"></span>
  <select name="project" aria-label="项目分类">${inherit}${items}</select>
 </div><button type="button" class="icon favorite">${I('Star')}</button>`
}
// The calendar date stays a local YYYY-MM-DD. A blank clock is different from midnight.
function dateButton(due,sub=false,locked=false){
 const pending=sub&&!due
 const value=fullDate(due)||(pending?'Pending':locked?'暂无截止日期':'选择日期')
 const label=locked?'自动截止日期':sub?'子任务截止日期':'截止日期'
 const attrs=locked?'disabled title="由未完成子任务自动确定"':'aria-haspopup="dialog" data-a="pickDate" title="'+label+'"'
 return `<button type="button" class="field dateButton${locked?' derived':''}${due?'':' noDate'}" ${attrs} aria-label="${label} ${esc(value)}"><span>${esc(value)}</span>${pending?'':I(locked?'LockKeyhole':'Calendar')}</button>`
}
function draftDeadline(){
 const locked=deadlineLocked(draft)
 return dateButton(draft.due,false,locked)+(locked?'<small>跟随最早到期的未完成子任务</small>':'')
}
function refreshDraftDeadline(){
 deriveDeadline(draft,new Map(data.tasks.map(t=>[t.id,t])),true)
 $('.taskProperties label').innerHTML='截止日期'+draftDeadline()
}
function pickDate(anchor){
 const line=anchor.closest('#lines .sub')
 const target=line?draft.subs[$$('#lines .sub').indexOf(line)]:draft
 if(!target||anchor.disabled||deadlineLocked(target)||deadlineLocked(get(target.taskId)))return
 let date=target.due||''
 const today=day(),cursor=new Date((date||today).slice(0,7)+'-01T12:00:00')
 const box=document.createElement('dialog')
 box.className='datePicker'
 box.setAttribute('aria-label','设置截止日期和时间')
 const pad=n=>String(n).padStart(2,'0')
 const clockSelect=(name,count)=>`<span class="clockChoice"><select aria-label="${name}"><option value="">${name==='小时'?'时':'分'}</option>${Array.from({length:count},(_,n)=>'<option>'+pad(n)+'</option>').join('')}</select>${I('ChevronDown')}</span>`
 box.innerHTML=`<div class="row monthHead"><strong class="grow" aria-live="polite"></strong>
 <button type="button" class="icon" aria-label="上个月" data-step="-1">${I('ChevronLeft')}</button>
 <button type="button" class="icon" aria-label="下个月" data-step="1">${I('ChevronRight')}</button></div>
 <div class="days"></div>
 <div class="clockRow row">${I('Clock')}<span class="grow">截止时间</span>
 ${clockSelect('小时',24)}<b>:</b>${clockSelect('分钟',60)}
 <button type="button" class="icon" aria-label="清除时间" title="清除时间" data-clear-time>${I('X')}</button></div>
 <div class="dateActions row"><button type="button" data-clear>清除</button><button type="button" data-today>今天</button>
 <span class="grow"></span><button type="button" data-cancel>取消</button><button type="button" class="primary" data-apply>确定</button></div>`
 const [hour,minute]=box.querySelectorAll('select')
 const grid=box.querySelector('.days'),reset=box.querySelector('[data-clear-time]')
 function setTime(value){
  const [h,m]=value.split(':')
  hour.value=h||''
  minute.value=m||''
  reset.disabled=!value
 }
 setTime(date&&clockPattern.test(target.dueTime)?target.dueTime:'')
 function draw(){
  const year=cursor.getFullYear(),month=cursor.getMonth()
  box.querySelector('strong').textContent=year+'年'+(month+1)+'月'
  box.querySelector('[data-step="-1"]').disabled=year===1&&month===0
  box.querySelector('[data-step="1"]').disabled=year===9999&&month===11
  const start=(cursor.getDay()+6)%7
  let html=[...'一二三四五六日'].map(d=>'<span>'+d+'</span>').join('')
  for(let i=0;i<42;i++){
   const d=new Date(cursor)
   d.setDate(1+i-start)
   const key=iso(d)
   html+=`<button type="button" data-day="${key}" aria-label="${fullDate(key)}" aria-pressed="${key===date}" class="${d.getMonth()===month?'':'other'}" ${key===today?'aria-current="date"':''} ${(d.getFullYear()<1||d.getFullYear()>9999)?'disabled':''}>${d.getDate()}</button>`
  }
  grid.innerHTML=html
  const active=grid.querySelector('[aria-pressed=true]')||grid.querySelector('[aria-current=date]')||grid.querySelector('button:not(.other)')
  for(const b of grid.querySelectorAll('button'))b.tabIndex=b===active?0:-1
 }
 grid.onkeydown=e=>{
  const offset={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key]
  if(!offset||!e.target.dataset.day)return
  e.preventDefault()
  const next=new Date(e.target.dataset.day+'T12:00:00')
  next.setDate(next.getDate()+offset)
  if(next.getFullYear()<1||next.getFullYear()>9999)return
  cursor.setTime(next.getTime())
  cursor.setDate(1)
  draw()
  grid.querySelector('[tabindex="0"]').tabIndex=-1
  const b=grid.querySelector('[data-day="'+iso(next)+'"]')
  b.tabIndex=0
  b.focus()
 }
 function choose(key){
  date=key
  cursor.setTime(new Date(key.slice(0,7)+'-01T12:00:00').getTime())
  draw()
 }
 function finish(apply){
  if(apply){
   target.due=date
   target.dueTime=date&&hour.value?hour.value+':'+minute.value:''
   anchor.outerHTML=dateButton(date,!!line)
   if(line)refreshDraftDeadline()
  }
  box.close()
  box.remove()
  if(!apply)anchor.focus({preventScroll:true})
  else (line||dlg.querySelector('.taskProperties')).querySelector('.dateButton').focus({preventScroll:true})
 }
 box.oncancel=e=>{e.preventDefault();finish(false)}
 box.onchange=e=>{
  if(!e.target.value)return setTime('')
  if(!date)choose(today)
  setTime((hour.value||'00')+':'+(minute.value||'00'))
 }
 box.onclick=e=>{
  e.stopPropagation()
  const b=e.target.closest('button')
  if(!b){
   const r=box.getBoundingClientRect()
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(false)
   return
  }
  if(b.hasAttribute('data-cancel'))return finish(false)
  if(b.hasAttribute('data-apply'))return finish(true)
  if(b.hasAttribute('data-clear')){date='';return finish(true)}
  if(b.hasAttribute('data-clear-time'))return setTime('')
  if(b.hasAttribute('data-today'))return choose(today)
  if(b.dataset.step){cursor.setMonth(cursor.getMonth()+Number(b.dataset.step));draw()}
  if(b.dataset.day){choose(b.dataset.day);grid.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
 }
 draw()
 document.body.append(box)
 box.showModal()
 const r=anchor.getBoundingClientRect(),h=box.offsetHeight
 if(innerWidth>600&&innerHeight>h+20){
  const top=r.bottom+6+h<innerHeight-8?r.bottom+6:r.top>h+14?r.top-h-6:(innerHeight-h)/2
  Object.assign(box.style,{margin:'0',top:top+'px',left:Math.max(8,Math.min(r.left,innerWidth-box.offsetWidth-8))+'px'})
 }
 grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true})
}

// Each pair lives once on the dashboard. Neither end owns the other task.
function peerIds(id){
 return (data.peerLinks||[]).filter(pair=>pair.includes(id)).map(([a,b])=>a===id?b:a)
}
// Hover is local to the visible board and never changes the saved task state.
let litCards=[]
let peerLayer,peerObserver
function drawPeerLines(source){
 const board=source.closest('.board')
 const targets=litCards.filter(c=>c!==source)
 if(!targets.length)return
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('class','peerLines')
 svg.setAttribute('aria-hidden','true')
 const lines=targets.map(()=>svg.appendChild(document.createElementNS(svg.namespaceURI,'path')))
 board.append(svg)
 peerLayer=svg
 function layout(){
  const origin=svg.getBoundingClientRect()
  const boxes=[...board.querySelectorAll('.card')].map(c=>c.getBoundingClientRect())
  const a=source.getBoundingClientRect()
  targets.forEach((target,i)=>{
   const b=target.getBoundingClientRect()
   const side=b.left>a.left?1:-1
   const same=Math.abs(a.left-b.left)<2
   const dir=same?(a.right-origin.left+10<board.scrollWidth?1:-1):side
   const x=(dir>0?a.right:a.left)-origin.left
   const u=((same?dir:-dir)>0?b.right:b.left)-origin.left
   const y=a.top-origin.top+a.height/2
   const v=b.top-origin.top+b.height/2
   const gap=Math.abs(u-x)
   let d='M'+x+' '+y
   if(same){
    // A cubic with equal lateral controls bows out by 3/4 of their offset.
    const space=dir>0?board.scrollWidth-x:x
    const clearance=boxes.reduce((limit,r)=>{
     const distance=dir>0?r.left-a.right:a.left-r.right
     return distance>0?Math.min(limit,distance):limit
    },space)
    const bow=dir*Math.max(0,Math.min(22,clearance-3,Math.abs(v-y)*.15))*4/3
    d+=` C${x+bow} ${y} ${u+bow} ${v} ${u} ${v}`
   }else if(boxes.some(r=>r.left>=Math.min(a.right,b.right)&&r.right<=Math.max(a.left,b.left))){
    const top=Math.min(...boxes.map(r=>r.top))-origin.top-7
    const dx=dir*9
    d+=` C${x+dx} ${y} ${x+dx} ${top} ${x+dx*2} ${top} H${u-dx*2} C${u-dx} ${top} ${u-dx} ${v} ${u} ${v}`
   }else{
    const dx=dir*gap*.6
    const arc=Math.max(0,Math.min(5,gap*.23)-Math.abs(y-v)/4)
    d+=` C${x+dx} ${y-arc} ${u-dx} ${v-arc} ${u} ${v}`
   }
   lines[i].setAttribute('d',d)
  })
 }
 layout()
 if(window.ResizeObserver){
  peerObserver=new ResizeObserver(layout)
  for(const el of [board,...board.querySelectorAll('.card,.lane')])peerObserver.observe(el)
 }
}
function clearPeerHighlight(){
 peerObserver?.disconnect()
 peerLayer?.remove()
 peerObserver=peerLayer=null
 for(const card of litCards)card.classList.remove('peerLit')
 litCards=[]
}
app.addEventListener('pointerover',e=>{
 if(e.pointerType==='touch'||drag||dlg.open)return
 const card=e.target.closest('.card')
 if(!card||card.contains(e.relatedTarget))return
 clearPeerHighlight()
 const peers=new Set(peerIds(card.dataset.id))
 if(!peers.size)return
 litCards=[...card.closest('.board').querySelectorAll('.card')].filter(c=>c===card||peers.has(c.dataset.id))
 for(const c of litCards)c.classList.add('peerLit')
 drawPeerLines(card)
})
app.addEventListener('pointerout',e=>{
 const card=e.target.closest('.card')
 if(card&&!card.contains(e.relatedTarget))clearPeerHighlight()
})
app.addEventListener('pointercancel',clearPeerHighlight)
window.addEventListener('blur',clearPeerHighlight)
function checklistTask(owner,row){
 const item=scheduledRow(owner,row)
 return {id:uid(),title:item.name,project:owner.project,status:row.done?2:1,priority:0,
  due:row.due||'',dueTime:item.dueTime||'',cover:'',open:false,star:false,archived:false,notes:'',images:[],subs:[]}
}
function peerChoices(task,owner,source,pending){
 const byId=new Map(data.tasks.map(t=>[t.id,t]))
 const children=new Set(data.tasks.flatMap(t=>t.subs.map(row=>row.taskId)))
 let level=data.tasks.filter(t=>!t.archived&&!children.has(t.id)).map(task=>({task}))
 // Include plain checklist items, but only create their detail records on Save.
 for(let p=owner;p;){
  p=parentOf(p.id)
  const next=[]
  for(const {task:parent} of level)for(const row of parent.subs){
   if(row===source||(!row.taskId&&p))continue
   if(!row.taskId&&!pending.has(row))pending.set(row,checklistTask(parent,row))
   const child=row.taskId?byId.get(row.taskId):pending.get(row)
   if(child&&!child.archived)next.push({task:child,parent,row})
  }
  level=next
 }
 return level.filter(entry=>entry.task.id!==task.id&&!task.subs.some(s=>s.taskId===entry.task.id))
}
function peerSection(){
 return `<section class="peers" aria-label="关联任务">
 <button type="button" class="peerToggle row" data-a="peerToggle" aria-expanded="false" aria-controls="peerSearch">
 ${I('Link2')}<b class="grow">关联任务</b>${I('Plus')}</button>
 <div id="peerRows"></div><div id="peerSearch" hidden></div></section>`
}
function initPeers(form,a,owner,source,selected){
 const pending=new WeakMap()
 const section=$('.peers'),toggle=$('.peerToggle'),panel=$('#peerSearch'),rows=$('#peerRows')
 function draw(){
  rows.innerHTML=[...selected.values()].map(({task:t})=>`<div class="row peerRow">
  <button type="button" class="detailLink grow row" data-a="peerOpen:${t.id}" title="保存修改并打开关联任务">
  ${status(taskGroup(t),t)}<span class="grow">${esc(t.title)}</span>${t.due?'<small>'+esc(dateText(t.due))+'</small>':''}${I('ChevronRight')}</button>
  ${btn('peerRemove:'+t.id,'解除与「'+t.title+'」的关联','X')}</div>`).join('')
 }
 draw()
 function close(){
  panel.hidden=true
  panel.innerHTML=''
  toggle.setAttribute('aria-expanded','false')
  toggle.focus({preventScroll:true})
 }
 form.peerAction=(action,id)=>{
  if(action==='peerOpen')return form.openDetail({peer:id})
  if(action==='peerRemove'){
   if(!confirm('确认解除双方关联？两项任务都会保留。'))return
   selected.delete(id)
   draw();close()
   return
  }
  if(!panel.hidden)return close()
  toggle.setAttribute('aria-expanded','true')
  panel.hidden=false
  panel.innerHTML=`<div class="row peerQuery">${I('Search')}<input type="search" class="grow" aria-label="搜索平级任务" placeholder="搜索当前 Dashboard 的平级任务" autocomplete="off"></div>
  <div class="suggestions" aria-label="可关联任务"></div>`
  const input=panel.querySelector('input'),results=panel.querySelector('.suggestions')
  const choices=peerChoices(a,owner,source,pending).filter(x=>!selected.has(x.task.id))
  function filterPeers(){
   const term=normal(input.value),words=term.split(' ')
   const matches=choices.filter(({task:t,parent})=>words.every(w=>normal(t.title+' '+(parent?.title||'')).includes(w)))
   results.innerHTML=matches.map(({task:t,parent})=>`<button type="button" data-peer="${t.id}">
    ${status(taskGroup(t),t)}<span class="grow">${term?marked(t.title,term):esc(t.title)}<small>${esc(parent?.title||proj(t.project)?.name)} · ${esc(groupName(taskGroup(t),t))}${t.due?' · '+esc(fullDate(t.due)):''}</small></span>${I('Plus')}</button>`).join('')||
    '<div class="peerEmpty">'+(term?'没有匹配的平级任务':'暂无可关联的平级任务')+'</div>'
  }
  results.onclick=e=>{
   const b=e.target.closest('[data-peer]')
   if(!b)return
   const entry=choices.find(x=>x.task.id===b.dataset.peer)
   selected.set(entry.task.id,entry)
   draw();close()
  }
  input.oninput=filterPeers
  panel.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return
   const first=results.querySelector('button')
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
   if(e.key==='Enter'&&e.target===input){e.preventDefault();first?.click()}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    const next=e.key==='ArrowDown'?(e.target===input?first:e.target.nextElementSibling):(e.target.previousElementSibling?.matches('button')?e.target.previousElementSibling:input)
    next?.focus()
   }
  }
  filterPeers()
  if(!manualDialogFocus())input.focus({preventScroll:true})
  section.scrollIntoView({block:'nearest'})
 }
}
function savePeers(id,selected){
 if(!selected.size&&!data.peerLinks?.length)return
 const edges=(data.peerLinks||[]).filter(pair=>!pair.includes(id))
 for(const {task,row} of selected.values()){
  if(row&&!row.taskId){
   data.tasks.push(task)
   Object.assign(row,taskRow(task),{nested:true})
  }
  edges.push([id,task.id])
 }
 data.peerLinks=edges
}
// Reparenting a task can move an entire branch to a different depth.
function sameLevelLinks(tasks,links){
 const owners=new Map()
 for(const t of tasks)for(const row of t.subs)if(row.taskId)owners.set(row.taskId,t.id)
 function depth(id){
  let n=0
  while(owners.has(id)){id=owners.get(id);n++}
  return n
 }
 return links.filter(([a,b])=>depth(a)===depth(b))
}
function planPeerMove(task,subs){
 if(!data.peerLinks?.length)return ()=>{}
 const tasks=data.tasks.filter(t=>t.id!==task.id)
 tasks.push({id:task.id,subs})
 const kept=sameLevelLinks(tasks,data.peerLinks)
 const count=data.peerLinks.length-kept.length
 if(count&&!confirm('更改任务层级会解除 '+count+' 组平级关联，保留双方任务。继续吗？'))return null
 return ()=>{data.peerLinks=kept}
}

const draftOwners=new WeakMap()
function taskLevel(owner){
 let depth=1
 for(let p=owner;p;p=parentOf(p.id))depth++
 return (['','一','二','三','四','五','六','七','八','九','十'][depth]||depth)+'级任务'
}
function showTask(t,s=1,d='',context={}){
 if(teamRole==='viewer')return viewTask(t)
 // A plain checklist item becomes a hidden task only after saving its details.
 const {source,trail=[]}=context
 let fresh=!t
 draft=t?structuredClone(t):{id:uid(),status:groupStatus(s),title:'',priority:0,due:d||(scope==='today'?day():''),project:proj(scope)?scope:data.projects[0].id,star:scope==='star',notes:'',cover:'',images:[],subs:[],open:true,archived:false}
 if(fresh&&customGroup(s))draft.groupId=customGroup(s).id
 let a=draft,owner=context.owner||parentOf(draft.id)
 a.subs=a.subs.map(row=>scheduledRow(a,row))
 deriveDeadline(a,new Map(data.tasks.map(t=>[t.id,t])),true)
 if(owner)draftOwners.set(a,owner)
 const level=taskLevel(owner)
 const peers=new Map(peerIds(a.id).map(id=>[id,{task:get(id)}]).filter(([,entry])=>entry.task))
 let navigate=null
 function go(record){
  if(navigate?.peer)return showTask(get(navigate.peer))
  if(navigate==='parent')return showTask(owner,0,'',{trail:trail.slice(0,-1)})
  if(navigate!==null)return editSub(record,navigate,[...trail,record.id])
  if(trail.length)showTask(get(trail.at(-1)),0,'',{trail:trail.slice(0,-1)})
 }
 modal(fresh?'新建任务':'任务详情',
 (owner?`<div class="parentInfo row"><button type="button" class="taskBack row grow" data-a="upTask" title="返回上一级，保留已填写的修改">${I('ArrowLeft')}<span class="clip">${esc(owner.title)}</span></button><span>${level}</span></div>`:'')+
 textField('title',a.title,'标题','text','aria-label="任务名称" required maxlength="150"')+
 `<div class="taskProperties">
 ${field('截止日期',draftDeadline())}
 </div>
 <div class="row between"><b>子任务</b>${btn('newLine','添加子任务','Plus')}</div>
 <section id="lines"></section><button type="button" data-a="newLine" class="inneradd">${I('Plus')}添加子任务</button>
 ${peerSection()}
 ${noteField()}
 <div class="row"><input id="picture" type="file" hidden accept="image/png,image/jpeg,image/webp"><button type="button" class="action" data-a="upload">${I('ImagePlus')}添加参考图</button>
 </div>
 <div id="assets"></div>`,f=>{
   if(loadingImages.has(a))return fail('图片处理中，请稍候再保存')
   if(!f.title.trim())return fail('请输入任务名称')
   if(owner&&owner.subs.some(x=>x!==source&&x.taskId!==a.id&&normal(x.name)===normal(f.title)))return fail('上一级任务中已有同名子任务')
   if(a.subs.some(row=>!row.name.trim()))return fail('请填写子任务名称或移除空白项')
   const blocked=new Set([a.id])
   for(let p=owner;p;p=parentOf(p.id))blocked.add(p.id)
   if(a.subs.some(row=>blocked.has(row.taskId)))return fail('不能关联自己或上级任务')
   const record={...a,status:groupStatus(a.status),title:f.title.trim(),project:f.project||owner?.project||a.project,subs:a.subs.filter(x=>x.name.trim()).map(x=>({...x,name:x.name.trim()}))}
   if(owner)record.manualProject=!!f.project
   deriveDeadline(record,new Map(data.tasks.map(t=>[t.id,t])),true)
   if(record.subs.some(x=>x.taskId&&record.subs.some(y=>y!==x&&(y.taskId===x.taskId||normal(y.name)===normal(x.name)))))return fail('该任务已在清单中，请移除重复项')
   if(a.subs.some(row=>peers.has(row.taskId)))return fail('同一任务不能同时作为子任务和平级关联任务')
   const estimated=JSON.stringify(workspace).length-JSON.stringify(get(record.id)||{}).length+JSON.stringify(record).length
   if(estimated+(source?record.title.length+100:1)>2450000)return fail('工作空间容量不足，请减少图片后再保存')
   if(!record.subs.length)record.open=false
   else if(fresh||record.subs.length>t.subs.length)record.open=true
   if(!owner&&data.auto&&record.status===2&&(fresh||t.status!==2))record.archived=true
   const applyMove=planPeerMove(record,record.subs)
   if(!applyMove)return
   backup()
   applyMove()
   if(source){
    data.tasks.push(record)
    Object.assign(source,taskRow(record),{nested:true})
   }else if(fresh)data.tasks.unshift(record)
   else data.tasks[data.tasks.indexOf(t)]=record
   if(t)for(const row of t.subs){
    if(row.nested&&row.taskId&&!record.subs.some(x=>x.taskId===row.taskId))deleteTree(get(row.taskId),form.keepChildren.has(row.taskId))
   }
   savePeers(record.id,peers)
   inheritProject(record,t)
   record.subs.forEach(updateLinked)
   if(owner)Object.assign(owner.subs.find(x=>x.taskId===record.id),taskRow(record))
   if(local&&JSON.stringify(workspace).length>2450000&&JSON.stringify(workspace).length>restore.length){loadWorkspace(JSON.parse(restore));dlg.close();render();return toast('容量不足，本次修改未保存，请减少参考图后再试')}
   if(fresh&&filter!=='all')filter='all'
   commit(record.archived?'已归档':fresh?'已创建任务':'已保存任务',true)
   go(record)
 },fresh?'创建任务':'保存',owner&&!source&&!owner.subs.find(x=>x.taskId===a.id)?.nested?btn('detach:'+a.id,'解除关联并移回看板','Link2'):'',taskTools(a,owner))
 const projectField=dlg.querySelector('[name=project]')
 const category=dlg.querySelector('.categoryBadge .tag')
 const favorite=dlg.querySelector('.favorite')
 function showFavorite(){
  favorite.setAttribute('aria-pressed',String(a.star))
  favorite.title=a.star?'取消收藏':'收藏任务'
  favorite.setAttribute('aria-label',favorite.title)
 }
 favorite.onclick=()=>{a.star=!a.star;showFavorite()}
 showFavorite()
 projectField.onchange=()=>{
  const p=proj(projectField.value||owner?.project)
  a.project=p.id
  category.style.setProperty('--t',p.color)
  category.innerHTML=I(p.icon)+'<span class="clip">'+esc(p.name)+'</span>'+I('ChevronDown')
  projectField.title=projectField.value?p.name:'跟随母任务 · '+p.name
 }
 projectField.onchange()
 $('#lines').innerHTML=a.subs.map(line).join('')
 $('#picture').onchange=e=>addImage(e.target.files[0])
 drawAssets()
 initNotes(a)
 const form=dlg.querySelector('form')
 form.keepChildren=new Set()
 initPeers(form,a,owner,source,peers)
 const snapshot=()=>JSON.stringify([a,[...peers.keys()],[...new FormData(form)]])
 const initial=snapshot()
 form.openDetail=target=>{
  if(loadingImages.has(a))return fail('图片处理中，请稍候')
  navigate=target
  if(initial===snapshot()&&t)return go(t)
  try{form.requestSubmit()}finally{navigate=null}
 }
}
function line(s){
 const name=s.name?
  `<button type="button" data-a="openLine" class="detailLink row grow" title="打开子任务详情，保留已填写的修改">${I('Link2')}<span class="grow">${esc(s.name)}</span>${I('ChevronRight')}</button>`:
  '<input type="text" required maxlength="150" placeholder="子任务名称" class="field grow" aria-label="子任务名称">'+btn('openLine','保存并打开子任务','ChevronRight')
 const linked=s.taskId&&!s.nested
 return `<div class="sub row"><input type="checkbox" aria-label="完成" ${s.done?'checked':''}>${name}${dateButton(s.due,true,deadlineLocked(get(s.taskId)))}${btn('removeLine',linked?'取消关联并移回看板':'移除子任务',linked?'Link2':'X')}</div>`
}
dlg.addEventListener('input',e=>{
 const row=e.target.closest('#lines .sub')
 if(!row)return
 const sub=draft.subs[$$('#lines .sub').indexOf(row)]
 const input=e.target
 if(input.type==='checkbox'){sub.done=input.checked;refreshDraftDeadline()}
 else if(input.type==='text')sub.name=input.value
})
function drawAssets(){
 $('#assets').innerHTML=draft.images.map((img,i)=>`<div class="assetTile"><img class="asset" src="${esc(img)}" alt="任务参考图">${btn('removeImage:'+i,'删除第'+(i+1)+'张参考图','X','icon removeAsset')}</div>`).join('')
}
const noteSizes=['12px','14px','16px','18px','20px','24px','28px','32px','40px']
const noteColors=[['#1c2028','默认'],['#d83240','红色'],['#c46009','橙色'],['#15805a','绿色'],['#2467d6','蓝色'],['#8444bc','紫色']]
const loadingImages=new WeakSet()
function noteField(){
 return `<section class="noteBox">
 <div class="noteBar row" role="toolbar" aria-label="文字格式">
 <select aria-label="字号" title="字号" id="noteSize">${options(noteSizes.map(s=>[s,s.replace('px',' px')]),'14px')}</select>
 <span class="divider"></span>
 ${noteColors.map(([color,label])=>`<button type="button" data-ink="${color}" aria-label="${label}文字" title="${label}" style="--ink:${color}"></button>`).join('')}
 <input type="color" id="noteColor" aria-label="自定义文字颜色" title="自定义文字颜色" value="#1c2028">
 <span class="grow"></span>
 <button type="button" id="inlineImage" title="插入图片" aria-label="插入图片">${I('ImagePlus')}</button>
 <input type="file" accept="image/png,image/jpeg,image/webp" id="inlineFile" multiple hidden>
 </div>
 <div id="noteEditor"></div></section>`
}
const inlineData=value=>typeof value==='string'&&/^data:image\/(webp|png|jpeg);base64,[a-z0-9+/]+=*$/i.test(value)
const inkColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)
// Rebuild only supported operations. Never load saved notes as HTML.
function noteContent(task){
 const plain=()=>[{insert:task.notes+'\n'}]
 if(!Array.isArray(task.noteOps))return plain()
 const ops=[]
 for(const op of task.noteOps){
  if(typeof op?.insert==='string'){
   const {color,size}=op.attributes||{}
   const attrs={}
   if(inkColor(color))attrs.color=color
   if(noteSizes.includes(size))attrs.size=size
   ops.push({insert:op.insert,attributes:attrs})
  }else if(inlineData(op?.insert?.image))ops.push({insert:{image:op.insert.image}})
  else return plain()
 }
 return ops.length?ops:plain()
}
function initNotes(task){
 const sizeStyle=Quill.import('attributors/style/size')
 sizeStyle.whitelist=noteSizes
 Quill.register(sizeStyle,true)
 const Delta=Quill.import('delta')
 const q=new Quill($('#noteEditor'),{
  formats:['color','size','image'],placeholder:'添加备注、链接或图片…',
  modules:{toolbar:false,history:{userOnly:true},uploader:{
   mimetypes:['image/png','image/jpeg','image/webp'],handler:insertPictures
  },clipboard:{matchers:[['IMG',(node)=>inlineData(node.src)?new Delta().insert({image:node.src}):new Delta()]]}}
 })
 q.root.setAttribute('role','textbox')
 q.root.setAttribute('aria-label','备注与链接')
 q.root.setAttribute('aria-multiline','true')
 q.setContents(noteContent(task),'silent')
 q.history.clear()
 const size=$('#noteSize'),custom=$('#noteColor'),dots=$$('.noteBar [data-ink]')
 let range={index:0,length:0}
 function paint(next){
  if(!next)return
  range=next
  const fmt=q.getFormat(next.index,next.length)
  size.value=fmt.size||'14px'
  custom.value=inkColor(fmt.color)?fmt.color:'#1c2028'
  for(const dot of dots)dot.setAttribute('aria-pressed',String(dot.dataset.ink===custom.value))
 }
 paint(range)
 q.on('selection-change',paint)
 q.on('text-change',()=>{
  const ops=q.getContents().ops
  task.notes=q.getText().slice(0,-1)
  if(ops.some(o=>o.attributes||typeof o.insert!=='string'))task.noteOps=ops
  else delete task.noteOps
 })
 function remember(){range=q.getSelection()||range}
 $('.noteBar').addEventListener('pointerdown',remember,true)
 function format(key,value){
  const selected=range
  q.setSelection(selected.index,selected.length,'silent')
  q.format(key,value,'user')
  paint(selected)
 }
 for(const dot of dots){
  dot.onmousedown=e=>e.preventDefault()
  dot.onclick=()=>format('color',dot.dataset.ink)
 }
 custom.onchange=()=>format('color',custom.value)
 size.onchange=()=>format('size',size.value)
 const file=$('#inlineFile')
 $('#inlineImage').onclick=()=>file.click()
 file.onchange=()=>{insertPictures(range,[...file.files]);file.value=''}
 q.root.addEventListener('paste',e=>{
  const files=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'))
  if(!files.length)return
  e.preventDefault()
  e.stopImmediatePropagation()
  insertPictures(q.getSelection()||range,files)
 },true)
 async function insertPictures(target,files){
  if(!files.length)return
  if(loadingImages.has(task))return fail('图片处理中，请稍候再粘贴')
  loadingImages.add(task)
  let start=target.index,end=start+target.length
  function track(delta){
   start=delta.transformPosition(start,true)
   end=delta.transformPosition(end,true)
  }
  q.on('text-change',track)
  try{
   const pictures=[]
   for(const image of files)pictures.push(await compressImage(image))
   if(task!==draft||!q.root.isConnected||!dlg.open)return
   const delta=new Delta().retain(start).delete(Math.max(0,end-start))
   for(const image of pictures)delta.insert({image})
   const next=q.getContents().compose(delta).ops
   const estimate=JSON.stringify(workspace).length-JSON.stringify(get(task.id)||{}).length+JSON.stringify({...task,noteOps:next}).length
   if(estimate>2450000)return fail('工作空间容量不足，请缩小图片后重试')
   q.off('text-change',track)
   q.history.cutoff()
   q.updateContents(delta,'user')
   q.history.cutoff()
   q.setSelection(start+pictures.length,0,'silent')
   paint({index:start+pictures.length,length:0})
   $('#error').textContent=''
  }catch{if(task===draft&&dlg.open)fail('无法插入图片，请重试')}
  finally{q.off('text-change',track);loadingImages.delete(task)}
 }
}
async function compressImage(file){
 const img=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas'),r=Math.min(1,1600/Math.max(img.width,img.height))
  canvas.width=Math.max(1,Math.round(img.width*r));canvas.height=Math.max(1,Math.round(img.height*r))
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/webp',.84)
 }finally{img.close()}
}
async function addImage(file){
 if(!file)return
 const task=draft
 try{
  const image=await compressImage(file)
  if(task===draft&&$('#assets')){task.images.push(image);drawAssets()}
 }catch{fail('无法读取该图片')}
}
dlg.onpaste=e=>{if($('#assets')&&e.clipboardData.files[0]?.type.startsWith('image/')){e.preventDefault();addImage(e.clipboardData.files[0])}}
function editSub(owner,index,trail=[]){
 const row=owner.subs[index]
 if(row.taskId)return showTask(get(row.taskId),0,'',{trail})
 const task=checklistTask(owner,row)
 showTask(task,0,'',{owner,source:row,trail})
}
// Linked tasks belong to the dashboard. Only follow children created in this branch.
function deletionBranch(root){
 const ids=new Set([root.id])
 const byId=new Map(data.tasks.map(t=>[t.id,t]))
 let linked=false
 for(const id of ids)for(const row of byId.get(id)?.subs||[]){
  if(row.taskId&&row.nested)ids.add(row.taskId)
  else if(row.taskId)linked=true
 }
 return {ids,linked}
}
function deleteTree(root,keepChildren=false){
 if(!root)return
 const ids=keepChildren?new Set([root.id]):deletionBranch(root).ids
 // Existing child records become roots when the parent goes away. Plain
 // checklist entries need their own records to keep their dates and progress.
 const promoted=keepChildren?root.subs.filter(row=>!row.taskId).map(row=>checklistTask(root,row)):[]
 data.tasks=data.tasks.flatMap(t=>t===root?promoted:ids.has(t.id)?[]:[t])
 if(data.peerLinks)data.peerLinks=sameLevelLinks(data.tasks,data.peerLinks.filter(pair=>!pair.some(id=>ids.has(id))))
}
function confirmTaskDeletion(task,onRemove){
 const nested=!!onRemove
 const panel=nested?document.createElement('dialog'):dlg
 if(nested){
  document.body.append(panel)
  panel.onclose=()=>panel.remove()
  panel.onclick=e=>{
   if(e.target.closest('[data-a="close"]')){
    e.stopPropagation()
    panel.close()
   }
  }
 }
 const hasChildren=task.subs.some(row=>!row.taskId||row.nested)
 const linked=task.subs.length&&deletionBranch(task).linked
 const title=hasChildren?'删除母任务':'删除任务'
 const question=hasChildren?'删除「'+esc(task.title)+'」，是否一并删除子任务？':'确认删除「'+esc(task.title)+'」？'
 modal(title,`<p class="deleteSummary">${question}</p>
 ${hasChildren?`<div class="deleteChoices">
  <label><input type="radio" name="childAction" value="keep"><span>保留子任务<small>子任务转为独立卡片，下级结构不变。</small></span></label>
  <label><input type="radio" name="childAction" value="delete" checked><span>一同删除<small>删除母任务及其所有层级的子任务。</small></span></label>
 </div>`:''}
 ${linked?'<p>关联进来的已有任务会保留，解除关联后回到看板。</p>':''}
 ${nested?'<p>保存上级任务后生效。</p>':''}`,f=>{
  const keep=hasChildren&&f.childAction!=='delete'
  if(nested){
   panel.close()
   onRemove(keep)
   return
  }
  backup()
  deleteTree(task,keep)
  if(JSON.stringify(workspace).length>2450000){
   loadWorkspace(JSON.parse(restore))
   dlg.close()
   return toast('工作空间容量不足，未删除任务')
  }
  commit(keep?'已删除母任务，子任务已保留':'已删除任务',true,8000)
 },hasChildren?'一同删除':'确认删除','','',panel)
 const submit=panel.querySelector('footer .primary')
 panel.querySelector('form').onchange=e=>{
  if(e.target.name==='childAction')submit.textContent=e.target.value==='keep'?'仅删除母任务':'一同删除'
 }
 panel.querySelector('footer [data-a="close"]').focus()
}
function activate(board,keepUndo=false){
 loadWorkspace(workspace,board.id)
 scope='all';mobileLane=0;view=0;filter='all';sort=defaultSort;month=new Date();month.setDate(1)
 drawer=false;drag='';msg.className=''
 if(!keepUndo)restore=null
 if($('.board'))$('.board').scrollLeft=0
}
function uniqueName(base){
 let name=base,i=2
 while(workspace.dashboards.some(b=>b.name===name))name=base+' '+i++
 return name
}
function chooseDashboard(task,moving=false){
 const verb=moving?'移动':'复制'
 const targets=workspace.dashboards.filter(b=>b!==current)
 const choices=targets.map(b=>`<div class="boardChoice row">
  <button type="button" class="grow row" data-a="${moving?'moveTo':'copyTo'}:${task.id}:${b.id}">${I('LayoutDashboard')}<span class="grow clip">${esc(b.name)}</span>${I('ArrowRight')}</button>
 </div>`).join('')
 modal(verb+'到其他 Dashboard',`<p>将「${esc(task.title)}」和全部下级任务${verb}到</p>`+
  (choices||'<p>还没有其他 Dashboard。</p><button type="button" class="primary" data-a="dashboard">新建 Dashboard</button>'))
}
function copyToDashboard(root,targetId){return transferTask(root,targetId,false)}
function transferTask(root,targetId,moving=true){
 const target=workspace.dashboards.find(b=>b.id===targetId)
 if(!target||target===current||!root)return fail('请选择其他 Dashboard')
 if(moving&&(get(root.id)!==root||parentOf(root.id)))return fail('只能移动一级任务')
 const dest=target.content
 const occupied=new Set(dest.tasks.map(t=>t.id))
 const newKey=id=>moving&&!occupied.has(id)?id:uid()
 const projects=[...dest.projects],copies=[]
 const source=new Map(data.tasks.map(t=>[t.id,t]))
 // Stage the complete branch before changing the destination. Preserve checklist order.
 const ids=new Map([[root.id,newKey(root.id)]])
 for(const [oldId,newId] of ids){
  const task=source.get(oldId)
  if(!task)return fail('关联任务缺失')
  const category=proj(task.project)
  if(!category)return fail('找不到任务分类')
  let mapped=projects.find(p=>normal(p.name)===normal(category.name))
  if(!mapped){
   mapped={...structuredClone(category),id:uid()}
   projects.push(mapped)
  }
  const copy=structuredClone(task)
  copy.id=newId
  copy.status=groupStatus(copy.status)
  delete copy.groupId
  copy.project=mapped.id
  delete copy.archiveGroupId
  if(moving&&task.archiveGroupId){
   const old=data.archiveGroups?.find(g=>g.id===task.archiveGroupId)
   const group=old&&dest.archiveGroups?.find(g=>normal(g.name)===normal(old.name))
   if(group)copy.archiveGroupId=group.id
  }
  if(!moving)copy.archived=false
  if(moving&&task.groupId){
   const old=data.groups?.find(g=>g.id===task.groupId)
   const group=old&&dest.groups?.find(g=>normal(g.name)===normal(old.name))
   if(group)copy.groupId=group.id
  }
  for(const row of copy.subs){
   if(!row.taskId)continue
   if(ids.has(row.taskId))return fail('子任务关联重复')
   const childId=newKey(row.taskId)
   ids.set(row.taskId,childId)
   row.taskId=childId
  }
  copies.push(copy)
 }
 const names=new Set(dest.tasks.map(t=>normal(t.title)))
 let n=1
 while(!moving&&names.has(normal(copies[0].title))){
  const suffix=n===1?'（副本）':'（副本 '+n+'）'
  copies[0].title=root.title.slice(0,150-suffix.length).trimEnd()+suffix
  n++
 }
 const content={...dest,projects,tasks:[...copies,...dest.tasks]}
 const internal=(data.peerLinks||[]).filter(pair=>pair.every(id=>ids.has(id))).map(pair=>pair.map(id=>ids.get(id)))
 if(internal.length)content.peerLinks=[...(dest.peerLinks||[]),...internal]
 // Validate both sides before committing a single, undoable workspace update.
 const remaining={...data}
 let disconnected=0
 if(moving){
  remaining.tasks=data.tasks.filter(t=>!ids.has(t.id))
  if(remaining.tasks.some(t=>t.subs.some(row=>ids.has(row.taskId))))return fail('存在重复关联，无法移动')
  if(data.peerLinks){
   remaining.peerLinks=data.peerLinks.filter(pair=>!pair.some(id=>ids.has(id)))
   disconnected=data.peerLinks.length-internal.length-remaining.peerLinks.length
  }
 }
 const next={...workspace,dashboards:workspace.dashboards.map(b=>b===target?{...b,content}:b===current?{...b,content:remaining}:b)}
 if(JSON.stringify(next).length>2450000)return fail('工作空间容量不足，请减少参考图后重试。')
 function apply(){
  backup()
  if(moving)Object.assign(data,remaining)
  target.content=content
  commit((moving?'已移动到「':'已复制到「')+target.name+'」',true,8000)
 }
 if(disconnected)return modal('移动到其他 Dashboard',`<p>将「${esc(root.title)}」及全部下级任务移动到「${esc(target.name)}」会解除与原看板的 ${disconnected} 组平级关联。关联的其他任务仍保留在原看板。</p>`,apply,'确认移动')
 apply()
}
function workspaceHome(){
 const boards=workspace.dashboards.map(b=>{
  const linked=new Set(b.content.tasks.flatMap(t=>t.subs.map(s=>s.taskId)))
  const tasks=b.content.tasks.filter(t=>!t.archived&&!linked.has(t.id))
  return `<div class="boardChoice row ${current===b?'selected':''}">
   <button class="grow" data-a="switch:${b.id}">${I('LayoutDashboard')}<span class="grow clip"><b>${esc(b.name)}</b><small>${tasks.length} 个任务 · ${tasks.filter(t=>t.status!==2).length} 个进行中</small></span>${b===current?I('Check'):''}</button>
   ${btn('dashboard:'+b.id,'重命名 '+b.name,'Pencil')}
   ${btn('deleteBoard:'+b.id,'删除 '+b.name,'Trash2','icon boardTrash')}</div>`
 }).join('')
 modal('工作空间',`<div class="row between boardCount"><span>Dashboard · ${workspace.dashboards.length}</span><button type="button" class="primary" data-a="dashboard">${I('Plus')}新建 Dashboard</button></div>${boards}`)
}
function removeDashboard(board){
 const boards=workspace.dashboards
 const index=boards.indexOf(board)
 if(index<0)return
 backup()
 boards.splice(index,1)
 if(!boards.length){
  boards.push({id:uid(),name:'任务总览',content:{projects:structuredClone(board.content.projects),tasks:[],auto:false,covers:true}})
 }
 if(current===board)activate(boards[index]||boards[index-1],true)
 commit('已删除 Dashboard',true,10000)
}
function confirmBoardDeletion(id){
 const board=workspace.dashboards.find(b=>b.id===id)
 if(!board)return
 const tasks=board.content.tasks
 const children=new Set(tasks.flatMap(t=>t.subs.filter(s=>s.taskId).map(s=>s.taskId)))
 const count=tasks.filter(t=>!children.has(t.id)).length
 const subs=tasks.reduce((sum,t)=>sum+t.subs.length,0)
 const note=(workspace.dashboards.length===1?'删除后将新建空白「任务总览」，沿用当前分类。':'其他 Dashboard 不受影响。')+(hosted?'该看板的成员授权会被移除。':'')
 modal('删除 Dashboard',`<p class="deleteSummary">确定删除「<strong>${esc(board.name)}</strong>」吗？</p>
 <p>将一并删除 ${count} 个主任务和 ${subs} 个子任务，包括已归档的内容。<br>${note}</p>`,
 ()=>removeDashboard(board),'确认删除',btn('export','导出工作空间备份','Download'))
 dlg.querySelector('footer [data-a="close"]').focus()
}
function editDashboard(board){
 const creating=!board
 modal(creating?'新建 Dashboard':'重命名 Dashboard',
  field('Dashboard 名称',textField('name',board?.name||'','例如：OOH、视频制作、个人计划','text','required maxlength="40"'))+
  (creating?`<p>新 Dashboard 包含独立的看板、列表和日历，任务从空白开始。</p>
   <label class="row"><input type="checkbox" name="copy" checked><span class="clip">复制「${esc(current.name)}」的项目分类</span></label>`:''),
  f=>{
   const name=f.name.trim()
   if(!name||workspace.dashboards.some(b=>b!==board&&normal(b.name)===normal(name)))return fail('请填写不重复的 Dashboard 名称')
   if(creating){
    const projects=f.copy?structuredClone(data.projects):[{id:uid(),name:'未分类',icon:'Folder',color:colors[0]}]
    const added={id:uid(),name,content:{projects,tasks:[],auto:false,covers:true}}
    workspace.dashboards.push(added)
    activate(added)
   }else board.name=name
   commit(creating?'已创建 Dashboard':'名称已更新')
   if(creating){window.scrollTo(0,0);$('.dashboards .on')?.scrollIntoView({block:'nearest'})}
  },creating?'创建并打开':'保存')
 if(board&&!manualDialogFocus())dlg.querySelector('[name=name]').select()
}
function editProject(p){
 const color=p?.color||colors[data.projects.length%colors.length]
 const palette=colors.map(c=>`<button type="button" aria-label="${c}" data-color="${c}" class="swatch" style="--t:${c}"></button>`).join('')
 modal(p?'编辑分类':'新建分类',
  field('分类名称',textField('name',p?.name||'','例如：品牌活动','text','required maxlength="30"'))+
  `<div class="projectColors">
   <label for="projectColor">分类颜色</label>
   <div class="row">${palette}</div>
   <label class="customColor row"><input id="projectColor" type="color" name="color" value="${esc(color)}">自定义颜色 <span></span></label>
  </div>`,f=>{
   const name=f.name.trim()
   if(!name||data.projects.some(x=>x!==p&&normal(x.name)===normal(name)))return fail('请填写不重复的分类名称')
   backup()
   if(p)Object.assign(p,{name,color:f.color})
   else{
    const rec={id:uid(),name,color:f.color,icon:'Folder'}
    data.projects.push(rec)
    scope=rec.id;filter='all'
   }
   commit('分类已保存',true)
  },p?'保存':'创建',p?`<button type="button" class="action danger projectDelete" data-a="deleteProject:${p.id}">${I('Trash2')}删除分类</button>`:'')
 const picker=$('#projectColor')
 function refreshColor(){
  $('.customColor span').textContent=picker.value.toUpperCase()
  for(const b of $$('.projectColors .swatch')){
   const selected=b.dataset.color===picker.value
   b.classList.toggle('sel',selected)
   b.setAttribute('aria-pressed',selected)
  }
 }
 picker.oninput=refreshColor
 for(const b of $$('.projectColors .swatch'))b.onclick=()=>{picker.value=b.dataset.color;refreshColor()}
 refreshColor()
}
function confirmProjectDeletion(p){
 if(!p)return
 const remaining=data.projects.filter(x=>x!==p)
 const affected=data.tasks.filter(t=>t.project===p.id)
 const fallback=p.name==='未分类'?'默认分类':'未分类'
 const preferred=remaining.find(x=>x.name==='未分类')||remaining[0]
 let detail=''
 if(!remaining.length)detail='<p>这是最后一个分类。删除后将自动创建「'+fallback+'」作为默认分类。</p>'
 else if(affected.length)detail=field('移至分类',`<select class="field" name="destination">${options(remaining.map(x=>[x.id,x.name]),preferred.id)}</select>`)
 modal('删除分类',`<div class="projectRemoval"><p>确定删除「${esc(p.name)}」吗？</p>
  ${affected.length?`<p>这个分类下的 ${affected.length} 项任务（含子任务和已归档任务）会移到${remaining.length?'所选分类':'「'+fallback+'」'}，完成和归档状态保持不变。</p>`:''}
  ${detail}</div>`,f=>{
   const target=remaining.length?remaining.find(x=>x.id===f.destination):{id:uid(),name:fallback,color:colors[0],icon:'Folder'}
   if(affected.length&&!target)return fail('请选择接收任务的分类')
   backup()
   if(!remaining.length)remaining.push(target)
   for(const t of affected)t.project=target.id
   data.projects=remaining
   if(scope===p.id){scope='all';filter='all'}
   commit('已删除分类「'+p.name+'」',true,8000)
  },'确认删除')
}
function search(){
 modal('搜索任务',textField('query','','搜索名称、子任务、项目描述…')+'<div id="matches"></div>')
 const q=dlg.querySelector('[name=query]')
 const childIds=new Set(data.tasks.flatMap(t=>t.subs.map(s=>s.taskId).filter(Boolean)))
 const roots=[],children=[]
 for(const task of data.tasks)(childIds.has(task.id)?children:roots).push(task)
 const ordered=roots.concat(children)
 q.oninput=()=>{
  const term=q.value.trim().toLowerCase()
  const a=ordered.filter(t=>[t.title,t.notes,...t.subs.map(s=>s.name)].join(' ').toLowerCase().includes(term))
  $('#matches').innerHTML=a.map(t=>`<button type="button" style="width:100%;text-align:left" class="listrow" data-a="edit:${t.id}">${status(taskGroup(t),t)}<span class="clip grow">${esc(t.title)}</span><small>${t.archived?'已归档':esc(proj(t.project).name)}</small></button>`).join('')||'<p>没有匹配的任务</p>'
 }
 q.oninput()
}
function settings(){
 modal('设置',`<p>以下设置仅应用于「${esc(current.name)}」。</p>
 <label class="row"><input name="auto" type="checkbox" ${data.auto?'checked':''}>移入「已完成」时自动归档</label>
 <p>子任务全部打勾后，母任务仍保留在原来的分组。拖动卡片或用卡片菜单手动切换分组。</p>
 <hr><p>备份包含整个工作空间的所有 Dashboard。已启用私密云端保存。使用同一账号登录可跨设备查看。建议定期导出备份。</p>
 <div class="row"><button class="soft" type="button" data-a="export">${I('Download')}导出备份</button><button class="soft" type="button" data-a="import">${I('Upload')}导入备份</button></div>`,f=>{backup();data.auto=!!f.auto;commit('设置已保存')})
}
function confirmAction(title,desc,action){modal(title,`<p>${esc(desc)}</p>`,()=>{backup();action();commit('操作完成',true)},'确认')}
function download(){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(workspace)],{type:'application/json'}))
 link.download='Q-Workspace-'+day()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
$('#import').onchange=async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 try{
  if(file.size>8000000)throw Error()
  const parsed=JSON.parse(await file.text())
  const valid=a=>Array.isArray(a)&&a.every(x=>typeof x.id==='string'&&/^[a-z0-9]+$/.test(x.id))&&new Set(a.map(x=>x.id)).size===a.length
  const okDate=({due,dueTime})=>(due===''||typeof due==='string'&&/^\d{4}-\d\d-\d\d$/.test(due))&&(!dueTime||due&&typeof dueTime==='string'&&clockPattern.test(dueTime))
  const legacy=parsed.version===undefined
  const incoming=legacy?wrapDashboard(parsed):parsed
  if(incoming.version!==2||!valid(incoming.dashboards)||!incoming.dashboards.some(b=>b.id===incoming.current)||JSON.stringify(incoming).length>2450000)throw Error()
  for(const b of incoming.dashboards){
  if(typeof b.name!=='string'||!b.name.trim())throw Error()
  const obj=b.content
  for(const groups of [obj.groups,obj.archiveGroups])if(groups!==undefined&&(!valid(groups)||!groups.every(g=>typeof g.name==='string'&&g.name.trim()&&g.name.length<=32)))throw Error()
  if(!valid(obj.projects)||!obj.projects.length||!valid(obj.tasks)||JSON.stringify(obj).length>2450000||
  !obj.projects.every(p=>typeof p.name==='string'&&typeof p.color==='string'&&/^#[a-f0-9]{6}$/i.test(p.color)&&[...projectIcons,'Folder'].includes(p.icon))||
  !obj.tasks.every(t=>typeof t.title==='string'&&typeof t.notes==='string'&&[0,1,2].includes(t.status)&&[0,1,2,3].includes(t.priority)&&obj.projects.some(p=>p.id===t.project)&&okDate(t)&&(!t.manualDeadline||okDate(t.manualDeadline))&&['red','blue',''].includes(t.cover)&&t.subs.every(s=>typeof s.name==='string'&&typeof s.done==='boolean'&&okDate(s))&&t.images.every(i=>typeof i==='string'&&/^data:image\/(webp|png);base64,[a-zA-Z0-9+/=]+$/.test(i))))throw Error()
  const owners=new Map(),ids=new Set(obj.tasks.map(t=>t.id))
  for(const t of obj.tasks)for(const sub of t.subs){
   if(!sub.taskId)continue
   if(!ids.has(sub.taskId)||owners.has(sub.taskId))throw Error()
   owners.set(sub.taskId,t.id)
   for(let id=t.id;id;id=owners.get(id))if(id===sub.taskId)throw Error()
  }
  if(obj.peerLinks!==undefined){
   if(!Array.isArray(obj.peerLinks))throw Error()
   const seen=new Set()
   for(const pair of obj.peerLinks){
    if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||!pair.every(id=>ids.has(id)))throw Error()
    const key=[...pair].sort().join(':')
    if(seen.has(key))throw Error()
    seen.add(key)
   }
   if(sameLevelLinks(obj.tasks,obj.peerLinks).length!==obj.peerLinks.length)throw Error()
  }
  }
  if(legacy){
   const imported={id:uid(),name:uniqueName('导入的任务'),content:parsed}
   if(JSON.stringify(workspace).length+JSON.stringify(imported).length+64>2450000)throw Error()
   confirmAction('导入旧版备份','将原有任务导入独立的 Dashboard，当前工作空间内的任务都会保留。',()=>{
    workspace.dashboards.push(imported);activate(imported,true)
   })
  }else{
   confirmAction('导入备份','将使用备份中的 '+incoming.dashboards.length+' 个 Dashboard 替换整个工作空间，已有分享链接和成员授权将失效。建议先导出当前数据。',()=>{
    // Never publish a restored document at an older dashboard's shared URL.
    for(const board of incoming.dashboards){
     const selected=board.id===incoming.current
     board.id=uid()
     if(selected)incoming.current=board.id
    }
    loadWorkspace(incoming);activate(current,true)
   })
  }
 }catch{fail('请使用有效的 Q Workspace 备份文件')}
}
function move(t,to,target,after=false){
 if(scope==='archive'&&!moveGroups(t).includes(to))return toast('归档分组不会改变任务的完成状态，请选择自定义分组')
 if(sort==='urgent'&&target){
  if(taskGroup(t)===to)return toast('请先切换为手动排序，再调整组内顺序')
  target=null
 }
 backup()
 if(scope==='archive'){
  if(customGroup(to))t.archiveGroupId=customGroup(to).id
  else delete t.archiveGroupId
 }else{
  if(t.status!==to&&to===2&&data.auto)t.archived=true
  t.status=groupStatus(to)
  if(customGroup(to))t.groupId=customGroup(to).id
  else delete t.groupId
 }
 if(target&&target!==t){
  data.tasks.splice(data.tasks.indexOf(t),1);data.tasks.splice(data.tasks.indexOf(target)+(after?1:0),0,t)
  sort='manual'
 }
 commit(t.archived&&scope!=='archive'?'已归档':('已移入「'+groupName(to)+'」'),true)
}
// A linked checklist row references the original record; only root tasks get cards.
function parentOf(id){return data.tasks.find(t=>t.subs.some(s=>s.taskId===id))}
function taskRow(task){return {taskId:task.id,name:task.title,due:task.due,dueTime:task.dueTime||'',done:task.status===2}}
function updateLinked(s){
 const child=get(s.taskId)
 if(!child)return
 child.title=s.name
 if(!deadlineLocked(child))assignDeadline(child,s)
 child.status=s.done?2:1
}
function detach(task){
 const parent=parentOf(task.id)
 if(!parent)return
 const remaining=parent.subs.filter(s=>s.taskId!==task.id)
 const applyMove=planPeerMove(parent,remaining)
 if(!applyMove)return
 backup()
 applyMove()
 parent.subs=remaining
 task.archived=false
 commit('已恢复为独立任务',true)
}
const normal=x=>x.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
function candidates(parent,term,skip){
 const excluded=new Set(parent.subs.filter(s=>s!==skip).map(s=>normal(s.name)))
 const linked=new Set(data.tasks.flatMap(t=>t.subs.map(s=>s.taskId)))
 for(const row of parent.subs)if(row.taskId)linked.add(row.taskId)
 for(let p=parent;p;p=draftOwners.get(p)||parentOf(p.id))linked.add(p.id)
 const tokens=term.split(' ')
 return data.tasks.filter(t=>!t.archived&&!linked.has(t.id)&&!excluded.has(normal(t.title)))
  .map(t=>({t,text:normal(t.title)}))
  .filter(x=>tokens.every(token=>x.text.includes(token)))
  .sort((a,b)=>Number(b.text===term)-Number(a.text===term)||Number(b.text.startsWith(term))-Number(a.text.startsWith(term))||Number(b.t.project===parent.project)-Number(a.t.project===parent.project))
  .map(x=>x.t)
}
function marked(title,term){
 const parts=title.split(new RegExp('('+term.split(' ').map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','ig'))
 return parts.map((part,i)=>i%2?'<mark>'+esc(part)+'</mark>':esc(part)).join('')
}
function picker(input,container,parent,pick,skip=null){
 const menu=document.createElement('div')
 menu.className='suggestions';menu.hidden=true;menu.id='choices-'+uid()
 menu.setAttribute('role','listbox');menu.setAttribute('aria-label','匹配任务')
 container.after(menu)
 input.setAttribute('role','combobox');input.setAttribute('aria-controls',menu.id)
 input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-expanded','false')
 let selected=-1,items=[],composing=false
 const hide=()=>{menu.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')}
 const set=i=>{
  selected=i
  const opts=menu.querySelectorAll('[role=option]')
  opts.forEach((o,k)=>o.setAttribute('aria-selected',k===i))
  if(opts[i]){
   input.setAttribute('aria-activedescendant',opts[i].id)
   if(opts[i].offsetTop<menu.scrollTop||opts[i].offsetTop+opts[i].offsetHeight>menu.scrollTop+menu.clientHeight)
    menu.scrollTop=Math.max(0,opts[i].offsetTop-42)
  }
 }
 function refresh(){
  const term=normal(input.value)
  if(!term){items=[];selected=-1;hide();return}
  const matches=candidates(parent,term,skip)
  const duplicate=parent.subs.some(s=>s!==skip&&normal(s.name)===term)
  items=[...matches]
  if(!duplicate&&!matches.some(t=>normal(t.title)===term))items.push(null)
  menu.innerHTML=`<div class="suggestTitle">${duplicate?'已在子任务中':matches.length?'选择已有任务，移入此清单':'没有匹配的已有任务'}</div>`+
   items.map((t,i)=>`<button type="button" role="option" id="${menu.id}-${i}" data-idx="${i}" tabindex="-1">${t?
   `${status(taskGroup(t),t)}<span class="grow">${marked(t.title,term)}<small>${esc(proj(t.project).name)} · ${esc(groupName(taskGroup(t),t))}${t.due?' · '+dateText(t.due):''}</small></span>${I('Link2')}`:
   `${I('Plus')}<span class="grow">新建「${esc(input.value.trim())}」</span>`}</button>`).join('')
  menu.hidden=false;menu.scrollTop=0
  input.setAttribute('aria-expanded','true')
  set(items.length?0:-1)
  if(menu.getBoundingClientRect().top>innerHeight-138)input.scrollIntoView({block:'center'})
 }
 function choose(i=selected){
  if(composing||i<0||i>=items.length||!input.value.trim())return
  const match=items[i]
  hide()
  pick(match?taskRow(match):{name:input.value.trim(),due:'',done:false})
 }
 input.addEventListener('compositionstart',()=>composing=true)
 input.addEventListener('compositionend',()=>{composing=false;refresh()})
 input.addEventListener('input',refresh)
 input.addEventListener('focus',refresh)
 input.addEventListener('blur',e=>{
  if(menu.contains(e.relatedTarget))return
  // Keep dialog buttons in place until the pending click has fired.
  if(skip && e.relatedTarget?.closest('button')){
   e.relatedTarget.addEventListener('click',hide,{once:true})
  }else hide()
 })
 input.addEventListener('keydown',e=>{
  if(composing||e.isComposing||e.keyCode===229)return
  if(e.key==='Escape'&&!menu.hidden){e.preventDefault();e.stopPropagation();hide();return}
  if(e.key==='Enter'&&!menu.hidden){e.preventDefault();choose();return}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault()
  if(menu.hidden){refresh();return}
  if(items.length)set((selected+(e.key==='ArrowDown'?1:-1)+items.length)%items.length)
 })
 menu.onmousedown=e=>e.preventDefault()
 menu.onclick=e=>{
  const opt=e.target.closest('[data-idx]')
  e.stopPropagation()
  if(opt)choose(+opt.dataset.idx)
 }
 return ()=>choose()
}
function newSub(el,t){
 const root=el.closest('.sublist')
 el.outerHTML=`<form class="entry row"><input maxlength="150" placeholder="搜索已有任务或新建" aria-label="新增子任务" autocomplete="off" required><button aria-label="确认添加">${I('Check')}</button>${btn('cancelLine','取消','X')}</form>`
 const f=root.querySelector('.entry'),input=f.querySelector('input')
 const submit=picker(input,f,t,row=>{
  const applyMove=planPeerMove(t,[...t.subs,row])
  if(!applyMove)return
  backup();applyMove();t.subs.push(row);t.open=true
  commit(row.taskId?'已移入子任务清单':'已添加子任务',true)
  $(' [data-a="addsub:'+t.id+'"]')?.focus({preventScroll:true})
 })
 input.focus()
 f.onsubmit=e=>{e.preventDefault();submit()}
}
function addDraftLine(){
 const s={name:'',done:false,due:''}
 draft.subs.push(s)
 refreshDraftDeadline()
 $('#lines').insertAdjacentHTML('beforeend',line(s))
 const row=$('#lines .sub:last-child'),input=row.querySelector('input[type=text]')
 input.placeholder='搜索或新建子任务'
 input.autocomplete='off'
 picker(input,row,draft,choice=>{
  if(choice.taskId)Object.assign(s,choice)
  else s.name=choice.name
  row.nextElementSibling.remove()
  refreshDraftDeadline()
  row.outerHTML=line(s)
  draft.open=true
 },s)
 input.focus()
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-a]'),cardEl=e.target.closest('.card')
 if(!el){closeMenu();if(cardEl&&!e.target.closest('.sublist'))showTask(get(cardEl.dataset.id));return}
 if(el.dataset.a==='account'&&el.getAttribute('aria-expanded')==='true')return closeMenu()
 const [a,id,j]=el.dataset.a.split(':'),t=get(id)
 closeMenu()
 if(a==='account')return accountMenu(el)
 if(teamRef&&a==='workspace'){location.href='/';return}
 if(teamRef&&['example','dashboard','share','deleteBoard','copyTask','moveTask','settings','import'].includes(a))return
 if(teamRole==='viewer'&&!['close','view','month','search','panel','scope','filter','sort','setfilter','setsort','expand','expandAll','openLane','shutLane','edit','sub','editAccount'].includes(a))return
 if(!asideVisible()&&a!=='panel'&&a!=='boardMenu'){drawer=false;app.classList.remove('drawer')}
 switch(a){
 case 'example':return confirmAction('载入示例','将添加一个独立的示例 Dashboard，保留你的任务。',()=>{
  const board={id:uid(),name:uniqueName('示例任务'),content:sample()}
  workspace.dashboards.push(board);activate(board,true)
 })
 case 'members':if(hosted)return members(id);return
 case 'boardMenu':
  menu(el,[...(hosted?[['members:'+id,'成员权限','Users']]:[]),['share:'+id,'分享看板','Share'],['dashboard:'+id,'重命名','Pencil'],null,['deleteBoard:'+id,'删除 Dashboard','Trash2']])
  pop.querySelector('button').focus({preventScroll:true})
  return
 case 'share':return shareDashboard(id)
 case 'deleteBoard':return confirmBoardDeletion(id)
 case 'workspace':return workspaceHome()
 case 'dashboard':return editDashboard(workspace.dashboards.find(b=>b.id===id))
 case 'switch':{
  const board=workspace.dashboards.find(b=>b.id===id)
  if(board){activate(board);commit();window.scrollTo(0,0)}
  return
 }
 case 'panel':if(asideVisible())compact=!compact;else drawer=!drawer;break
 case 'scope':mobileLane=0;scope=id;filter='all';if(id==='today')view=0;window.scrollTo(0,0);break
 case 'search':search();return
 case 'project':editProject(proj(id));return
 case 'deleteProject':return confirmProjectDeletion(proj(id))
 case 'settings':settings();return
 case 'export':download();return
 case 'import':$('#import').click();return
 case 'editAccount':if(document.body.dataset.selfHosted==='true')editAccount(id);return
 case 'close':dlg.close();return
 case 'view':view=+id;break
 case 'month':if(+id)month.setMonth(month.getMonth()+ +id);else{month=new Date();month.setDate(1)}break
 case 'filter':case 'sort':return menu(el,Object.entries(a==='filter'?filters:sorts).filter(([k])=>scope!=='today'||k!=='empty').map(([k,v])=>['set'+a+':'+k,v,null,(a==='filter'?filter:sort)===k]))
 case 'setfilter':filter=id;break
 case 'setsort':sort=id;break
 case 'parseDoc':return documentImport()
 case 'new':showTask(null,+id,j);return
 case 'edit':showTask(t);return
 case 'expand':t.open=!t.open;break
 case 'expandAll':{const ar=results(),open=!ar.some(t=>t.open);ar.forEach(t=>t.open=open&&t.subs.length>0);break}
 case 'newGroup':return editGroup()
 case 'renameGroup':return editGroup(+id)
 case 'deleteGroup':return removeGroup(+id)
 case 'lane':return menu(el,+id>=3?[['renameGroup:'+id,'重命名分组','Pencil'],['deleteGroup:'+id,'删除分组','Trash2']]:[['archiveLane','归档本组任务','Archive']])
 case 'openLane':case 'shutLane':results().filter(t=>laneFor(t)===+id).forEach(t=>t.open=a==='openLane'&&t.subs.length>0);break
 case 'archiveLane':{let ar=results().filter(t=>t.status===2);return confirmAction('归档已完成任务','将当前视图中的 '+ar.length+' 个已完成任务移入归档？',()=>ar.forEach(t=>t.archived=true))}
 case 'more':return menu(el,[['edit:'+id,'编辑详情','Pencil'],...(teamRef?[]:[['moveTask:'+id,'移动到其他 Dashboard','ArrowRight'],['copyTask:'+id,'复制到其他 Dashboard','Copy']]),null,['','移至分组'],...moveGroups(t).map(i=>['move:'+id+':'+i,groupName(i),i,taskGroup(t)===i]),null,['archive:'+id,t.archived?'取消归档':'归档任务',t.archived?'ArchiveRestore':'Archive'],['delete:'+id,'删除任务','Trash2']])
 case 'moveTask':return chooseDashboard(t,true)
 case 'moveTo':return transferTask(t,j)
 case 'copyTask':return chooseDashboard(t)
 case 'copyTo':return copyToDashboard(t,j)
 case 'move':return move(t,+j)
 case 'archive':backup();t.archived=!t.archived;return commit(t.archived?'已归档':'已恢复任务',true)
 case 'delete':return confirmTaskDeletion(t)
 case 'detach':return detach(t)
 case 'check':{
  backup();t.subs[j].done=!t.subs[j].done;updateLinked(t.subs[j])
  commit(completed(t)===t.subs.length?'子任务已全部完成，分组保持不变':scope==='today'&&!inScope(t)?'已更新子任务':'',true)
  $('[data-a="check:'+id+':'+j+'"]')?.focus({preventScroll:true});return
 }
 case 'addsub':return newSub(el,t)
 case 'cancelLine':break
 case 'sub':return editSub(t,+j)
 case 'peerToggle':case 'peerOpen':case 'peerRemove':return dlg.querySelector('form').peerAction(a,id)
 case 'upTask':return dlg.querySelector('form').openDetail('parent')
 case 'openLine':return dlg.querySelector('form').openDetail($$('#lines .sub').indexOf(el.closest('.sub')))
 case 'pickDate':return pickDate(el)
 case 'newLine':return addDraftLine()
 case 'removeLine':{let r=el.closest('.sub'),index=$$('#lines .sub').indexOf(r)
  const item=draft.subs[index]
  const name=item.name.trim()||'未命名子任务'
  const remove=keep=>{
   if(keep)dlg.querySelector('form').keepChildren.add(item.taskId)
   draft.subs.splice(index,1)
   if(r.nextElementSibling?.matches('.suggestions'))r.nextElementSibling.remove()
   r.remove()
   refreshDraftDeadline()
  }
  const child=item.nested&&get(item.taskId)
  if(child?.subs.length)return confirmTaskDeletion(child,remove)
  const prompt=item.taskId&&!item.nested
   ?'确认解除「'+name+'」的关联？保存后该任务将回到看板。'
   :'确认删除子任务「'+name+'」？保存后生效。'
  if(confirm(prompt))remove(false)
  return}
 case 'upload':$('#picture').click();return
 case 'removeImage':
  if(confirm('确定删除这张参考图吗？')){
   draft.images.splice(+id,1)
   drawAssets()
  }
  return
 case 'undo':if(restore){loadWorkspace(JSON.parse(restore));if(!proj(scope)&&!scopes[scope])scope='all';restore=null;commit('已撤销')}return
 default:return
 }
 save();render()
})
const asideVisible=()=>matchMedia('(min-width:1021px)').matches
let hold,dragLabel,navTimer
function clearDrop(){
 $$('.over,.before,.after,.dropBoard').forEach(el=>el.classList.remove('over','before','after','dropBoard'))
}
function stopDrag(){
 clearTimeout(hold?.timer)
 hold=null
 if(!drag)return
 drag=''
 clearInterval(navTimer)
 clearDrop()
 $('.dragging')?.classList.remove('dragging')
 app.classList.remove('dragReveal','dragBoards','dragEdge')
 dragLabel?.remove()
 dragLabel=null
}
function beginDrag(card){
 clearPeerHighlight()
 closeMenu()
 drag=card.dataset.id
 card.classList.add('dragging')
 if(workspace.dashboards.length>1){
  app.classList.add('dragBoards')
  if(!$('aside').offsetWidth&&!hold)app.classList.add('dragEdge')
 }
}
function boardTarget(el){
 const row=el?.closest('.dashboardRow')
 if(row&&row.dataset.board!==current.id)return row
}
function pointAtBoard(el,x,y){
 clearDrop()
 clearInterval(navTimer)
 if(workspace.dashboards.length<2)return
 const aside=$('aside')
 if(x<48&&!aside.offsetWidth){
  app.classList.add('dragReveal')
  el=document.elementFromPoint(x,y)
 }
 const row=boardTarget(el)
 row?.classList.add('dropBoard')
 if(el?.closest('aside')){
  const nav=$('.navscroll'),box=nav.getBoundingClientRect()
  const dy=y<box.top+25?-10:y>box.bottom-25?10:0
  if(dy)navTimer=setInterval(()=>{
   const old=nav.scrollTop
   nav.scrollTop+=dy
   if(old===nav.scrollTop)return clearInterval(navTimer)
   clearDrop()
   boardTarget(document.elementFromPoint(x,y))?.classList.add('dropBoard')
  },35)
 }
 return row
}
function dropOnBoard(row){
 const task=get(drag)
 stopDrag()
 if(row&&task)transferTask(task,row.dataset.board)
}
app.ondragstart=e=>{
 const c=e.target.closest('.card')
 if(hold||!c||e.target.closest('input,.sublist')||scope==='today'&&workspace.dashboards.length<2)return e.preventDefault()
 beginDrag(c)
 e.dataTransfer.setData('text/plain',drag)
 e.dataTransfer.effectAllowed='move'
 e.dataTransfer.setDragImage?.(c.querySelector('.cardHeading'),12,12)
}
document.addEventListener('dragover',e=>{
 if(!drag||hold)return
 const row=pointAtBoard(e.target,e.clientX,e.clientY)
 const lane=scope!=='today'&&e.target.closest('.lane')
 if(!row&&!lane)return
 if(lane&&scope==='archive'&&+lane.dataset.index<3&&+lane.dataset.index!==archiveDefault(get(drag)))return
 e.preventDefault()
 e.dataTransfer.dropEffect='move'
 if(row)return
 lane.classList.add('over')
 const c=e.target.closest('.card')
 if(sort!=='urgent'&&c&&c.dataset.id!==drag)c.classList.add(e.clientY<c.getBoundingClientRect().top+c.offsetHeight/2?'before':'after')
})
app.ondrop=e=>{
 if(!drag||hold)return
 e.preventDefault()
 const row=boardTarget(e.target)
 if(row)return dropOnBoard(row)
 const lane=e.target.closest('.lane')
 if(!lane||scope==='today')return stopDrag()
 const c=e.target.closest('.card'),target=get(c?.dataset.id),t=get(drag),after=c?.classList.contains('after'),s=+lane.dataset.index
 stopDrag()
 if(t===target)return
 if(taskGroup(t)===s&&!target){
  const last=results().filter(k=>taskGroup(k)===s).at(-1)
  if(t!==last)move(t,s,last,true)
 }else move(t,s,target,after)
}
document.ondragend=stopDrag
window.addEventListener('blur',stopDrag)
// A quick swipe still scrolls. Only capture touch movement after a long press.
app.addEventListener('touchstart',e=>{
 if(e.touches.length!==1)return stopDrag()
 const card=e.target.closest('.card')
 if(!card||drag||workspace.dashboards.length<2||e.target.closest('.sublist,.more,.meta,input'))return
 const {clientX:x,clientY:y}=e.touches[0]
 hold={x,y,timer:setTimeout(()=>{
  if(!card.isConnected||dlg.open)return stopDrag()
  beginDrag(card)
  dragLabel=document.createElement('div')
  dragLabel.className='laneGhost'
  document.body.append(dragLabel)
  touchLabel(x,y)
 },400)}
},{passive:true})
function touchLabel(x,y,row){
 dragLabel.textContent=row?'移至「'+row.querySelector('.clip').textContent+'」':$('aside').offsetWidth?'拖到其他 Dashboard':'← 拖到左侧打开看板列表'
 dragLabel.style.left=Math.max(6,Math.min(innerWidth-dragLabel.offsetWidth-6,x-dragLabel.offsetWidth/2))+'px'
 dragLabel.style.top=(y<85?y+32:y-75)+'px'
}
app.addEventListener('touchmove',e=>{
 if(!hold)return
 const {clientX:x,clientY:y}=e.touches[0]
 if(!drag){
  if(Math.hypot(x-hold.x,y-hold.y)>8)stopDrag()
  return
 }
 e.preventDefault()
 touchLabel(x,y,pointAtBoard(document.elementFromPoint(x,y),x,y))
},{passive:false})
app.addEventListener('touchend',e=>{
 if(!hold)return
 if(!drag)return stopDrag()
 e.preventDefault()
 const {clientX:x,clientY:y}=e.changedTouches[0]
 dropOnBoard(boardTarget(document.elementFromPoint(x,y)))
},{passive:false})
app.addEventListener('touchcancel',stopDrag)
document.addEventListener('keydown',e=>{
 if(!workspace)return
 if(e.key==='Escape'){if(hold)stopDrag();closeMenu();if(e.target.closest('.entry')){render();return}if(drawer){drawer=false;render()}}
 if(dlg.open||e.target.matches('input,textarea,select'))return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search()}
 if(e.key==='n'&&!e.ctrlKey&&!e.metaKey&&scope!=='archive')showTask()
})
window.addEventListener('resize',closeMenu)
window.addEventListener('scroll',closeMenu)
app.addEventListener('scroll',closeMenu,true)

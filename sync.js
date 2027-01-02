// Write one document at a time and never replace a newer cloud revision.
const team=typeof teamRef==='string'&&teamRef
const endpoint='/api/workspace'+(team?'?team='+encodeURIComponent(team):'')
let revision,base,pending=null,writing=false,reading=false,problem='',generation=0
const bar=document.createElement('div')
bar.id='syncBar'
bar.setAttribute('role','status')
document.body.append(bar)
let shareFailed=false
function syncLabel(saved=false){
 if(problem)return I('AlertCircle')+'同步暂停'
 if(writing||pending!==null)return I('CloudCheck')+'正在保存…'
 const label=I('CloudCheck')+'已经更新至云端'
 return saved?`<span class="row syncSuccess">${label}</span>`:label
}
function paintSync(saved=false){
 const label=$('.saved')
 if(label)label.innerHTML=syncLabel(saved)
 bar.innerHTML=problem?`<span>${esc(problem)}</span>
 <button type="button" data-a="export">导出当前备份</button>
 <button type="button" id="recover">${problem===conflict?'载入云端版本':'重试'}</button>`:''
 if(!problem&&shareFailed){
  bar.innerHTML='<span>工作空间已保存，分享页可能仍显示旧内容。</span><button type="button" id="retryShare">重试同步分享页</button>'
  $('#retryShare').onclick=async e=>{
   e.target.disabled=true
   try{
    const res=await fetch('/api/share',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'retry'}),signal:AbortSignal.timeout(18000)})
    if(res.ok)shareFailed=false
   }catch{}finally{paintSync()}
  }
 }
 if(problem)$('#recover').onclick=()=>{
  if(problem===conflict){
   if(!confirm('载入云端版本会放弃本页未同步的改动。请先导出当前备份。确定继续？'))return
   pending=null;problem='';location.reload()
  }else if(pending!==null)flush()
  else refresh()
 }
}
const conflict=team?'该看板有新改动，请先导出未同步的修改，再载入最新版本。':'另一台设备已更新，当前改动尚未上传。'
function save(){
 if(team&&teamRole==='viewer')return
 const raw=JSON.stringify(workspace)
 if(raw===(pending??base))return
 pending=raw
 generation++
 if(problem!==conflict)flush()
}
async function flush(){
 if(writing||pending===null||problem===conflict)return
 writing=true;problem='';paintSync()
 try{
  while(pending!==null){
   const body=pending
   const res=await fetch(endpoint,{method:'PUT',body,headers:{'Content-Type':'application/json','X-Workspace-Version':revision},signal:AbortSignal.timeout(25000)})
   if(team&&res.status===403){problem='权限已变更，无法保存。请先导出未同步的修改，再返回工作空间。';break}
   if(res.status===409){problem=conflict;break}
   if(res.status===413){problem='工作空间过大，请减少参考图后重试。';break}
   if(!res.ok)throw Error()
   const result=await res.json()
   if(!result.version)throw Error()
   revision=result.version;base=body
   shareFailed=result.shared===false
   if(pending===body)pending=null
  }
 }catch{problem='改动暂未保存到云端，请保持本页打开。'}
 finally{writing=false;paintSync(!problem&&pending===null)}
}
const available=()=>!dlg.open&&!drag&&!$('.resizing,.sortingLanes,.sortingSidebar')&&!$('.entry')&&!$('.menu')&&!writing&&pending===null
async function refresh(){
 if(reading||!available())return
 reading=true
 const started=generation
 try{
  const res=await fetch(endpoint,{cache:'no-store',headers:revision?{'X-Workspace-Version':revision}:{},signal:AbortSignal.timeout(18000)})
  if(started!==generation||!available())return
  if(res.status===401&&!workspace){
   app.innerHTML='<div class="waiting"><tm-theme></tm-theme><a class="primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">登录 TASKMAN</a></div>'
   return
  }
  if(team&&(res.status===403||res.status===401)){
   workspace=null;current=null;data=null;problem=''
   app.innerHTML='<div class="waiting"><tm-theme></tm-theme>登录已过期或无权访问该看板。<a class="primary" href="/">返回我的工作空间</a></div>'
   return
  }
  if(res.status===304){problem='';return}
  if(!res.ok)throw Error()
  const incoming=await res.json(),next=res.headers.get('X-Workspace-Version')
  if(!next)throw Error()
  if(started!==generation||!available())return
  if(incoming===null&&workspace){problem=conflict;return}
  if(team){
   teamRole=res.headers.get('X-Board-Role')
   teamOwner=res.headers.get('X-Board-Owner')
   if(!['viewer','editor','manager'].includes(teamRole))throw Error()
  }
  const value=incoming??wrapDashboard({...sample(),tasks:[]})
  loadWorkspace(value,current?.id??value.current)
  if(!proj(scope)&&!scopes[scope])scope='all'
  base=JSON.stringify(workspace);revision=next;problem='';restore=null;msg.className=''
  render()
 }catch{
  if(!workspace){
   app.innerHTML='<div class="waiting"><tm-theme></tm-theme>无法读取云端工作空间，请检查网络和登录状态。<button class="primary" id="retry">重新加载</button></div>'
   $('#retry').onclick=()=>location.reload()
  }else if(started===generation)problem='暂时无法连接云端。'
 }finally{reading=false;paintSync()}
}
if(typeof hosted!=='undefined'&&hosted)refreshShared()
function resume(){if(typeof hosted!=='undefined'&&hosted)refreshShared();if(pending!==null)flush();else refresh()}
window.addEventListener('online',resume)
window.addEventListener('beforeunload',e=>{if(pending!==null){e.preventDefault();e.returnValue=true}})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()})
setInterval(()=>{if(!document.hidden&&workspace&&problem!==conflict)resume()},30000)
app.innerHTML='<div class="waiting"><tm-theme></tm-theme>正在载入工作空间…</div>'
refresh()

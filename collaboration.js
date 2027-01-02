// Private collaboration is separate from bearer-link sharing.
const roles={viewer:'浏览',editor:'编辑',manager:'管理',owner:'所有者'}
const permissionURL='/api/collaboration'
function sharedNav(){
 return sharedBoards.map(b=>`<a href="/?team=${encodeURIComponent(b.ref)}" class="nav sharedNav ${b.ref===teamRef?'on':''}" title="${esc(b.title)} · ${esc(b.owner)}">
  ${I('Users')}<span class="grow clip">${esc(b.title)}<small class="clip">${esc(b.owner)}</small></span><small>${roles[b.role]}</small></a>`).join('')
}
async function refreshShared(){
 try{
  const res=await fetch(permissionURL,{cache:'no-store',signal:AbortSignal.timeout(10000)})
  if(!res.ok)return
  sharedBoards=(await res.json()).boards
  const list=$('#sharedBoards')
  if(list){
   list.innerHTML=sharedNav()
   list.parentElement.hidden=!sharedBoards.length
  }
  if(teamRef&&workspace&&sharedBoards.find(b=>b.ref===teamRef)?.role!==teamRole&&!writing&&pending===null)location.reload()
 }catch{}
}
async function members(id){
 const target=teamRef?{ref:teamRef}:{id}
 if(writing||pending!==null||problem)return toast('请等待云端同步完成后再设置权限。')
 if(!teamRef&&revision==='empty'){
  pending=JSON.stringify(workspace)
  await flush()
  if(pending!==null)return
 }
 modal('成员权限','<div class="permissions" aria-live="polite">正在读取成员…</div>')
 const panel=dlg.querySelector('.permissions')
 let state,busy=false
 const canChange=m=>state.role==='owner'||m.role!=='manager'
 const choose=(role,label)=>`<select class="field" aria-label="${esc(label)}">${options(['viewer','editor',...(state.role==='owner'?['manager']:[])].map(k=>[k,roles[k]]),role)}</select>`
 function draw(){
  panel.innerHTML=`<div class="sharedName row">${I('LayoutDashboard')}<strong class="clip">${esc(state.title)}</strong></div>
   <p>浏览可查看全部任务、备注、图片和归档。编辑可增删和修改内容。管理还可授权浏览和编辑。仅所有者可授予管理权限、删除看板或开启公开链接。</p>
   ${state.candidates.length?`<div class="row accessAdd">
    <select class="field grow accountChoice" aria-label="选择账号" required>
     <option value="" selected disabled>选择账号</option>
     ${state.candidates.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('')}
    </select>
    ${choose('viewer','新增成员权限')}<button type="submit" class="primary" disabled>添加</button></div>`:'<p class="accessAdd">暂无可添加的账号</p>'}
   <div class="accessRow row"><b class="grow clip">${esc(state.owner)}</b><small>所有者</small></div>
   ${state.members.map(m=>`<div class="accessRow row" data-member="${esc(m.member)}"><span class="grow clip">${esc(m.member)}</span>
    ${canChange(m)?choose(m.role,m.member+' 的权限')+btn('removeMember','移除 '+m.member,'Trash2','icon danger'):'<small>管理</small>'}</div>`).join('')}
   ${!state.members.length?'<p>还没有协作成员。公开链接可在「分享」中单独管理。</p>':''}`
  const picker=panel.querySelector('.accountChoice')
  if(picker)picker.onchange=()=>{panel.querySelector('.accessAdd button').disabled=!picker.value}
  panel.closest('form').onsubmit=e=>{
   e.preventDefault()
   const name=picker?.value
   if(!name||!state.candidates.includes(name))return
   const role=panel.querySelector('.accessAdd select:not(.accountChoice)').value
   if(confirm('授予「'+name+'」对「'+state.title+'」的'+roles[role]+'权限？'))request(name,role)
  }
  for(const row of panel.querySelectorAll('[data-member]')){
   const name=row.dataset.member,select=row.querySelector('select')
   if(!select)continue
   select.onchange=()=>{
    if(confirm('将「'+name+'」的权限改为'+roles[select.value]+'？'))request(name,select.value)
    else draw()
   }
   row.querySelector('button').onclick=()=>{
    if(confirm('移除「'+name+'」对该看板的访问权限？'))request(name,'remove')
   }
  }
 }
 async function request(member,role){
  if(busy)return
  busy=true
  panel.inert=true
  $('#error').textContent=''
  try{
   const body=member?{...target,action:'set',member,role,key:state.key,revision:state.revision}:{...target,action:'list'}
   const res=await fetch(permissionURL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
   if(!res.ok)throw Error(({401:'请重新登录。',403:'没有管理权限，请重新打开看板。',404:'账号已停用或不存在，请重新打开成员权限。',409:'成员或看板已变化，请关闭后重新打开。',429:'操作太频繁，请稍后重试。'})[res.status]||'无法保存，请重新选择账号。')
   state=await res.json()
   if(panel.isConnected&&dlg.open)draw()
  }catch(e){
   if(!panel.isConnected||!dlg.open)return
   if(!state)panel.textContent='无法读取成员列表'
   else if(member&&state.members.some(m=>m.member===member))draw()
   fail(e.name==='Error'?e.message:'网络异常，请重新打开确认权限。')
  }finally{busy=false;panel.inert=false}
 }
 await request()
}
function viewTask(t){
 if(!t)return
 const note=noteContent(t).map(op=>typeof op.insert==='string'?esc(op.insert):`<img class="asset" src="${esc(op.insert.image)}" alt="备注图片">`).join('')
 modal(t.title,`<div class="row">${I('Eye')}仅浏览 · ${esc(proj(t.project)?.name)}<span class="grow"></span>${esc(fullDate(t.due)||'Pending')}</div>
  ${t.subs.map((s,i)=>`<button type="button" class="accessRow row" data-a="sub:${t.id}:${i}">${I(s.done?'CircleCheck':'Circle')}<span class="grow">${esc(s.name)}</span><small>${esc(fullDate(s.due))}</small></button>`).join('')}
  <p class="viewNote">${note}</p>${t.images.filter(inlineData).map(src=>`<img class="asset" src="${esc(src)}" alt="任务参考图">`).join('')}`)
}
function sharedControls(){
 for(const el of app.querySelectorAll('[data-a="dashboard"],.startCloud,[data-a="settings"],.boardMenu'))el.remove()
 if(teamRole!=='viewer')return
 for(const el of app.querySelectorAll('[data-a^="new:"],[data-a="newGroup"],[data-a^="more:"],[data-a^="project"],[data-a^="addsub:"],[data-a="parseDoc"],.resizeLane'))el.remove()
 for(const el of app.querySelectorAll('[data-a^="check:"],.laneMenu'))el.disabled=true
 for(const el of app.querySelectorAll('[data-sort-kind]'))el.removeAttribute('data-sort-kind')
 for(const el of app.querySelectorAll('.laneGrip')){el.classList.remove('laneGrip');el.removeAttribute('title');el.removeAttribute('aria-label')}
 for(const el of app.querySelectorAll('[draggable]'))el.draggable=false
}

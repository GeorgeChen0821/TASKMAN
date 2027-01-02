// Share state does not live in the workspace, undo buffer or backup.
function shareDashboard(id){
 const board=workspace.dashboards.find(b=>b.id===id)
 if(!board)return
 modal('分享看板',`<div class="sharedName row">${I('LayoutDashboard')}<strong class="clip">${esc(board.name)}</strong></div>
 ${hosted?`<button type="button" class="soft memberEntry" data-a="members:${id}">${I('Users')}成员权限 · 需登录</button><h3>公开只读链接</h3>`:''}
 <p>获得链接的任何人都能免登录浏览整个看板，包括后续更新。仅显示任务和子任务的名称、进度与截止日期，不含备注、图片和归档内容。</p>
 <div id="sharePanel" aria-live="polite"></div>`)
 const panel=$('#sharePanel')
 const action=(label,fn,cls='soft',icon='')=>{
  const button=document.createElement('button')
  button.type='button';button.className=cls
  button.innerHTML=(icon?I(icon):'')+esc(label)
  button.onclick=fn
  return button
 }
 function show(result,message=''){
  panel.innerHTML='<div class="shareState row">'+I('Eye')+'<span></span></div>'
  const label=panel.querySelector('span')
  if(result.stopping){
   label.textContent='尚未确认链接已停用'
   panel.append(action('重试停止分享',()=>request('stop'),'soft danger'))
   return
  }
  if(!result.url){
   label.textContent=message||'未开启分享'
   panel.append(action('生成只读链接',()=>request('start'),'primary','Link2'))
   return
  }
  label.textContent=result.unconfirmed?'分享页尚未同步，请刷新后再复制':message||'分享中 · 仅可查看'
  if(!result.unconfirmed){
   const field=document.createElement('input')
   field.readOnly=true;field.value=result.url;field.className='field'
   field.setAttribute('aria-label','只读链接')
   field.onclick=()=>field.select()
   const group=document.createElement('div')
   group.className='row shareCopy'
   const copy=action('复制链接',async()=>{
    try{
     await navigator.clipboard.writeText(result.url)
     copy.innerHTML=I('Check')+'已复制'
    }catch{
     field.focus();field.select();field.setSelectionRange(0,field.value.length)
     label.textContent='链接已选中，请手动复制'
    }
   },'primary','Copy')
   group.append(field,copy);panel.append(group)
  }
  const ops=document.createElement('div')
  ops.className='row shareOps'
  if(!result.unconfirmed){
   const preview=document.createElement('a')
   preview.href=result.url;preview.target='_blank';preview.rel='noopener noreferrer'
   preview.innerHTML=I('ExternalLink')+'预览'
   ops.append(preview)
  }
  ops.append(action('刷新分享页',()=>request('refresh'),'action'))
  ops.append(action('停止分享',()=>{
   if(confirm('停止分享后，旧链接将失效。确定停止分享「'+board.name+'」吗？'))request('stop')
  },'action danger'))
  panel.append(ops)
 }
 async function request(actionName){
  panel.textContent=({get:'正在获取分享状态…',start:'正在生成链接…',refresh:'正在同步看板…',stop:'正在停止分享…'})[actionName]
  try{
   if(actionName==='get'&&revision==='empty'&&!pending&&!writing)return show({})
   if(actionName==='start'&&revision==='empty'&&!pending&&!writing){
    base=null;save()
   }
   if(actionName!=='stop'){
    for(let i=0;writing&&i<120;i++)await new Promise(resolve=>setTimeout(resolve,100))
    if(writing||pending!==null||problem)throw Error('sync')
   }
   const res=await fetch('/api/share',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:actionName,id,version:revision}),signal:AbortSignal.timeout(18000)})
   if(res.status===409||res.status===404)throw Error('revision')
   if(!res.ok)throw Error()
   const result=await res.json()
   show(result,actionName==='stop'?'已停止分享，旧链接已失效':actionName==='refresh'&&result.url?'已更新 · 仅可查看':'')
  }catch(err){
   panel.textContent=err.message==='sync'?'请等待看板完成同步后再试。':err.message==='revision'?'看板已变更，请关闭弹窗并刷新页面。':actionName==='stop'?'未能确认停用，请重试。':'暂时无法确认分享状态，请重试。'
   panel.append(action('重试',()=>request(actionName==='start'?'get':actionName)))
  }
 }
 request('get')
}

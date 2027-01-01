function wordRows(xml){
 const doc=new DOMParser().parseFromString(xml,'application/xml')
 const elements=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name))
 const text=node=>elements(node,'t').map(n=>n.textContent).join('').trim()
 const rows=[]
 for(const node of elements(doc,'body')[0]?.children||[]){
  if(node.localName==='p'&&text(node)){
   const style=elements(node,'pStyle')[0]?.getAttribute('w:val')||''
   rows.push([(/^(heading|title)/i.test(style)?'# ':'')+text(node)])
  }
  if(node.localName==='tbl')for(const row of elements(node,'tr'))rows.push(elements(row,'tc').map(text))
 }
 return [{name:'',rows}]
}
function readTable(bytes,ext){
 return new Promise((resolve,reject)=>{
  const reader=new Worker('/read/sheet.js')
  const timer=setTimeout(()=>finish({error:'读取超时，请拆分表格后再试。'}),20000)
  function finish({error,sheets,xml}){
   clearTimeout(timer)
   reader.terminate()
   if(error)reject(Error(error))
   else if(xml){try{resolve(wordRows(xml))}catch(e){reject(e)}}
   else resolve(sheets)
  }
  reader.onmessage=e=>finish(e.data)
  reader.onerror=()=>finish({error:'表格读取器未能启动，请刷新后重试。'})
  reader.postMessage({bytes,ext},[bytes])
 })
}
async function readDocumentPDF(bytes){
 const pdf=await import('/read/pdf.mjs')
 pdf.GlobalWorkerOptions.workerSrc='/read/pdf.worker.mjs'
 const job=pdf.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false,disableFontFace:true,enableXfa:false})
 try{
  const file=await job.promise
  if(file.numPages>100)throw Error('请先将 PDF 拆分为 100 页以内的文件。')
  const rows=[]
  let empty=0
  for(let i=1;i<=file.numPages;i++){
   const page=await file.getPage(i)
   const {items}=await page.getTextContent()
   const parts=items.filter(t=>t.str?.trim()).map(t=>({x:t.transform[4],y:t.transform[5],width:t.width,text:t.str.trim()}))
   if(!parts.length)empty++
   const lines=[]
   for(const part of parts.sort((a,b)=>b.y-a.y)){
    if(!lines.length||Math.abs(lines.at(-1)[0].y-part.y)>3)lines.push([])
    lines.at(-1).push(part)
   }
   for(const line of lines){
    const cells=[]
    let end=-Infinity
    for(const {x,width,text} of line.sort((a,b)=>a.x-b.x)){
     if(x-end>14)cells.push(text)
     else cells[cells.length-1]+=(x-end>1?' ':'')+text
     end=x+width
    }
    rows.push(cells)
   }
   page.cleanup()
  }
  if(!rows.length)throw Error('未读取到文字。扫描件请先做文字识别，或使用原始 Excel 文件。')
  return [{name:'',rows,empty}]
 }finally{await job.destroy()}
}
async function readSchedule(file){
 if(file.size>20*1024*1024)throw Error('文件超过 20 MB，请拆分后再试。')
 const ext=file.name.split('.').pop().toLowerCase()
 const title=file.name.replace(/\.[^.]+$/,'')
 if(!['pdf','docx','xlsx','xls','csv','tsv','txt'].includes(ext))throw Error('请选择 Excel、Word (.docx)、CSV、TSV、TXT 或 PDF 文件。')
 const sheets=ext==='pdf'?await readDocumentPDF(await file.arrayBuffer()):
  ext==='txt'?[{name:'',rows:(await file.text()).split(/\r?\n/).map(s=>[s])}]:await readTable(await file.arrayBuffer(),ext)
 const result=extractSchedule(sheets,title,day())
 if(sheets[0]?.empty)result.warnings.push('有 '+sheets[0].empty+' 页未提取到文字。')
 return {...result,title}
}
function documentImport(initial){
 modal('解析文档',`<section id="docImport">
  <input type="file" hidden accept=".xlsx,.xls,.docx,.csv,.tsv,.txt,.pdf">
  <button type="button" class="docZone">${I('Upload')}<strong>选择文件或拖到这里</strong><small>Excel、Word、CSV、TSV、TXT、文字版 PDF · 20 MB 以内</small></button>
  <p class="docInfo" role="status">在本机识别任务、子任务和截止时间。确认后才会保存到看板。</p>
  <div class="docSettings">
  <label>导入到<select class="field" name="boardId">${workspace.dashboards.map(b=>`<option value="${b.id}" ${b===current?'selected':''}>${esc(b.name)}</option>`).join('')}</select></label>
  <label>项目分类<select class="field" name="projectId"></select></label>
  </div>
  <div class="docOutput" hidden>
   <label>生成方式<select class="field" name="mode"><option value="auto">按文档结构生成</option><option value="one">合并为一张卡片</option><option value="many">每项单独生成卡片</option></select></label>
   <div class="docCount"></div><div class="docPreview"></div>
  </div>
 </section>`,submit,'导入任务')
 const box=$('#docImport'),zone=$('.docZone'),input=box.querySelector('input'),info=$('.docInfo'),out=$('.docOutput')
 const form=box.closest('form'),submitBtn=form.querySelector('footer .primary')
 const {boardId,projectId,mode}=form.elements
 const target=()=>workspace.dashboards.find(b=>b.id===boardId.value)
 let parsed,version=0,edited=false,previousMode
 function projects(){
  const board=target()
  const chosen=board===current&&proj(scope)||board.content.projects.find(p=>p.name==='未分类')||board.content.projects[0]
  projectId.innerHTML=board.content.projects.map(p=>`<option value="${p.id}" ${chosen===p?'selected':''}>${esc(p.name)}</option>`).join('')
 }
 projects()
 boardId.onchange=()=>{projects();summary()}
 submitBtn.disabled=true
 zone.onclick=()=>input.click()
 input.onchange=()=>{if(input.files[0])read(input.files[0]);input.value=''}
 box.ondragover=e=>{e.preventDefault();zone.classList.add('fileOver')}
 box.ondragleave=()=>zone.classList.remove('fileOver')
 box.ondrop=e=>{e.preventDefault();zone.classList.remove('fileOver');if(e.dataTransfer.files[0])read(e.dataTransfer.files[0])}
 async function read(file){
  const token=++version
  out.hidden=true
  submitBtn.disabled=true
  $('#error').textContent=''
  info.textContent='正在解析 '+file.name+'…'
  try{
   const result=await readSchedule(file)
   if(!box.isConnected||token!==version||!dlg.open)return
   parsed=result
   zone.classList.add('loaded')
   zone.querySelector('strong').textContent=file.name+' · 更换文件'
   info.textContent=['已识别可见内容，请核对名称和截止时间。',...result.warnings].join(' ')
   mode.value='auto'
   out.hidden=false
   draw()
  }catch(e){
   if(!box.isConnected||token!==version||!dlg.open)return
   zone.classList.remove('loaded')
   zone.querySelector('strong').textContent='重新选择文件'
   info.textContent='未导入任何任务。'
   fail(e.name==='PasswordException'?'请先解除 PDF 密码保护。':e.message)
  }
 }
 function draw(){
  previousMode=mode.value
  edited=false
  const all=parsed.cards.flatMap(c=>c.subs.length?c.subs:[c])
  const cards=mode.value==='auto'?parsed.cards:mode.value==='many'?all.map(t=>({...t,subs:[]})):[{title:parsed.title,subs:all}]
  function row(t,child=false){
   return `<div class="docItem${child?' docChild':''}">
    <input class="field docTitle" aria-label="${child?'子任务':'任务'}名称" maxlength="150" required value="${esc(t.title)}">
    <button type="button" class="icon" aria-label="移除预览项">${I('X')}</button>
    ${t.subs?.length?'<small>截止日期跟随最早到期的子任务</small>':`<div class="docDate"><input type="date" aria-label="截止日期" class="field" value="${esc(t.due)}"><input class="field" aria-label="截止时间" type="time" value="${esc(t.dueTime)}"></div>`}
    ${t.warning?'<small class="docWarn">'+esc(t.warning)+'</small>':''}
    ${t.notes?'<details><summary>备注</summary>'+esc(t.notes)+'</details>':''}
   </div>`
  }
  $('.docPreview').innerHTML=cards.map(c=>`<section class="docCard">${row(c)}${c.subs.map(t=>row(t,true)).join('')}</section>`).join('')
  $$('.docCard').forEach((el,i)=>{
   const card=cards[i]
   el.querySelectorAll('.docItem').forEach((r,j)=>{
    r.sourceItem=j?card.subs[j-1]:card
    r.querySelector('button').onclick=()=>{
     edited=true
     if(j)r.remove()
     else el.remove()
     if(j&&!el.querySelector('.docChild'))el.querySelector('small').textContent='暂无截止日期'
     summary()
    }
   })
  })
  summary()
 }
 mode.onchange=()=>{
  if(edited&&!confirm('切换生成方式会重新解析，放弃刚才的预览修改。继续吗？')){
   mode.value=previousMode
   return
  }
  draw()
 }
 function summary(){
  if(out.hidden)return
  const cards=$$('.docCard'),n=$$('.docChild').length
  const previous=new Set(target().content.tasks.map(t=>normal(t.title)))
  const hasSame=cards.some(c=>previous.has(normal(c.querySelector('.docTitle').value)))
  $('.docCount').textContent=cards.length+' 张任务卡 · '+n+' 个子任务 · 进行中'+(hasSame?'　有同名任务，导入会新增卡片。':'')
  submitBtn.disabled=!cards.length
  $('#error').textContent=''
 }
 out.oninput=e=>{if(e.target!==mode)edited=true;summary()}
 function submit(){
  if(out.hidden||submitBtn.disabled)return
  const board=target(),project=projectId.value
  const records=[]
  function record(row){
   const t=row.sourceItem
   const due=row.querySelector('[type=date]')?.value??t.due??''
   const dueTime=row.querySelector('[type=time]')?.value??t.dueTime??''
   const title=row.querySelector('.docTitle').value.trim()
   if(!title||title.length>150)throw Error('任务名称应为 1 到 150 个字符。')
   if(!due&&dueTime)throw Error('请为「'+title+'」补充日期或清空时间。')
   const item={...checklistTask({project,notes:''},{name:title,due,dueTime}),notes:t.notes||''}
   records.push(item)
   return item
  }
  try{
   for(const el of $$('.docCard')){
    const parent=record(el.querySelector('.docItem'))
    const seen=new Set()
    for(const row of el.querySelectorAll('.docChild')){
     const child=record(row)
     if(seen.has(normal(child.title)))throw Error('「'+parent.title+'」有同名子任务，请修改或移除重复项。')
     seen.add(normal(child.title))
     parent.subs.push({...taskRow(child),nested:true})
    }
    parent.open=!!parent.subs.length
   }
   deriveDeadlines(records)
   if(JSON.stringify(workspace).length+JSON.stringify(records).length>2450000)return fail('空间不足，请减少导入的任务数量。')
   backup()
   board.content.tasks.unshift(...records)
   activate(board,true)
   commit('已导入 '+$$('.docCard').length+' 张任务卡到「'+board.name+'」',true,10000)
   const lane=$('.lane[data-index="1"]')
   if(lane)lane.parentElement.scrollLeft=lane.offsetLeft-$('.lane').offsetLeft
  }catch(e){fail(e.message)}
 }
 if(initial)read(initial)
}
// Desktop shortcut: drop a file on the board. Internal card drags carry no files.
document.addEventListener('dragover',e=>{
 if(e.dataTransfer?.types?.includes('Files'))e.preventDefault()
})
document.addEventListener('drop',e=>{
 if(!e.dataTransfer?.files?.length)return
 e.preventDefault()
 if(dlg.open||!workspace)return
 documentImport(e.dataTransfer.files[0])
})

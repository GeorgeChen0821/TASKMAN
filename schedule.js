// Convert cell matrices and text lines into editable cards. No document text is executed.
function extractSchedule(sheets,fileTitle,today){
 const cards=[],warnings=new Set()
 const pad=n=>String(n).padStart(2,'0')
 const year=today.slice(0,4)
 const clock=/(?<!\d)([01]?\d|2[0-3])[:：]([0-5]\d)(?:[:：]\d\d)?(?:\s*(am|pm)\b)?(?!\d)/i
 function time(s){
  const m=clock.exec(s)
  return m?pad(m[3]?Number(m[1])%12+(/p/i.test(m[3])?12:0):m[1])+':'+m[2]:''
 }
 const pattern=/(?<!\d)(?:(20\d\d)\s*[-./年]\s*)?(\d{1,2})\s*[-./月]\s*(\d{1,2})日?(?!\d)/
 function date(s){
  const m=pattern.exec(s)
  if(!m)return ''
  const id=(m[1]||year)+'-'+pad(m[2])+'-'+pad(m[3])
  if(!Number.isFinite(Date.parse(id))||new Date(id).toISOString().slice(0,10)!==id)return ''
  if(!m[1])warnings.add('未写年份的日期按 '+year+' 年填写，请核对。')
  return id
 }
 function add(title,name,due='',dueTime='',notes='',warning=''){
  title=title.trim()
  name=name.trim().replace(/^[•·▪●☐✓√\s-]+/,'').trim()
  if(!title&&!name)return
  const key=title||name
  let card=title&&cards.find(t=>t.title===key)
  if(!card){
   card={title:key,subs:[],due:'',dueTime:'',notes:''}
   cards.push(card)
  }
  const item={due,dueTime:due?dueTime:'',notes,warning}
  if(title&&name)card.subs.push({title:name,...item})
  else Object.assign(card,item)
  if(++count>500)throw Error('识别到超过 500 项，请拆分文件后导入。')
 }
 let count=0
 for(const sheet of sheets){
  const rows=sheet.rows
  const label=(!/^sheet\s*\d*$/i.test(sheet.name)&&sheet.name)||fileTitle
  // Horizontal schedules: one date per column, one time per row.
  const header=rows.slice(0,15).findIndex(row=>row.filter(v=>v.length<=25&&pattern.test(v)&&/^\s*\d/.test(v)).length>=2)
  if(header!==-1&&!rows.slice(0,header).some(r=>r.some(v=>/^(任务名称|任务|子任务|task|subtask|deadline|截止日期)$/i.test(v)))){
   const dates=rows[header].map(v=>date(v))
   const first=dates.findIndex(Boolean)
   for(const [i,raw] of dates.entries()){
    if(!raw)continue
    let due=raw,warning=''
    const next=dates.slice(i+1).find(Boolean)
    if(next&&raw>next&&raw.slice(5,7)==='12'&&next.slice(5,7)==='01'){
     due=(Number(next.slice(0,4))-1)+raw.slice(4)
     warning='原日期 '+raw+' 与后续 1 月顺序不符，已按跨年调整，请核对。'
    }
    for(const row of rows.slice(header+1)){
     const value=row[i]?.trim()
     if(!value||/^(?:[-—/]+|N\/A|\d+)$/i.test(value))continue
     const at=time(row.slice(0,first).join(' '))||time(rows[header][i])
     add(label,value,due,at,'',warning)
    }
   }
   continue
  }
  // Vertical tables: infer parent, child, deadline and optional detail columns.
  const col=(row,re)=>row.findIndex(v=>re.test(v.trim().replace(/\s+/g,'')))
  const parent=/^(?:项目(?:名称|名)?|母任务|父任务|一级任务|主任务|project(?:name)?|campaign|parent(?:task)?)$/i
  const task=/^(?:任务(?:名称|名|内容)?|事项|名称|工作内容|交付物|物料(?:名称)?|发布内容|task(?:name)?|title|name|asset[s]?|deliverable|item|activity|actionitem|content)$/i
  const sub=/^(?:二级任务|子任务(?:名称)?|分任务|sub[-_]?tasks?(?:name)?)$/i
  const deadline=/^(?:截止(?:日|日期|时间)?|完成日期|发布日期|日期|上线时间|发布时间|交付日期|deadline|due(?:date|time)?|date|publishdate|releasedate)$/i
  const index=rows.slice(0,25).findIndex(r=>col(r,task)>=0||col(r,sub)>=0||col(r,parent)>=0&&col(r,deadline)>=0)
  if(index>=0){
   const h=rows[index],main=col(h,task),child=col(h,sub)
   const owner=child>=0&&main>=0?main:col(h,parent)
   const title=child>=0?child:main
   const d=col(h,deadline),tm=col(h,/^(?:时间|时刻|time|duetime)$/i)
   let previous=''
   for(const r of rows.slice(index+1)){
    if(owner>=0&&r[owner])previous=r[owner]
    const raw=[r[d],r[tm]].filter(Boolean).join(' ')
    if(r[title]===h[title]&&title>=0)continue
    const due=date(raw)
    const note=h.map((k,i)=>k&&r[i]&&![owner,title,d,tm].includes(i)?k+' · '+r[i]:'').filter(Boolean).join('\n')
    const name=r[title]||''
    if(!name&&(!r[owner]||title>=0&&!raw))continue
    if(/^(合计|总计|total)$/i.test(name))continue
    add(previous||(child>=0?label:''),name,due,time(raw),note,raw&&!due?'请核对截止时间 '+raw:'')
   }
   continue
  }
  // Text PDFs, outlines and simple lists.
  let heading='',lastDate='',seen=0
  const lines=rows.map(r=>r.join(' ').trim()).filter(Boolean)
  const hasDates=lines.some(x=>pattern.test(x))
  for(const line of lines){
   if(/^(?:第?\d+\s*页|page \d+|\d+|日期|时间|截止日期|任务名称)$/i.test(line))continue
   if(/^(?:#|项目[：:]|母任务[：:]|主任务[：:]|project:)/i.test(line)||/[：:]$/.test(line)){
    heading=line.replace(/^(?:#+|项目[：:]|母任务[：:]|主任务[：:]|project:)/i,'').replace(/[：:]$/,'').trim()
    lastDate=''
    continue
   }
   const due=date(line)
   const bullet=/^(?:[-•·▪●☐✓√]|\d+[、.)]\s*)/.test(line)
   if(!due&&!bullet&&!heading&&!lastDate&&lines.length>1){
    if(line===lines[0]&&line.length<=80&&lines.slice(1).some(x=>pattern.test(x)||/^[-•▪]/.test(x))){heading=line;continue}
    if(hasDates)continue
   }
   const title=line.replace(/^(?:\d+[、)]\s*|\d+\.\s+|子任务[：:]\s*)/,'').replace(/(?:截止(?:日期|时间)?|\bdeadline\b|\bdue\b)\s*[:：]?\s*/ig,' ')
    .replace(due?pattern:/^$/,' ').replace(clock,' ').replace(/^[\s:：|—-]+|[\s:：|—-]+$/g,'').trim()
   if(!title&&due){lastDate=due;continue}
   if(!title)continue
   if(title.length>250){warnings.add('已略过超过 250 字的长段落。');continue}
   add(heading||label,title,due||lastDate,time(line))
   seen++
  }
  if(!seen&&lines.length)warnings.add('部分内容没有识别出任务，请对照原文核实。')
 }
 if(!cards.length)throw Error('没有识别到任务。请使用包含任务名称的表格或可选中文字的 PDF。')
 return {cards,warnings:[...warnings]}
}

// Shared by the board, the authenticated API, MCP and read-only publishing.
const clockPattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/
const deadlineKey=row=>row.due?row.due+'T'+(row.dueTime||'24:00'):'~'
function scheduledRow(parent,row){
 // Earlier imports embedded release times in the checklist title.
 if(row.taskId||!row.due||row.dueTime!==undefined||!parent.notes?.includes('子任务标题开头为原表发布时间'))return row
 const time=row.name.slice(0,5),name=row.name.slice(6).trim()
 if(!clockPattern.test(time)||row.name[5]!==' '||!name)return row
 const normalize=x=>x.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
 if(parent.subs.some(s=>s!==row&&normalize(s.name.replace(/^\d\d:\d\d /,''))===normalize(name)))return row
 return {...row,name,dueTime:time}
}
function assignDeadline(target,source){
 target.due=source?.due||''
 target.dueTime=target.due&&source.dueTime||''
}
const deadlineLocked=task=>!!task?.manualDeadline&&!task.manualDeadline.unlocked
function deriveDeadline(task,byId,editing=false){
 // Keep the parent's own deadline separate from the earliest open child's.
 // Older clients showed an empty field on completion until the first edit.
 // Only treat a blank as an intentional clear once the field has been restored.
 const manual=task.manualDeadline
 if(manual?.unlocked&&(task.due||manual.afterCompletion)){
  assignDeadline(manual,task)
 }
 if(!task.subs?.length){
  if(manual){
   assignDeadline(task,manual)
   delete task.manualDeadline
  }
  return
 }
 if(!manual){
  task.manualDeadline={}
  assignDeadline(task.manualDeadline,task)
 }
 let first=null,unfinished=false
 for(const row of task.subs){
  const child=byId.get(row.taskId)
  // A draft may contain unsaved edits to a linked task's manual date or completion.
  if(child&&(!editing||deadlineLocked(child)))assignDeadline(row,child)
  if(row.done||(!editing&&child?.status===2)||child?.archived)continue
  unfinished=true
  if(!row.due)continue
  const candidate=scheduledRow(task,row)
  if(!first||deadlineKey(candidate)<deadlineKey(first))first=candidate
 }
 if(unfinished){
  delete task.manualDeadline.unlocked
  assignDeadline(task,first)
 }else{
  task.manualDeadline.unlocked=true
  task.manualDeadline.afterCompletion=true
  assignDeadline(task,task.manualDeadline)
 }
}
function deriveDeadlines(tasks){
 const byId=new Map(tasks.map(t=>[t.id,t]))
 // Process descendants before parents, including when records are stored out of order.
 const entered=new Set(),ready=new Set()
 for(const root of tasks){
  if(ready.has(root))continue
  const stack=[root]
  while(stack.length){
   const task=stack.at(-1)
   if(!entered.has(task)){
    entered.add(task)
    for(const row of task.subs||[]){
     const child=byId.get(row.taskId)
     if(child&&!entered.has(child))stack.push(child)
    }
   }else{
    stack.pop()
    if(ready.has(task))continue
    deriveDeadline(task,byId)
    ready.add(task)
   }
  }
 }
}

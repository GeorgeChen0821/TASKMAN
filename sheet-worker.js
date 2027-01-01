// SheetJS is prepended by the build. Only plain values leave this short-lived worker.
self.onmessage=({data:{bytes,ext}})=>{
 try{
  if(ext==='docx'){
   const zip=XLSX.CFB.read(new Uint8Array(bytes),{type:'array'})
   const entry=XLSX.CFB.find(zip,'/word/document.xml')
   if(!entry||entry.size>6000000)throw Error('word')
   return postMessage({xml:new TextDecoder().decode(entry.content)})
  }
  const text=ext==='csv'||ext==='tsv'
  const book=XLSX.read(text?new TextDecoder().decode(bytes):bytes,{
   type:text?'string':'array',raw:true,cellStyles:true,cellNF:true,cellHTML:false,cellFormula:false,bookVBA:false
  })
  const two=n=>String(n).padStart(2,'0')
  const sheets=[]
  let budget=100000
  for(const [index,name] of book.SheetNames.entries()){
   if(book.Workbook?.Sheets?.[index]?.Hidden)continue
   const sheet=book.Sheets[name],rows=new Map(),cols=new Set()
   if(!sheet)continue
   for(const key of Object.keys(sheet)){
    const cell=sheet[key]
    if(key.startsWith('!')||cell.v==null||cell.t==='e'||cell.t==='z')continue
    const {r,c}=XLSX.utils.decode_cell(key)
    if(sheet['!rows']?.[r]?.hidden||sheet['!cols']?.[c]?.hidden)continue
    if(--budget<0||c>2048)throw Error('size')
    let value=String(cell.v).trim()
    if(cell.t==='n'&&cell.z&&XLSX.SSF.is_date(cell.z)){
     const d=XLSX.SSF.parse_date_code(cell.v,{date1904:!!book.Workbook?.WBProps?.date1904})
     if(d){
      const date=cell.v>=1?[d.y,two(d.m),two(d.d)].join('-'):''
      const time=!date||d.H||d.M||/h/i.test(cell.z)?two(d.H)+':'+two(d.M):''
      value=[date,time].filter(Boolean).join(' ')
     }
    }
    if(!value)continue
    if(!rows.has(r))rows.set(r,[])
    rows.get(r)[c]=value
    cols.add(c)
   }
   // Merged row labels may carry a time, date, or project for several items.
   for(const {s,e} of sheet['!merges']||[]){
    const label=rows.get(s.r)?.[s.c]
    if(!label||s.c!==e.c)continue
    for(let r=s.r+1;r<=e.r;r++){
     if(--budget<0)throw Error('size')
     if(rows.has(r))rows.get(r)[s.c]??=label
    }
   }
   const visible=[...cols].sort((a,b)=>a-b)
   if(visible.length*rows.size>300000)throw Error('size')
   if(rows.size)sheets.push({name,rows:[...rows.keys()].sort((a,b)=>a-b).map(r=>visible.map(c=>rows.get(r)[c]||''))})
  }
  postMessage({sheets})
 }catch(e){postMessage({error:ext==='docx'?'无法读取 Word 文档，请另存为 .docx 或 PDF 后再试。':e.message==='size'?'表格过大，请拆分后再试。':'无法读取表格，请确认文件没有加密，并另存为 .xlsx 后重试。'})}
}

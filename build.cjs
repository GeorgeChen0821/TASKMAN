const fs=require('fs'),lucide=require('lucide')
const read=name=>fs.readFileSync(name,'utf8')
const names='Users LogOut Share Share2 Eye LockKeyhole PanelLeft Search LayoutDashboard CalendarDays Star Archive Plus Ellipsis Check Film Aperture PanelsTopLeft BriefcaseBusiness CloudCheck Columns3 List Filter ArrowDownUp ChevronsDownUp ChevronsUpDown CircleDashed CircleCheck CircleDot CircleHalf Calendar Clock Flag ChevronDown ChevronRight ChevronLeft X Pencil Trash2 ArchiveRestore Settings2 Download Upload RotateCcw SquareCheck CheckCheck ImagePlus Paperclip ArrowRight ArrowLeft Copy Menu Maximize2 Minimize2 CircleHelp ListChecks Tags Bell Settings SlidersHorizontal CirclePlus Link2 Grid2X2 ListFilter CheckCircle2 Circle AlertCircle Sun Moon MonitorPlay GalleryHorizontal Clapperboard MapPin Folder FolderOpen CalendarClock Layers3 Bookmark GripVertical ArrowUpDown ChevronUp FileText ExternalLink Palette Sparkles CalendarCheck2 ListTodo CircleUserRound CircleCheckBig EllipsisVertical'.split(' ')
const icons={}
for(const n of names) if(lucide[n]) icons[n]=lucide[n].map(([tag,a])=>'<'+tag+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')
const quill=read('node_modules/quill/dist/quill.js').replace(/\/\/# sourceMappingURL=.*/,'')
const html=read('shell.html').replace('</head>',()=>read('reader/theme.html')+'</head>').replace('/*style*/',()=>read('node_modules/quill/dist/quill.core.css')+'\n'+read('style.css').replace('COVERS','data:image/webp;base64,'+fs.readFileSync('covers.webp').toString('base64'))).replace('//script',()=>'/* '+read('node_modules/quill/LICENSE')+' */\n'+quill+';\n/* '+read('LICENSE-lucide')+' */\nconst icons='+JSON.stringify(icons)+';\n'+read('deadlines.js')+'\n'+read('app.js')+'\n'+read('schedule.js')+'\n'+read('documents.js')+'\n'+read('collaboration.js')+'\n'+read('sync.js')+'\n'+read('share-dialog.js'))
fs.mkdirSync('dist/server',{recursive:true})
fs.mkdirSync('dist/.openai',{recursive:true})
const hosting = '.openai/hosting.json'
fs.copyFileSync(fs.existsSync(hosting) ? hosting : '.openai/hosting.example.json','dist/.openai/hosting.json')
fs.writeFileSync('dist/server/index.js', 'const html='+JSON.stringify(html)+';\n'+read('deadlines.js')+'\n'+read('mcp.js')+'\n'+read('share-server.js')+'\n'+read('worker.js'))
// Serve parsers only when the user opens a document. Keep vendor code off the page.
const pdf='node_modules/pdfjs-dist/legacy/build/'
const readers={
 '/read/sheet.js':read('node_modules/@e965/xlsx/dist/xlsx.full.min.js')+';\n'+read('sheet-worker.js'),
 '/read/pdf.mjs':read(pdf+'pdf.min.mjs'),
 '/read/pdf.worker.mjs':read(pdf+'pdf.worker.min.mjs'),
 '/read/licenses.txt':read('node_modules/@e965/xlsx/LICENSE')+'\n'+read('node_modules/pdfjs-dist/LICENSE')
}
fs.appendFileSync('dist/server/index.js','\nconst readers='+JSON.stringify(readers)+';\n')

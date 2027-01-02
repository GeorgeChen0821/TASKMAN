import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
mkdirSync('dist/server',{recursive:true})
mkdirSync('dist/.openai',{recursive:true})
const hosting = '.openai/hosting.json'
copyFileSync(existsSync(hosting) ? hosting : '.openai/hosting.example.json','dist/.openai/hosting.json')
writeFileSync('dist/server/index.js','const page='+JSON.stringify(readFileSync('reader.html','utf8').replace('</style>',()=>'</style>'+readFileSync('theme.html','utf8')))+';\n'+readFileSync('worker.js','utf8'))

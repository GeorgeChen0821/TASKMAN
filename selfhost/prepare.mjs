import {readFileSync,writeFileSync} from 'node:fs'
let code=readFileSync('dist/server/index.js','utf8')
function replace(a,b){
 if(!code.includes(a)) throw Error('Missing host integration: '+a)
 code=code.replaceAll(a,b)
}
replace("fetch(readerOrigin(env)+'/publish',","env.publish(readerOrigin(env)+'/publish',")
replace("readerOrigin(env)+'/#'","readerOrigin(env)+'/shared/#'")
replace('<body data-account=','<body data-self-hosted="true" data-account=')
replace('/signout-with-chatgpt','/logout')
replace('/signin-with-chatgpt','/login')
replace('Q Workspace · 任务总览','TASKMAN · 任务总览')
writeFileSync('selfhost/main.mjs',code+'\nexport {deriveDeadlines,syncViews}\nexport const themeHead='+JSON.stringify(readFileSync('reader/theme.html','utf8'))+';\n')
writeFileSync('selfhost/viewer.mjs',readFileSync('reader/dist/server/index.js'))

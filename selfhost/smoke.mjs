import {execFileSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
const user='qa'+Date.now(),password=execFileSync('node',['server.mjs','create',user]).toString().trim().split(' ').pop()
const origin='https://task.example.com',json={'content-type':'application/json'}
async function call(path,status=200,headers={},body,method=body?'POST':'GET'){
 const r=await fetch('http://127.0.0.1:3187'+path,{method,headers:{origin,...headers},body,redirect:'manual'})
 if(r.status!==status)throw Error(path.split('?')[0]+' '+r.status)
 return r
}
if(!(await (await call("/")).text()).includes('<meta name="referrer" content="same-origin">'))throw Error("Missing login form referrer policy")
await call("/login",403,{origin:"null"},"user=test")
await call('/api/workspace',401);await call('/mcp',401)
const cookie=(await call('/login',303,{},new URLSearchParams({user,password}))).headers.get('set-cookie').split(';')[0]
await call('/',200,{cookie})
const data={version:2,current:'main',dashboards:[{id:'main',name:'Personal',content:{projects:[{id:'p0',name:'Test'}],tasks:[]}}]}
await call('/api/workspace',200,{cookie,...json,'x-workspace-version':'empty'},JSON.stringify(data),'PUT')
const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',client_id='taskman-chatgpt',code_verifier=randomBytes(32).toString('base64url')
const auth='/authorize?'+new URLSearchParams({redirect_uri,client_id,code_challenge:createHash('sha256').update(code_verifier).digest('base64url'),code_challenge_method:'S256',response_type:'code'})
await call(auth,200,{cookie})
const code=new URL((await call(auth,303,{cookie},'approve=yes')).headers.get('location')).searchParams.get('code')
const tok=new URLSearchParams({code,client_id,code_verifier,redirect_uri,grant_type:'authorization_code'})
const {access_token}=await (await call('/token',200,{},tok)).json()
await call('/token',400,{},tok)
async function tool(name,args={}){
const r=await (await call('/mcp',200,{...json,authorization:'Bearer '+access_token},JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}))).json()
console.log(r.result.content[0].text.slice(0,200))
return JSON.parse(r.result.content[0].text)
}
const {version}=await tool('list_dashboards')
await tool('import_schedule',{dashboard:'Personal',version,tasks:[{title:'demo71',category:'Test',subtasks:[{name:'child71'}]}]})
await tool('read_tasks')
if(!(await (await call('/api/workspace',200,{cookie})).text()).includes('child71'))throw Error('missing child')
const v=(await call('/api/workspace',200,{cookie})).headers.get('x-workspace-version')
const share=action=>call('/api/share',200,{...json,cookie},JSON.stringify({id:'main',action,version:v}))
const url=new URL((await (await share('start')).json()).url)
await call(url.pathname)
await call('/view',200,{'X-View-Key':url.hash.slice(1)})
const change=(status,params,headers={})=>call('/api/account',status,{cookie,...json,...headers},JSON.stringify(params))
const renamed=user+'new',updated=randomBytes(22).toString('hex')
const payload={account:user,username:renamed,currentPassword:password,newPassword:updated}
await change(403,payload,{origin:'null'})
await change(401,payload,{cookie:''})
await change(403,{...payload,currentPassword:'wrong'})
await change(400,{...payload,newPassword:'123'})
await change(400,{...payload,username:'../parent'})
execFileSync('node',['server.mjs','create',user+'dup'])
await change(409,{...payload,username:user+'dup'})
await call('/api/workspace',200,{cookie})
const saved=await change(204,payload)
if(!saved.headers.get('set-cookie').includes('Max-Age=0'))throw Error('Cookie not cleared')
await call('/api/workspace',401,{cookie})
await call('/mcp',401,{...json,authorization:'Bearer '+access_token},'{}')
const login=(u,p,status)=>call('/login',status,{},new URLSearchParams({user:u,password:p}))
await login(user,password,200)
await login(renamed,password,200)
const newCookie=(await login(renamed,updated,303)).headers.get('set-cookie').split(';')[0]
const migrated=await call('/api/workspace',200,{cookie:newCookie})
if(migrated.headers.get('x-workspace-version')!==v||!(await migrated.text()).includes('child71'))throw Error('Missing migrated workspace')
const getLink=await call('/api/share',200,{...json,cookie:newCookie},JSON.stringify({action:'get',id:'main'}))
if((await getLink.json()).url!==url.href)throw Error('Share token changed')
console.log('Account migration, login, tool revocation and share preservation passed')
await call('/api/share',200,{...json,cookie:newCookie},JSON.stringify({action:'stop',id:'main'}))
console.log('share ok')
await call('/view',404,{'X-View-Key':url.hash.slice(1)})

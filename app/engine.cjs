'use strict'
const path=require('node:path')
const os=require('node:os')
const fs=require('node:fs')
const {spawn}=require('node:child_process')
const root=path.resolve(process.env.TNET_OUTREACH_DATA||path.join(os.homedir(),'.tnet-outreach'))
const ref='b9787e43dd06f75fb000b42aab8cd611fd93abb4'
const win=process.platform==='win32'
const folder=path.join(root,'engines',ref)
const python=path.join(folder,win?'Scripts/python.exe':'bin/python')
const flag=path.join(folder,'.ready')
const env={...process.env,SELLBIRD_HOME:process.env.SELLBIRD_HOME||path.join(root,'sellbird'),PYTHONUTF8:'1'}
function ready(){return fs.existsSync(python)&&fs.existsSync(flag)}
function execute(program,args,input='',timeout=140000){
  return new Promise((resolve,reject)=>{
    const child=spawn(program,args,{env,windowsHide:true,cwd:root,stdio:['pipe','pipe','pipe'],timeout})
    let out=''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',s=>{out+=s;if(out.length>8000000)child.kill()})
    child.stderr.resume()
    child.stdin.on('error',()=>{})
    child.once('error',()=>reject(Error('Could not start Python.')))
    child.once('close',(code,signal)=>code===0?resolve(out):reject(Error(signal?'Sellbird timed out. Check the dashboard before retrying.':'Sellbird could not finish. Check Python and your Sellbird settings.')))
    child.stdin.end(input,'utf8')
  })
}
async function run(task,data={}){
  if(!['check','preflight','open','owner','ask','people','suppress','pause','research','verify','queue'].includes(task))throw Error('Unsupported task.')
  if(task!=='check'&&!ready())throw Error('Install Sellbird from Connections.')
  const text=await execute(python,['-I','-X','utf8',path.join(__dirname,'bridge.py')],JSON.stringify({task,data}))
  try{return JSON.parse(text)}catch{throw Error('Unreadable response. Check your Sellbird dashboard.')}
}
async function install(){
  if(ready())return true
  fs.mkdirSync(folder,{recursive:true,mode:0o700})
  let created=false
  for(const [cmd,...args] of win?[['py','-3'],['python']]:[['python3'],['python']]){
    try{
      await execute(cmd,[...args,'-I','-c','import sys; assert sys.version_info >= (3,11)'])
      await execute(cmd,[...args,'-I','-m','venv',folder])
      created=true;break
    }catch{}
  }
  if(!created)throw Error('Install Python 3.11 or newer with venv and pip, then restart TNet Outreach.')
  try{
    await execute(python,['-I','-m','pip','install','--no-input','--disable-pip-version-check','https://codeload.github.com/ethanplusai/sellbird/zip/'+ref],'',600000)
  }catch{throw Error('Installation failed. Check access to GitHub and PyPI, disk space and Python version. See the troubleshooting steps in Help.')}
  const check=await run('check')
  if(!check.success)throw Error(check.error||'Sellbird could not initialize.')
  fs.writeFileSync(flag,ref)
  return true
}
let worker=null
function running(){return !!worker}
async function startWorker(blocked=[]){
  if(worker)return
  const check=await run('preflight',{blocked})
  if(!check.success)throw Error(check.error||'Check Sellbird settings.')
  const child=spawn(python,['-I','-X','utf8','-m','sellbird','run'],{env,windowsHide:true,cwd:root,stdio:'ignore'})
  worker=child
  const clear=()=>{if(worker===child)worker=null}
  child.once('error',clear)
  child.once('exit',clear)
  await new Promise(resolve=>setTimeout(resolve,1850))
  if(!running())throw Error('The worker exited. Check Sellbird activity or an existing process.')
}
function stopWorker(){if(worker)worker.kill('SIGTERM')}
module.exports={root,ready,install,run,running,startWorker,stopWorker}

'use strict'
const {app,BrowserWindow,ipcMain,shell}=require('electron')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const O=require('./core.js')
const engine=require('./engine.cjs')
const harvest=require('./harvest.cjs')
const home=engine.root
const file=path.join(home,'workspace.json')
const page=path.join(__dirname,'index.html')
let win,busy=false
const webRuns=new Map()
function check(e){
  if(!win||win.isDestroyed()||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame||
    e.senderFrame.url!==pathToFileURL(page).href)throw Error('Unknown window')
}
function sync(channel,func){
  ipcMain.on('outreach:'+channel,(e,value)=>{
    try{check(e);e.returnValue={value:func(value)}}catch{e.returnValue={error:'Unable to access local workspace.'}}
  })
}
function handle(channel,func,lock=false){
  ipcMain.handle('outreach:'+channel,async(e,...args)=>{
    check(e)
    if(!lock)return func(...args)
    if(busy)throw Error('Sellbird is busy. Wait for the current task to finish.')
    busy=true
    try{return await func(...args)}finally{busy=false}
  })
}
function startWebRun(kind,options){
  if(webRuns.size)throw Error('A web search is already running. Stop it first.')
  const id=kind+'-'+Date.now()
  const emit=event=>{
    if(win&&!win.isDestroyed())win.webContents.send('outreach:webEvent',{id,kind,...event})
  }
  const run=kind==='contact'?harvest.createContactRun(options,emit):harvest.createHarvestRun(options,emit)
  webRuns.set(id,run)
  run.promise.catch(error=>emit({type:'error',message:error.message})).finally(()=>webRuns.delete(id))
  return {id}
}
function stopWebRun(id){
  const run=webRuns.get(id)
  if(run)run.stop()
  return !!run
}
function start(){
  fs.mkdirSync(home,{recursive:true,mode:0o700})
  sync('ready',engine.ready)
  sync('running',engine.running)
  sync('read',()=>fs.existsSync(file)?fs.readFileSync(file,'utf8'):'')
  sync('save',text=>{
    if(typeof text!=='string'||!Array.isArray(JSON.parse(text).campaigns))throw Error('Invalid workspace')
    fs.writeFileSync(file+'.new',text,{mode:0o600,flush:true})
    fs.renameSync(file+'.new',file)
    return true
  })
  handle('locate',O.locate)
  handle('search',O.search)
  handle('registry',O.registry)
  handle('startHarvest',options=>startWebRun('harvest',options))
  handle('startContact',options=>startWebRun('contact',options))
  handle('stopWebRun',stopWebRun)
  handle('install',engine.install,true)
  handle('run',async(task,data)=>{
    if(task==='startWorker'){
      const choice=await require('electron').dialog.showMessageBox(win,{
        type:'warning',buttons:['Cancel','Start live worker'],cancelId:0,defaultId:0,
        message:'Start live processing for the entire Sellbird workspace?',
        detail:'This may deliver previously approved emails, read replies, run other enabled channels and use provider credits. Local blocked addresses will sync to Sellbird. Confirm your outbox, sending windows and limits first.'
      })
      if(choice.response===1){
        const workspace=JSON.parse(fs.readFileSync(file,'utf8'))
        await engine.startWorker(workspace.blocked)
      }
      return {running:engine.running()}
    }
    if(task==='stopWorker'){engine.stopWorker();return {success:true}}
    if(task==='owner'){
      const consent=await require('electron').dialog.showMessageBox(win,{
        type:'question',buttons:['Cancel','Open owner dashboard'],cancelId:0,defaultId:0,
        message:'Open Sellbird with full owner access?',
        detail:'This separate window lets you manage agent permissions and sending controls.'
      })
      if(consent.response!==1)return {success:false}
    }
    const result=await engine.run(task,data)
    if(task==='owner'&&!result.error){
      if(!/^http:\/\/127\.0\.0\.1:\d{1,5}\/#token=[\w-]{43,128}$/.test(result.url))throw Error('Check the dashboard address.')
      const owner=new BrowserWindow({width:1240,height:870,parent:win,autoHideMenuBar:true,
        webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,partition:'sellbird-owner'}})
      owner.webContents.on('will-navigate',(event,url)=>{
        if(new URL(url).origin!==new URL(result.url).origin)event.preventDefault()
      })
      owner.webContents.setWindowOpenHandler(({url})=>{
        if(O.url(url)?.startsWith('https://'))shell.openExternal(O.url(url)).catch(()=>{})
        return {action:'deny'}
      })
      await owner.loadURL(result.url).catch(()=>{throw Error('Unable to open Sellbird.')})
      return {success:true}
    }
    if(task!=='open'||result.error)return result
    if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(result.base)||!/^[\w-]{32,128}$/.test(result.code)||
       !/^[a-z]+$/.test(data.tab))throw Error('Check the local dashboard address.')
    await shell.openExternal(result.base+'/#code='+result.code+'&page='+data.tab)
    return {success:true}
  },true)
  require('./updater.cjs').install(()=>win,()=>busy||engine.running())
  app.on('before-quit',()=>{engine.stopWorker();webRuns.forEach(run=>run.stop())})
  win=new BrowserWindow({title:'TNet Outreach',width:1450,height:920,minWidth:670,minHeight:560,
    backgroundColor:'#fff6ea',icon:path.join(__dirname,'build',process.platform==='win32'?'icon.ico':'icon.png'),
    autoHideMenuBar:true,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,
      preload:path.join(__dirname,'preload.cjs')}})
  const wc=win.webContents
  wc.setWindowOpenHandler(({url})=>{
    const safe=O.url(url)
    if(safe)shell.openExternal(safe).catch(()=>{})
    return {action:'deny'}
  })
  wc.on('will-navigate',e=>e.preventDefault())
  wc.session.setPermissionRequestHandler((_wc,_perm,callback)=>callback(false))
  win.loadFile(page)
}
// A file lease also works on Linux hosts without Unix domain sockets.
function takeLock(){
  if(process.platform!=='linux')return app.requestSingleInstanceLock()
  fs.mkdirSync(home,{recursive:true,mode:0o700})
  const lock=path.join(home,'workspace.lock')
  for(let attempt=0;attempt<2;attempt++){
    try{
      fs.writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600})
      app.on('will-quit',()=>{try{if(fs.readFileSync(lock,'utf8')===String(process.pid))fs.unlinkSync(lock)}catch{}})
      return true
    }catch(e){
      if(e.code!=='EEXIST')throw e
      const holder=Number(fs.readFileSync(lock,'utf8'))
      if(!Number.isInteger(holder)||holder<1)return false
      try{process.kill(holder,0);return false}catch(err){if(err.code!=='ESRCH')return false}
      fs.unlinkSync(lock)
    }
  }
  return false
}
if(!takeLock())app.quit()
else{
  app.on('second-instance',()=>{if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.focus()}})
  app.on('window-all-closed',()=>app.quit())
  app.whenReady().then(start)
}

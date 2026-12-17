'use strict'
const {contextBridge,ipcRenderer}=require('electron')
function sync(action,value){
  const result=ipcRenderer.sendSync('outreach:'+action,value)
  if(result.error)throw Error(result.error)
  return result.value
}
const request=(action,...args)=>ipcRenderer.invoke('outreach:'+action,...args)
contextBridge.exposeInMainWorld('tnet',{
  read:()=>sync('read'),save:text=>sync('save',text),ready:()=>sync('ready'),
  running:()=>sync('running'),
  locate:place=>request('locate',place),search:query=>request('search',query),registry:query=>request('registry',query),
  install:()=>request('install'),run:(task,data)=>request('run',task,data),
  startHarvest:options=>request('startHarvest',options),
  startContact:options=>request('startContact',options),
  stopWebRun:id=>request('stopWebRun',id),
  onWebEvent:callback=>{
    const listener=(_event,value)=>callback(value)
    ipcRenderer.on('outreach:webEvent',listener)
    return ()=>ipcRenderer.removeListener('outreach:webEvent',listener)
  },
  update:()=>ipcRenderer.invoke('tnet:update',true)
})

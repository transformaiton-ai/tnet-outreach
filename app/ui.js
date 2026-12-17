'use strict'
const O=Outreach,desktop=window.tnet
const $=id=>document.getElementById(id)
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))
const paths={
  send:'M21 3 3 10l7 3 3 8 8-18ZM10 13 21 3',
  people:'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M16 4a4 4 0 0 1 0 7m5 9v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  rows:'M3 4h18v16H3zM3 10h18M9 10v10M15 10v10',pen:'M4 20h4L21 7l-4-4L4 16v4ZM14 6l4 4',
  target:'M20 12a8 8 0 1 1-8-8m0 5a3 3 0 1 0 3 3m-3 0L22 2m-1 1v5m0-5h-5',
  plug:'M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0ZM12 18v4',next:'m9 5 7 7-7 7',down:'m6 9 6 6 6-6',back:'m11 4-8 8 8 8M3 12h18',
  search:'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',add:'M12 4v16M4 12h16',close:'m5 5 14 14M5 19 19 5',
  up:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',export:'M12 3v13m-5-5 5 5 5-5M4 15v5h16v-5',check:'m5 12 4 4L19 6',
  reply:'m10 5-7 7 7 7v-5c5 0 9 1 11 5 0-8-4-10-11-10z',help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3v.2',
  reset:'M20 7V2m0 5h-5M4 17v5m0-5h5M20 7a9 9 0 0 0-16 3M4 17a9 9 0 0 0 16-3',
  calendar:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-8 8h3',external:'M13 4h7v7m0-7-10 10m1-9H4v15h15v-7',
  copy:'M8 8h12v13H8zM4 16H3V3h12v1',bag:'M3 7h18v13H3zM8 7V4h8v3M3 12h18M10 12v2h4v-2'
}
function icon(name){
  return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon))
const box=$('box'),slot='tnet.outreach.1'
let state,damaged=false,tab='Prospects',selected='',query='',filter='',offset=0,messages=[],timer
let ready=!!desktop?.ready()
try{
  const value=desktop?desktop.read():localStorage.getItem(slot)
  if(value)state=JSON.parse(value)
}catch{damaged=true}
if(!state){
  const first=O.demo()
  state={active:first.id,campaigns:[first],blocked:[],ai:false,contactProfile:{name:'',email:'',phone:'',message:''}}
}
if(!state.contactProfile)state.contactProfile={name:'',email:'',phone:'',message:''}
let emailMode='harvest'
const emailForm={keyword:'realtors',locations:'Irvine, CA',engine:'duckduckgo',limit:1000,pageBudget:500,seeds:'',sites:'',wantEmails:true,wantPhones:true}
let harvestRun={id:'',running:false,rows:[],found:0,emails:0,phones:0,pages:0,queued:0,errors:0,status:'Ready',limit:0,pageBudget:0,lastIncreaseAt:0,stalled:false}
let contactRun={id:'',running:false,log:[],sent:0,skipped:0,failed:0,checked:0,queued:0,status:'Ready',limit:0,pageBudget:0,lastIncreaseAt:0,stalled:false}
const campaign=()=>state.campaigns.find(c=>c.id===state.active)
const current=()=>campaign().leads.find(p=>p.id===selected)
const blocked=p=>p.blocked||(p.email&&state.blocked.includes(p.email))
const active=p=>!blocked(p)&&p.stage!=='Archived'
const due=p=>p.due&&p.due<=O.today()&&p.stage!=='Won'
function notify(text){
  $('toast').textContent=text;$('toast').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4800)
}
function save(){
  try{
    if(damaged)throw Error()
    const text=JSON.stringify(state)
    if(desktop)desktop.save(text)
    else localStorage.setItem(slot,text)
    $('saved').textContent='Saved on this device'
  }catch{
    $('saved').textContent='Unable to save'
    notify('Unable to save. Export the list before closing this page.')
  }
}
function btn(action,label,cls='',glyph='',val=''){
  return '<button type="button" class="'+cls+'" data-act="'+action+'" data-val="'+esc(val)+'">'+(glyph?icon(glyph):'')+esc(label)+'</button>'
}
function options(list,chosen){
  return list.map(v=>'<option value="'+esc(v)+'" '+(v===chosen?'selected':'')+'>'+esc(v)+'</option>').join('')
}
function field(label,key,value='',attrs='',wide=false){
  return '<label class="'+(wide?'full':'')+'">'+esc(label)+'<input name="'+key+'" value="'+esc(value)+'" '+attrs+'></label>'
}
function area(label,key,value='',attrs=''){
  return '<label class="full">'+esc(label)+'<textarea name="'+key+'" rows="3" '+attrs+'>'+esc(value)+'</textarea></label>'
}
function link(url,text){
  return O.url(url)?'<a href="'+esc(O.url(url))+'" target="_blank" rel="noopener noreferrer">'+esc(text)+icon('external')+'</a>':''
}
function error(e){
  if(box.open){$('error').textContent=e.message;$('error').hidden=false}
  else notify(e.message)
}
function dialog(title,body,submit,fn){
  box.classList.remove('results')
  box.innerHTML='<div class="bar"><h2 id="title">'+esc(title)+'</h2><button type="button" data-act="close" aria-label="Close" class="flat">'+icon('close')+'</button></div><form id="form" class="flow">'+body+'<p hidden class="notice" id="error" role="alert"></p>'+(submit?'<div class="actions">'+btn('close','Cancel','flat')+'<button type="submit" class="primary">'+esc(submit)+'</button></div>':'')+'</form>'
  if(!box.open)box.showModal()
  box.scrollTop=0
  const form=$('form')
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!fn||form.dataset.busy)return
    const button=form.querySelector('[type=submit]')
    form.dataset.busy='true';button.disabled=true;button.textContent='Working…'
    $('error').hidden=true
    try{await fn(Object.fromEntries(new FormData(form)),form)}
    catch(e){if(form===$('form'))error(e);else notify(e.message)}
    finally{button.disabled=false;button.textContent=submit;delete form.dataset.busy}
  }
}
function go(next='Prospects',id=''){
  box.close();tab=next;selected=id;query='';filter='';offset=0;render();scrollTo(0,0)
}
function heading(title,sub,actions=''){
  return '<div class="bar"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div><div class="actions">'+actions+'</div></div>'
}
function avatar(p){
  const initials=p.name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()
  return '<span class="initial t'+campaign().leads.indexOf(p)%5+'">'+esc(initials)+'</span>'
}
function badge(p){
  return '<span class="badge s'+O.stages.indexOf(p.stage)+'">'+esc(blocked(p)?'Blocked':p.stage)+'</span>'
}
function row(p){
  const subtitle=tab==='Pipeline'&&p.due?'Follow up '+p.due:p.contact||p.city||p.origin
  const second=tab==='Drafts'?p.draft.subject:p.email||p.phone||O.host(p.website)||'Research needed'
  const note=p.queued?'In Sellbird review':tab==='Drafts'?'Subject':p.sample?'Example':p.email?p.status:p.phone?'Phone listed':'Find contact'
  return '<button class="lead" data-act="open" data-val="'+p.id+'"><div class="name">'+avatar(p)+'<div><b class="cut">'+esc(p.name)+'</b><small class="cut">'+esc(subtitle)+'</small></div></div><div class="reach"><span class="cut">'+esc(second)+'</span><small>'+esc(note)+'</small></div>'+badge(p)+icon('next')+'</button>'
}
function metrics(){
  const list=campaign().leads.filter(active)
  const stats=tab==='Pipeline'?
    [['Due now','Due','calendar'],['Replies','Replied','reply'],['Meetings','Meeting','people'],['Won','Won','target']]:
    [['Prospects','','people'],['With email','With email','send'],['Shortlisted','Shortlisted','target'],['Drafts','With draft','pen']]
  return '<div class="stats panel">'+stats.map(([label,key,glyph])=>'<button data-act="filter" data-val="'+key+'" class="'+(key&&filter===key?'chosen':'')+'">'+label+icon(glyph)+'<span class="num">'+list.filter(p=>matches(p,key)).length+'</span></button>').join('')+'</div>'
}
function matches(p,k){
  if(k==='Do not contact')return blocked(p)
  if(blocked(p))return false
  if(k==='Archived')return p.stage==='Archived'
  if(!active(p))return false
  if(k==='With email')return p.email
  if(k==='With draft')return p.draft
  if(k==='Due')return due(p)
  return !k||p.stage===k
}
function filtered(){
  const q=O.norm(query)
  const list=campaign().leads.filter(p=>(tab!=='Drafts'||p.draft)&&matches(p,filter)&&
    (!q||[p.name,p.city,p.contact,p.email,p.phone,p.note,p.evidence,p.website].some(s=>O.norm(s).includes(q))))
  if(tab==='Pipeline')list.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
  return list
}
function table(){
  const list=filtered()
  if(!list.length){
    const empty=filter||query
    return '<div class="flow empty"><img src="mascot-08-thinking.png" alt=""><h2>'+(empty?'No matches':tab==='Drafts'?'Write your first email':'Find your first prospects')+'</h2><p>'+(empty?'Try a different search or filter.':tab==='Drafts'?'Open a prospect and choose Write draft.':'Search a map, the US healthcare registry or your own list.')+'</p>'+(empty?btn('clear','Show all','aqua'):tab==='Drafts'?btn('nav','Browse prospects','aqua','people','Prospects'):btn('find','Find leads','primary','search'))+'</div>'
  }
  return '<div class="listhead"><span>Business</span><span>'+(tab==='Drafts'?'Draft':'Contact')+'</span><span>Stage</span><span></span></div>'+list.slice(offset,offset+30).map(row).join('')+'<div class="bar bottom"><span>'+ (offset+1)+'–'+Math.min(offset+30,list.length)+' of '+list.length+' · '+(tab==='Pipeline'?'Earliest follow-up first':'Open a business to review')+'</span>'+(offset?btn('prev','Back','flat'):'')+(offset+30<list.length?btn('next','Next','flat'):'')+btn('export','Export CSV','flat','export')+'</div>'
}
function listPage(){
  const c=campaign()
  const total=c.leads.filter(p=>active(p)&&p.stage==='Won').reduce((n,p)=>n+Number(p.value||0),0)
  const actions=tab==='Prospects'?btn('import','Import','','up')+btn('find','Find leads','primary','search'):btn('nav','Browse prospects','primary','people','Prospects')
  const extra=tab==='Pipeline'?' · $'+total.toLocaleString('en-US')+' won':''
  return heading(tab,c.name+extra,actions)+(tab==='Drafts'?'':metrics())+
    '<div class="panel"><div class="tools"><div class="search">'+icon('search')+'<input type="search" aria-label="Search prospects" id="search" placeholder="Search prospects…" value="'+esc(query)+'"></div><select id="filter" aria-label="Filter"><option value="">All active</option>'+options(['With email','With draft','Due',...O.stages,'Do not contact'],filter)+'</select>'+btn('add','Add lead','small','add')+'</div><div id="table">'+table()+'</div></div>'+
    '<div class="bar"><small>'+(c.demo?'Example workspace · Fictional contacts for practice.':'Research list · Check addresses before outreach.')+'</small>'+btn('new','New campaign','flat','add')+'</div>'+
    (c.leads.some(p=>p.origin==='OpenStreetMap')?link('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors · ODbL'):'')
}
function detail(p){
  const d=p.draft
  let body='<div class="bar">'+btn('back','Back to '+tab.toLowerCase(),'flat','back')+btn('brief','Edit campaign','flat','pen')+'</div>'+
    '<div class="panel pad flow"><div class="bar"><div class="name">'+avatar(p)+'<div><h2>'+esc(p.name)+'</h2><small>'+esc([p.contact,p.title,p.city].filter(Boolean).join(' · '))+'</small></div></div>'+badge(p)+'</div>'+
    '<div class="actions">'+(p.email?'<b>'+esc(p.email)+'</b><span class="badge">'+esc(p.sample?'Example':p.status)+'</span>':'<small>Email to research</small>')+esc(p.phone)+link(p.website,O.host(p.website))+'</div>'+
    '<div class="evidence flow"><h3>Why this prospect?</h3><p>'+esc(p.evidence||'Add one observation from their website to support a personal introduction.')+'</p><div class="bar"><small>'+esc(p.origin)+' · '+esc(p.date)+'</small>'+link(p.source,'View source')+'</div></div>'+
    '<div class="actions">'+(active(p)&&!p.sample&&p.email?btn('verify','Verify address','small','check'):'')+(active(p)&&p.website&&!p.sample?btn('research','Read website','small','search'):'')+(active(p)&&p.phone?btn('call','Call script','aqua'):'')+(!p.website&&!p.sample?link('https://www.google.com/search?q='+encodeURIComponent(p.name+' '+p.city+' official website'),'Find website'):'')+btn('edit','Edit details','flat','pen')+'</div></div>'
  if(!active(p))body+='<p class="notice">Outreach is on hold for this contact.</p>'
  else if(!d)body+='<div class="bar panel pad"><div><h3>Prepare an introduction</h3><p>Review ALO’s suggestion before using it.</p></div><div class="actions">'+(p.stage==='New'?btn('shortlist','Shortlist','','target'):'')+btn('write','Write draft','primary','pen')+'</div></div>'
  else body+='<div class="panel pad flow"><div class="bar"><h2>Email draft</h2>'+btn('copy','Copy draft','small','copy')+'</div>'+
    field('Subject','subject',d.subject,'id="subject" maxlength="180"')+area('Message','body',d.body,'id="body" maxlength="7000"')+
    '<div class="bar"><small id="words"></small><small>Edits save as you type</small></div><div class="actions">'+
    (state.ai&&ready?btn('improve','Ask ALO to rewrite','aqua','pen'):'')+btn('rewrite','Shorter','small','','short')+btn('rewrite','Softer','small','','soft')+btn('rewrite','Follow-up','small','','follow')+
    (p.previous?btn('undo','Undo rewrite','flat','back'):'')+'</div><p class="notice">'+(p.sample?'Practice draft. Create a campaign for real prospects.':p.queued?'In Sellbird for review. Edits here apply only to the local copy.':p.status==='Verified'?'Review again in Sellbird before sending.':'Write now and verify the address before adding this draft to the outbox.')+'</p>'+
    '<div class="actions">'+(p.sample?btn('new','Create campaign','primary','add'):p.queued?btn('engine','Open outbox','primary','external','outbox'):p.status==='Verified'?btn('queue','Send to review','primary','send'):p.email?btn('verify','Verify to continue','aqua','check'):btn('edit','Add an email','aqua','pen'))+'</div></div>'
  return body+'<div class="panel pad flow"><h3>Follow-up & deal</h3><div class="fields"><label>Stage<select id="stage" '+(blocked(p)?'disabled':'')+'>'+options(O.stages,p.stage)+'</select></label>'+
    field('Next follow-up','due',p.due,'id="due" type="date"')+field('Value in USD','value',p.value||'','id="value" type="number" min="0" step=".01"')+area('Notes','note',p.note,'id="note" maxlength="4000"')+'</div><div class="bar"><small>Stages track your local progress.</small>'+(!blocked(p)?btn('block','Do not contact','flat'):'')+'</div>'+
    (p.history.length?'<details><summary>Activity</summary>'+p.history.map(h=>'<p>'+esc(h.date)+' · '+esc(h.text)+'</p>').join('')+'</details>':'')+'</div>'
}
function render(){
  $('tabs').innerHTML=['Prospects','Drafts','Pipeline','Emails','Connections'].map((t,i)=>btn('nav',t,t===tab?'on':'',['people','pen','rows','send','plug'][i],t)).join('')
  $('campaign').innerHTML=icon('bag')+'<span class="cut">'+esc(campaign().name)+'</span>'+icon('down')
  const p=current()
  $('work').innerHTML=p?detail(p):tab==='Emails'?emailsPage():tab==='Connections'?connections():listPage()
  if($('search'))$('search').oninput=e=>{query=e.target.value;offset=0;$('table').innerHTML=table()}
  if($('filter'))$('filter').onchange=e=>{filter=e.target.value;offset=0;render()}
  if(p){
    if($('body')){
      function count(){$('words').textContent=p.draft.body.trim().split(/\s+/).filter(Boolean).length+' words'}
      count()
      for(const key of ['body','subject'])$(key).oninput=e=>{p.draft[key]=e.target.value;count();save()}
    }
    $('stage').onchange=e=>{O.change(p,e.target.value);save();render()}
    for(const key of ['due','note','value'])$(key).oninput=e=>{
      p[key]=key==='value'?Math.max(0,Number(e.target.value)):e.target.value;save()
    }
  }
  if(tab==='Emails'&&!p)bindEmailInputs()
  renderChat()
}

function switchTo(id){
  state.active=id;messages=[];lastSearch=null;save();go()
}
function campaigns(){
  dialog('Your campaigns',state.campaigns.map(c=>'<button type="button" class="tile" data-act="switch" data-val="'+c.id+'"><div>'+esc(c.name)+'<small>'+c.leads.length+' records · '+esc(c.brand||c.sector)+'</small></div>'+icon(c===campaign()?'check':'next')+'</button>').join('')+'<div class="actions">'+btn('new','New campaign','primary','add')+btn('brief','Edit current','flat','pen')+'</div>')
}
function brief(edit=false,added=0){
  const c=edit?campaign():O.campaign()
  dialog(added?'You saved '+added+(added===1?' clinic':' clinics'):edit?'Campaign brief':'Create a campaign',(added?'<p>Tell ALO about your business for better drafts. You can also close this window and use Edit campaign later.</p>':'')+'<div class="fields">'+field('Campaign name','name',c.name,'required maxlength="90" placeholder="Orange County contractors"',true)+
    field('Business name','brand',c.brand,'maxlength="90"')+field('Your first name','sender',c.sender,'maxlength="60"')+
    '<label>Business category<select name="sector">'+options(Object.keys(O.industries),c.sector)+'</select></label>'+
    field('City and region','place',c.place,'maxlength="120" placeholder="Fountain Valley, CA"')+
    area('We…','offer',c.offer,'maxlength="350" placeholder="help local businesses respond to inquiries after hours"')+
    area('Question to start the conversation','question',c.question,'maxlength="300" placeholder="How do you handle inquiries that come in after hours?"')+
    '</div><small>This brief guides new drafts. Your sending account is set up separately in Sellbird.</small>',edit?'Save brief':'Create campaign',data=>{
      if(!data.name.trim())throw Error('Name your campaign.')
      Object.assign(c,data)
      if(edit){save();box.close();render();return}
      state.campaigns.push(c);switchTo(c.id)
      dialog('Bring in your first prospects','<p>Search a map or the US healthcare registry, import a list or add a contact.</p>'+btn('find','Find leads','primary','search')+btn('import','Import CSV','aqua','up')+btn('add','Add one prospect','','add'))
    })
}
function leadForm(p,suggestion={}){
  const v={...p,...suggestion}
  dialog(p?'Edit prospect':'Add a prospect','<div class="fields">'+field('Business','name',v.name,'required maxlength="150"',true)+
    field('Contact name','contact',v.contact,'maxlength="100"')+field('Role','title',v.title,'maxlength="100"')+field('Work email','email',v.email,'type="email" maxlength="220"')+
    field('Phone','phone',v.phone,'maxlength="55"')+field('Website','website',v.website,'maxlength="600" placeholder="example.com"')+field('Location','city',v.city||campaign().place,'maxlength="150"')+
    area('Evidence to mention in your draft','evidence',v.evidence,'maxlength="600" placeholder="A specific observation you can support"')+field('Source link','source',v.source,'maxlength="850"',true)+'</div>',p?'Save details':'Add lead',data=>{
      const next=O.lead(data)
      if(!data.name.trim())throw Error('Add a business name.')
      if(data.website&&!next.website||data.source&&!next.source)throw Error('Check your website and source links.')
      if(next.email&&!O.emailOK(next.email))throw Error('Check the email format.')
      if(next.email&&state.blocked.includes(next.email)&&next.email!==p?.email)throw Error('This address is blocked.')
      if(next.email&&campaign().leads.some(l=>l!==p&&l.email===next.email))throw Error('This address is already in your campaign.')
      if(p){
        if(p.email!==next.email){
          if(p.queued)throw Error('Review the queued recipient in Sellbird first.')
          p.status='Unchecked'
        }
        if(p.evidence!==next.evidence||p.source!==next.source){p.date=O.today();p.origin=suggestion.source?'Website review':'Manual'}
        for(const key of Object.keys(data))p[key]=next[key]
        O.change(p,null,'Updated details')
      }else destination().leads.unshift(next)
      save();go('Prospects',p?.id||next.id)
    })
}
function download(name,text){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}))
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2200)
}
function destination(request){
  if(!campaign().demo)return campaign()
  const {place,sector}=request||campaign()
  const c=O.campaign({place,sector,name:request?sector+' · '+place:'My first campaign'})
  state.campaigns.push(c);state.active=c.id;messages=[]
  return c
}
function preview(rows,request){
  const c=campaign()
  const {accepted,skipped,invalid,excluded}=O.preview(c,rows,state.blocked)
  const limited=accepted.length>100
  const checks=accepted.slice(0,limited?8:100).map(p=>'<label>'+(limited?'':'<input name="pick" type="checkbox" value="'+p.id+'" checked>')+'<span>'+esc(p.name)+'<br><small>'+esc([p.email,p.phone,p.city].filter(Boolean).join(' · ')||'Contact to research')+'</small></span></label>').join('')
  dialog('Review '+accepted.length+' new prospects','<p class="muted">'+skipped+' duplicates · '+invalid+' incomplete or invalid · '+excluded+' blocked</p>'+(accepted.length>1&&!limited?'<div class="actions">'+btn('pick','Select all','flat','','yes')+btn('pick','Clear selection','flat','','no')+'</div>':'')+'<div class="checks flow">'+checks+'</div>'+(limited?'<p>And '+(accepted.length-8)+' more</p>':'')+(!accepted.length?btn('close','Return to list'):''),
    accepted.length?(c.demo?'Add to a new campaign':'Add to '+c.name):'',(_,form)=>{
      const chosen=new Set(new FormData(form).getAll('pick'))
      const added=limited?accepted:accepted.filter(p=>chosen.has(p.id))
      if(!added.length)throw Error('Choose at least one prospect.')
      destination(request).leads.push(...added);save();go();notify(added.length+' prospects added.')
      if(c.demo)brief(true)
    })
}
function importDialog(){
  dialog('Bring in prospects','<p>Upload a CSV or paste a table with a header. Include Company, Contact, Email, Website, City, Phone, Evidence or Source.</p><div class="actions">'+btn('file','Choose a file','aqua','up')+btn('template','Get template','flat','export')+'</div>'+
    area('Paste rows','paste','','required placeholder="Company,Email,Website"')+'<small>Addresses start unchecked. Blocked contacts and duplicates are skipped.</small>','Preview rows',data=>preview(O.parseCSV(data.paste)))
}
$('file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
    if(file.size>5000000)throw Error('Please import up to 5 MB at a time.')
    preview(O.parseCSV(await file.text()))
  }catch(e){error(e)}
}
let lastSearch=null
function searchLinks(sector,place,allowRegistry=true){
  return '<div class="actions">'+(allowRegistry&&O.specialties[sector]?btn('registry','US healthcare registry','small','people'):'')+
    btn('import','Import a list','small','up')+btn('engine','More providers','flat','external','discover')+'</div>'
}
function find(place=lastSearch?.place??campaign().place,sector=lastSearch?.sector||campaign().sector,miles=lastSearch?.miles||5){
  const radii=[2,5,10,20].map(n=>'<option value="'+n+'" '+(n===miles?'selected':'')+'>'+n+' miles</option>').join('')
  dialog('Find leads','<label>Business category<select name="sector">'+options(Object.keys(O.industries),sector)+'</select></label>'+
    field('City or county, state','place',place,'required maxlength="120" placeholder="Orange County, CA"')+
    '<label>Search radius<select name="miles">'+radii+'</select></label>'+
    '<div class="source-tip" id="searchTip"></div><div id="alternatives"></div>','Check location',async(data,form)=>{
      const request={sector:data.sector,place:data.place.trim(),miles:Number(data.miles)}
      if(!request.place)throw Error('Enter a city or county and state.')
      lastSearch=request
      let points
      try{points=await (desktop||O).locate(request.place)}
      catch{
        if(box.open&&form===$('form'))return recovery(request,null,'I couldn’t check this location. Try a city and state, or use another source.')
        return
      }
      if(!box.open||form!==$('form'))return
      if(!points.length)throw Error('No matching location. Add a state or country and try again.')
      confirmSearch(request,points)
    })
  function updateTip(){
    const selected=$('form').elements.sector.value
    $('searchTip').innerHTML=icon('search')+'<div>'+(selected==='Clinics'?'California clinics are available offline. Choose a county to search it in full or search by distance.':'I’ll confirm the location first. You choose which matches to keep.')+'</div>'
    $('alternatives').innerHTML=searchLinks(selected,place)
  }
  $('form').elements.sector.onchange=updateTip
  updateTip()
}
function confirmSearch(request,points){
  const {sector,miles}=request
  dialog('Confirm your search','<label>Location<select name="index">'+points.map((p,i)=>'<option value="'+i+'">'+esc(p.name)+'</option>').join('')+'</select></label>'+
    '<div id="coverage" class="flow"></div>'+btn('find','Edit search','flat','back'),'Search businesses',async(choice,form)=>{
      const point=points[Number(choice.index)]
      const whole=choice.scope==='county'
      const local=sector==='Clinics'&&point.state==='CA'
      const source=choice.source||'map'
      const details={...request,point,whole}
      const visible=()=>box.open&&form===$('form')
      if(local&&source==='directory'){
        try{
          const result=await O.clinicMatches(details)
          if(!visible())return
          if(result.rows.length)return clinicPreview(result,details)
          return recovery(request,point,'No licensed clinics matched this area. Increase the radius or try another source.',points)
        }catch{
          if(visible())recovery(request,point,'The clinic directory could not open. Try the map or another source.',points)
          return
        }
      }
      const button=form.querySelector('[type=submit]')
      button.textContent='Searching maps…'
      const waiting=setTimeout(()=>{if(visible())button.textContent='Trying another map…'},9000)
      let rows
      try{
        rows=await (desktop||O).search({...request,lat:point.lat,lon:point.lon})
      }catch{
        if(!visible())return
        if(local){
          const backup=await O.clinicMatches({...details,whole:false}).catch(()=>null)
          if(backup?.rows.length&&visible())return clinicPreview(backup,{...details,whole:false},true)
        }
        if(visible())return recovery(request,point,'The maps are busy. Your location and filters are saved.',points)
        return
      }finally{clearTimeout(waiting)}
      if(!visible())return
      if(!rows.length)return recovery(request,point,'No matching businesses appeared on the map. Try a wider area or another source.',points)
      preview(rows,request)
    })
  const form=$('form')
  function update(){
    const point=points[Number(form.elements.index.value)]
    const local=sector==='Clinics'&&point.state==='CA'
    const radius=esc(sector)+' within '+miles+' miles of '+esc(point.name.split(',')[0])+(point.county?'’s reference point':'')
    $('coverage').innerHTML=(local?'<label>Search source<select name="source"><option value="directory">California clinic directory · Offline</option><option value="map">OpenStreetMap · Online</option></select></label>':'')+
      (local&&point.county?'<label id="scopeLabel">Search area<select name="scope"><option value="radius">'+miles+' miles from the county reference point</option><option value="county">All of '+esc(point.county)+' County</option></select></label>':'')+
      '<div class="source-tip" id="coverageInfo"></div><small id="providerInfo"></small>'
    function scope(){
      const offline=form.elements.source?.value==='directory'
      if($('scopeLabel')){$('scopeLabel').hidden=!offline;form.elements.scope.disabled=!offline}
      const all=offline&&form.elements.scope?.value==='county'
      $('coverageInfo').innerHTML=icon('target')+'<span>'+(all?'All licensed clinics in '+esc(point.county)+' County. No radius limit.':radius+'.'+(point.county?' This circle may include nearby counties.':''))+'</span>'
      $('providerInfo').innerHTML=offline?'Uses public California licensing records. You can review office numbers before adding them.':link('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors · Up to 80 matches')
      form.querySelector('[type=submit]').textContent=offline?'Find clinics':'Search businesses'
    }
    if(form.elements.source)form.elements.source.onchange=scope
    if(form.elements.scope)form.elements.scope.onchange=scope
    scope()
  }
  form.elements.index.onchange=update
  update()
}
function recovery(request,point,message,points){
  const {sector,place,miles}=request
  const label=point?.name||place
  const api='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(sector+' near '+label)
  dialog('Try another search route','<p class="notice">'+esc(message)+'</p><div class="evidence"><b>'+esc(sector)+' · '+miles+' miles</b><p>'+esc(label)+'</p></div>'+
    (O.specialties[sector]?'<button type="button" class="aqua" id="registryRecovery">Search US healthcare by city</button><small>Choose a city and state. This registry uses city limits instead of a radius.</small>':'')+
    link(api,'Look on Google Maps')+'<small>Opens your search in a separate tab. Use Add lead to save a business you find.</small>'+
    '<div class="actions">'+btn('add','Add lead','small','add')+btn('import','Import CSV','small','up')+btn('find','Edit search','flat','pen')+'</div>',
    'Try again',()=>points?confirmSearch(request,[point]):find(place,sector,miles))
  if($('registryRecovery'))$('registryRecovery').onclick=()=>registryDialog({sector,place,point})
}
function clinicPreview(result,details,fallback=false){
  const {point,miles,whole,sector,place}=details
  const c=campaign(),selectedRows=new Set()
  const label=whole?'All of '+point.county+' County':miles+' miles from '+point.name.split(',')[0]+(point.county?'’s reference point':'')
  const siteCount=result.rows.length
  const numbers=new Set(result.rows.filter(row=>row.phone).map(row=>row.phone))
  const known=new Set(c.leads.filter(p=>p.phone).map(p=>p.phone.replace(/\D/g,'').slice(-10)))
  const types=[...new Set(result.rows.map(row=>row.kind))].sort()
  const fresh=c.demo||c.sector!==sector
  dialog('Review clinics','<div class="resultSummary"><b>'+esc(label)+'</b><p>'+siteCount+' locations · '+numbers.size+' different office numbers</p></div>'+
    (fallback?'<p class="notice">The map did not respond. These results come from the California clinic directory.</p>':'')+
    '<div class="fields tight"><label>Show<select id="reachMode"><option value="phone" '+(numbers.size?'':'disabled')+'>One per office number</option><option value="all">All locations</option></select></label>'+
    '<label>Clinic type<select id="clinicType"><option value="">All types</option>'+options(types)+'</select></label></div>'+
    '<input type="search" id="clinicQuery" placeholder="Filter by clinic, city or ZIP" aria-label="Filter clinics">'+
    '<div class="bar controls"><small id="clinicCount" role="status"></small><div class="actions">'+btn('five','Select first 5','small')+btn('none','Clear','flat')+'</div></div>'+
    '<div class="checks flow clinicList" id="clinicRows"></div>'+
    (!c.demo?'<label>Save to<select id="clinicDest"><option value="new" '+(fresh?'selected':'')+'>New campaign · Clinics</option><option value="current" '+(fresh?'':'selected')+'>'+esc(c.name)+'</option></select></label>':'<small>Selected clinics will go into a new campaign, separate from your practice examples.</small>')+
    '<small class="credit">'+link(O.cdphURL,'California Department of Public Health')+' · '+esc(result.asOf)+' · Check details before calling.</small>',
    'Add selected',()=>{
      if(!selectedRows.size)throw Error('Select at least one location.')
      const adding=result.rows.filter(row=>selectedRows.has(row.facilityId))
      const create=c.demo||$('clinicDest')?.value==='new'
      const target=create?O.campaign({name:'Clinics · '+point.name.split(',')[0],sector,place}):c
      const {accepted,skipped}=O.preview(target,adding,state.blocked)
      if(!accepted.length)throw Error('Those clinics are already in this campaign. Choose other locations.')
      target.leads.push(...accepted)
      if(create)state.campaigns.push(target)
      switchTo(target.id)
      notify(accepted.length+' added'+(skipped?' · '+skipped+' duplicates skipped':'')+'.')
      if(create)brief(true,accepted.length)
    })
  box.classList.add('results')
  const form=$('form'),submit=form.querySelector('[type=submit]')
  submit.parentElement.insertAdjacentHTML('afterbegin',btn('find','Edit search','flat','pen'))
  const rows=$('clinicRows')
  let shown=[]
  function count(){
    submit.textContent=selectedRows.size?'Add '+selectedRows.size+(selectedRows.size===1?' clinic':' clinics'):'Add selected'
    submit.disabled=!selectedRows.size
    $('clinicCount').textContent=shown.length+' matches · '+selectedRows.size+' selected'
  }
  function list(event){
    if(event&&['reachMode','clinicDest'].includes(event.target.id))selectedRows.clear()
    const byPhone=$('reachMode').value==='phone',type=$('clinicType').value,q=O.norm($('clinicQuery').value),seen=new Set()
    const existing=$('clinicDest')?.value==='current'
    const selectedPhones=new Set(result.rows.filter(r=>selectedRows.has(r.facilityId)).map(r=>r.phone))
    shown=result.rows.filter(r=>{
      if(type&&r.kind!==type||q&&!O.norm([r.name,r.city,r.note,r.phone].join(' ')).includes(q))return false
      if(!byPhone)return true
      if(!r.phone||seen.has(r.phone)||selectedPhones.has(r.phone)&&!selectedRows.has(r.facilityId)||existing&&known.has(r.phone.replace(/\D/g,'')))return false
      seen.add(r.phone);return true
    })
    rows.innerHTML=shown.map(r=>'<label class="clinic"><input type="checkbox" name="clinicPick" value="'+esc(r.facilityId)+'" '+(selectedRows.has(r.facilityId)?'checked':'')+'><span><b>'+esc(r.name)+'</b><small>'+esc(r.street+' · '+r.city)+'</small><small>'+esc(r.kind)+' · '+r.distance.toFixed(1)+' mi</small></span><b>'+esc(r.phone||'Research phone')+'</b></label>').join('')||'<p class="muted">No matches in this view. Try All locations or clear your filters.</p>'
    rows.scrollTop=0;count()
  }
  for(const key of ['reachMode','clinicType','clinicQuery','clinicDest'])if($(key))$(key).oninput=list
  rows.onchange=e=>{const t=e.target;t.checked?selectedRows.add(t.value):selectedRows.delete(t.value);count()}
  for(const act of ['five','none'])form.querySelector('[data-act='+act+']').onclick=()=>{
    if(act==='none'){selectedRows.clear();list();return}
    rows.querySelectorAll('input').forEach((input,i)=>{input.checked=input.checked||i<5;if(input.checked)selectedRows.add(input.value)})
    rows.scrollTop=0;count()
  }
  list()
  box.scrollTop=0
}
function registryDialog(context={}){
  const c=campaign(),parts=(context.place||c.place).split(',').map(s=>s.trim())
  const sector=context.sector||c.sector
  const area=context.point?.city||(/county$/i.test(parts[0])?'':parts[0])
  const stateCode=context.point?.state||(parts[1]?.length===2?parts[1]:/^california$/i.test(parts[1])?'CA':'')
  dialog('US healthcare registry','<p>Look up active organizations by practice location. Verify office details and the public-facing name before you contact anyone.</p>'+
    '<label>Practice type<select name="sector">'+options(Object.keys(O.specialties),sector)+'</select></label>'+
    '<div class="fields">'+field('City','city',area,'required maxlength="90"')+field('State code','state',stateCode,'required maxlength="2" placeholder="CA"')+'</div>'+
    '<small>CMS NPI Registry · First 80 matching records. Organization names and office numbers only. Listing does not indicate interest.</small>'+link('https://npiregistry.cms.hhs.gov/','NPI Registry'),
    'Search registry',async(data,form)=>{
      let rows
      try{rows=await (desktop||O).registry(data)}catch(e){throw Error(desktop?e.message:'Registry unavailable in this browser. Try the desktop version or check your search terms.')}
      if(!rows.length)throw Error('No active organizations matched this city and specialty.')
      if(box.open&&form===$('form'))preview(rows,{sector:data.sector,place:data.city+', '+data.state})
    })
}
function callScript(p){
  const c=campaign()
  const intro='Hi, this is '+(c.sender||'[your name]')+(c.brand?' with '+c.brand:'')+'. Is this a good time for a quick question?'
  const offer=c.offer?'We '+c.offer.replace(/[. ]+$/,'')+'. ':''
  dialog('Call guide','<h3>'+esc(p.name)+'</h3><b>'+esc(p.phone)+'</b><p class="evidence">'+esc(intro)+'</p><p>'+esc(offer+(c.question||'Who would be the best person to speak with about this?'))+'</p><small>Confirm the office and ask permission before sending anything. Log the outcome and next step in Follow-up & deal.</small>'+btn('close','Done','aqua'))
}
function improve(p){
  const c=campaign(),before=JSON.stringify(p.draft)
  dialog('Rewrite with ALO',area('What should change?','prompt','Focus on the observation and ask one short, specific question.','required maxlength="800"')+'<small>This sends your instruction, campaign brief, evidence and draft to your Sellbird model.</small>','Suggest a rewrite',async(data,form)=>{
    const response=await run('ask',{question:'Rewrite the email body only. Keep the same sender, use only supported facts and return plain text without subject or comments. Request: '+data.prompt,brief:{brand:c.brand,offer:c.offer,question:c.question},lead:{name:p.name,evidence:p.evidence,draft:p.draft}})
    if(form!==$('form')||!box.open||p!==current())return
    if(before!==JSON.stringify(p.draft)||response.answer.length>7000)throw Error('Check your original draft and try a shorter instruction.')
    review(p,{subject:p.draft.subject,body:response.answer})
  })
}
function review(p,suggestion){
  dialog('Review suggested edit','<b>'+esc(suggestion.subject)+'</b><p class="evidence note">'+esc(suggestion.body)+'</p>','Use this draft',()=>{
    p.previous=p.draft;p.draft=suggestion;O.change(p,null,'Applied rewrite');save();box.close();render()
  })
}
function write(style='first'){
  const p=current()
  if(!p||!active(p))return
  const suggestion=O.draft(campaign(),p,style)
  if(p.draft){
    review(p,suggestion)
  }else{
    p.draft=suggestion
    O.change(p,['New','Shortlisted'].includes(p.stage)?'Drafted':null,'Created draft')
    save();render();$('body')?.focus()
  }
}
const groups={
  Outbound:{company:'Your business',signals:'Targeting signals',discover:'All search providers',companies:'Companies',prospects:'People',campaigns:'Campaigns',outbox:'Review & approve',conversations:'Replies',social:'Social drafts'},
  Inbound:{leads:'Website leads',texts:'Text messages',texting:'Consent',mentions:'Brand mentions'},
  'Schedule & results':{calendar:'Calendar',numbers:'Reports',usage:'AI usage'},
  'Sending & setup':{setup:'Setup guide',inboxes:'Mailboxes',records:'Email records',controls:'Sending mode',limits:'Limits',neveremail:'Opt-outs & bounces',agent:'Agent access',events:'Webhooks',activity:'Activity',settings:'Settings',suite:'All capabilities'}
}
function connections(){
  const live=ready&&desktop.running()
  const title=ready?'Sellbird installed':desktop?'Connect Sellbird':'Browser edition'
  const description=ready?'Open the full dashboard to confirm your audience and review sending settings. You can import people back into this campaign.':desktop?'Install the pinned Sellbird engine in a separate Python environment. You decide when to connect mail and start a campaign.':'Use the desktop app for live website research, AI chat, address verification, mail and integrations. Transfer your list with Export CSV.'
  const actions=ready?btn('engine','Open Sellbird','primary','external','today')+btn('sync','Load people','aqua','reset')+btn('pause','Pause sending','small')+btn('owner','Owner dashboard','flat','plug'):btn('install',desktop?'Install engine':'Desktop setup','primary','plug')
  return heading('Connections','Sellbird handles live campaigns and mail. TNet keeps your research and drafts on this device.')+
    '<div class="panel pad flow"><div class="bar"><h2>'+title+'</h2><span class="badge">Sellbird 0.5.0</span></div><p>'+description+'</p><div class="actions">'+actions+'</div></div>'+
    '<div class="fields">'+[['company','Describe your business','Review the offer and audience.'],['inboxes','Connect your mailbox','Gmail, Microsoft 365 or SMTP.'],['signals','Choose buying signals','Decide which findings qualify a lead.'],['outbox','Review outgoing mail','Approve, edit or reject each email.']].map(([key,title,desc])=>'<button data-act="engine" data-val="'+key+'" class="tile"><div><h3>'+title+'</h3><small>'+desc+'</small></div>'+icon('next')+'</button>').join('')+'</div>'+
    (ready?'<div class="panel pad flow"><div class="bar"><h3>Live processing</h3><span id="workerStatus" class="badge">'+(live?'Running':'Stopped')+'</span></div><p>Process approved messages and replies across your Sellbird workspace while TNet is open. Independently started workers and third-party campaigns have separate controls.</p><div class="actions">'+btn(live?'stopWorker':'startWorker',live?'Stop worker':'Start live worker','small')+btn('engine','Review limits','flat','external','limits')+'</div></div>':'')+
    '<div class="panel pad flow"><h2>All Sellbird tools</h2>'+Object.entries(groups).map(([name,group])=>'<details><summary>'+name+'</summary><div class="actions">'+Object.entries(group).map(([key,label])=>btn('engine',label,'small','external',key)).join('')+'</div></details>').join('')+link('https://github.com/ethanplusai/sellbird/tree/b9787e43dd06f75fb000b42aab8cd611fd93abb4','Sellbird source · AGPL-3.0-only')+'</div>'
}

function emailField(label,key,attrs='',wide=false){
  return '<label class="'+(wide?'full':'')+'">'+esc(label)+'<input data-email-field="'+key+'" value="'+esc(emailForm[key])+'" '+attrs+'></label>'
}
function emailArea(label,key,attrs=''){
  return '<label class="full">'+esc(label)+'<textarea data-email-field="'+key+'" rows="3" '+attrs+'>'+esc(emailForm[key])+'</textarea></label>'
}
function profileField(label,key,attrs='',wide=false){
  return '<label class="'+(wide?'full':'')+'">'+esc(label)+'<input data-profile-field="'+key+'" value="'+esc(state.contactProfile[key])+'" '+attrs+'></label>'
}
function searchPanel(){
  const engines=[['duckduckgo','DuckDuckGo'],['bing','Bing'],['google','Google (may block)']]
  return '<div class="panel pad flow"><div class="bar"><h2>Search</h2><small>One location per line. Add cities, ZIPs or a state.</small></div>'+
    '<div class="fields">'+emailField('Keyword','keyword','maxlength="160" placeholder="realtors, dentist, accountant"')+
    '<label>Search engine<select data-email-field="engine">'+engines.map(([v,l])=>'<option value="'+v+'" '+(emailForm.engine===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
    emailArea('Cities / ZIPs / state','locations','maxlength="2000" placeholder="Irvine, CA\nLos Angeles, CA\n92618"')+
    emailField(emailMode==='harvest'?'Stop after results (0 = until STOP)':'Stop after messages sent (0 = until STOP)','limit','type="number" min="0" max="100000" step="1"')+
    emailField(emailMode==='harvest'?'Page limit':'Site limit','pageBudget','type="number" min="1" max="5000" step="1"')+
    emailArea('Or paste website URLs to start from','seeds','maxlength="8000" placeholder="https://www.coldwellbanker.com/city/ca/san-diego/agents"')+'</div>'+
    (emailMode==='harvest'?'<div class="actions checkline"><label><input type="checkbox" data-email-field="wantEmails" '+(emailForm.wantEmails?'checked':'')+'> Emails</label><label><input type="checkbox" data-email-field="wantPhones" '+(emailForm.wantPhones?'checked':'')+'> Phones</label></div>':'')+
    '<small>ALO reads page source, learns each business email domain, follows contact/directory links and expands city/state URL patterns. Requests are paced and capped at four at a time.</small></div>'
}
// Mirrors the main-process site-list parser so the recognized count is honest;
// the desktop re-parses the same text before crawling.
function countSites(text){
  const seen=new Set()
  for(const raw of String(text||'').split(/[\s,;]+/)){
    const token=raw.replace(/^["'([{<]+/,'').replace(/["')\]}>]+$/,'').trim()
    if(!token||token.includes('@'))continue
    const host=token.replace(/^https?:\/\//i,'').split(/[/?#]/)[0].split(':')[0].toLowerCase()
    const labels=host.split('.'),tld=labels.at(-1)
    if(labels.length<2||!/^[a-z]{2,24}$/.test(tld))continue
    if(['csv','tsv','txt','png','jpg','jpeg','gif','webp','svg','pdf','xlsx','xls','docx','doc','json','xml','zip','mp4','mp3'].includes(tld))continue
    if(!labels.every(label=>/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)))continue
    seen.add(token.replace(/\/$/,'').toLowerCase())
  }
  return seen.size
}
function sitesPanel(){
  const count=countSites(emailForm.sites)
  return '<div class="panel pad flow"><div class="bar"><h2>Websites</h2><small>Paste websites separated by commas or new lines, or upload a CSV list.</small></div>'+
    '<div class="fields">'+emailArea('Websites to capture from','sites','maxlength="60000" placeholder="https://www.coldwellbanker.com/, example.com, https://broker.example.org/agents"')+
    emailField('Stop after results (0 = until STOP)','limit','type="number" min="0" max="100000" step="1"')+
    emailField('Page limit','pageBudget','type="number" min="1" max="50000" step="1"')+'</div>'+
    '<div class="actions checkline"><button type="button" data-act="siteFile">'+icon('up')+'Upload CSV list</button>'+
    '<span id="siteCount">'+count+' website'+(count===1?'':'s')+' recognized</span>'+
    '<label><input type="checkbox" data-email-field="wantEmails" '+(emailForm.wantEmails?'checked':'')+'> Emails</label>'+
    '<label><input type="checkbox" data-email-field="wantPhones" '+(emailForm.wantPhones?'checked':'')+'> Phones</label></div>'+
    '<small>ALO stays on the websites you provide. It reads robots.txt and sitemaps to map the whole directory — agents, offices, team and contact pages in every city and state the site lists — then collects published emails and phones. Property-listing sitemaps are skipped. One big directory site can yield thousands of contacts; set a result or page limit, or press STOP when you have enough. Requests are paced and capped at four at a time.</small></div>'
}
// Progress bar + 5-minute stall warning for the three Emails modes. The
// counter is contacts found (harvest/sites) or messages sent (contact).
const STALL_MS=5*60*1000
function runCount(kind){return kind==='harvest'?harvestRun.found:contactRun.sent}
function runPages(kind){return kind==='harvest'?harvestRun.pages:contactRun.checked}
function progressLabel(kind){
  const run=kind==='harvest'?harvestRun:contactRun,count=runCount(kind),pages=runPages(kind)
  const progress=O.runProgress({found:count,limit:run.limit,pages,pageBudget:run.pageBudget})
  const pct=progress.fraction===null?null:Math.round(progress.fraction*100)
  const countNoun=kind==='harvest'?'found':'sent',pageNoun=kind==='harvest'?'Pages read':'Sites checked'
  const label=progress.basis==='limit'?count.toLocaleString('en-US')+' of '+run.limit.toLocaleString('en-US')+' '+countNoun+' ('+pct+'%)':
    progress.basis==='pages'?pageNoun+' '+pages.toLocaleString('en-US')+' of '+run.pageBudget.toLocaleString('en-US')+' ('+pct+'%) · '+count.toLocaleString('en-US')+' '+countNoun:
    count.toLocaleString('en-US')+' '+countNoun+' so far'
  return {pct,label}
}
function progressHtml(kind){
  const run=kind==='harvest'?harvestRun:contactRun
  if(!run.running)return ''
  const {pct,label}=progressLabel(kind)
  return '<div class="run-progress"><div class="run-progress-track'+(pct===null?' indeterminate':'')+'" id="'+kind+'Progress" role="progressbar" aria-label="Run progress" aria-valuemin="0" aria-valuemax="100"'+
    (pct===null?'':' aria-valuenow="'+pct+'"')+'><div class="run-progress-fill" id="'+kind+'ProgressFill" style="width:'+(pct??35)+'%"></div></div>'+
    '<small id="'+kind+'ProgressLabel">'+esc(label)+'</small></div>'
}
function stallHtml(kind){
  const run=kind==='harvest'?harvestRun:contactRun
  if(!run.running)return ''
  const noun=kind==='harvest'?'contacts':'messages sent'
  return '<div class="stall-warning" id="'+kind+'Stall" role="alert" '+(run.stalled?'':'hidden')+'><span>No new '+noun+
    ' in 5 minutes — something might be wrong. Consider stopping.</span>'+
    '<button type="button" class="primary" data-act="'+kind+'Stop">Stop</button></div>'
}
function updateProgressDom(kind){
  const run=kind==='harvest'?harvestRun:contactRun
  const banner=$(kind+'Stall')
  if(banner)banner.hidden=!run.stalled||!run.running
  const bar=$(kind+'Progress')
  if(!bar)return
  const {pct,label}=progressLabel(kind)
  bar.classList.toggle('indeterminate',pct===null)
  if(pct===null)bar.removeAttribute('aria-valuenow')
  else bar.setAttribute('aria-valuenow',String(pct))
  const fill=$(kind+'ProgressFill')
  if(fill)fill.style.width=(pct??35)+'%'
  if($(kind+'ProgressLabel'))$(kind+'ProgressLabel').textContent=label
}
function noteCounterIncrease(kind,count){
  const run=kind==='harvest'?harvestRun:contactRun
  if(count>runCount(kind)){run.lastIncreaseAt=Date.now();run.stalled=false}
}
function checkStalls(){
  for(const kind of ['harvest','contact']){
    const run=kind==='harvest'?harvestRun:contactRun
    const stalled=O.runStalled({running:run.running,lastIncreaseAt:run.lastIncreaseAt,now:Date.now(),stallMs:STALL_MS})
    if(stalled!==run.stalled){run.stalled=stalled;updateProgressDom(kind)}
  }
}
setInterval(checkStalls,1000)
function harvestRowsHtml(){
  if(!harvestRun.rows.length)return '<p class="muted">Results will appear here live as ALO finds them.</p>'
  return harvestRun.rows.slice(-300).reverse().map(r=>'<div class="live-row"><div><b>'+esc(r.email||r.phone)+'</b><small>'+esc([r.name,r.company,r.city].filter(Boolean).join(' · '))+'</small></div><div><span>'+esc(r.email&&r.phone?r.phone:r.via||'')+'</span><small>'+link(r.source,'Source page')+'</small></div></div>').join('')+
    (harvestRun.rows.length>300?'<p class="muted">Showing the latest 300 of '+harvestRun.rows.length+'. Export or save the list for all results.</p>':'')
}
function harvestPanel(){
  const sites=emailMode==='sites'
  return '<div class="panel pad flow"><div class="bar"><div><h2>'+(sites?'From websites':'Emails &amp; phones')+'</h2><p>'+
    (sites?'ALO deep-crawls each website — sitemaps, directory pages, every city and state the site lists — and collects published emails and phone numbers.':
      'Search, open result pages, and collect published emails and phone numbers.')+'</p></div><div class="actions">'+
    (harvestRun.running?'<button type="button" class="primary" data-act="harvestStop">STOP</button>':
      '<button type="button" class="primary" data-act="harvestStart" '+(desktop?'':'disabled')+'>Start collecting</button>')+'</div></div>'+
    '<div class="counter-grid"><div><span>Found</span><b id="harvestFound">'+harvestRun.found+'</b><small id="harvestSplit">'+harvestRun.emails+' emails · '+harvestRun.phones+' phones</small></div><div><span>Pages read</span><b id="harvestPages">'+harvestRun.pages+'</b></div><div><span>Queued</span><b id="harvestQueued">'+harvestRun.queued+'</b></div><div><span>Skipped pages</span><b id="harvestErrors">'+harvestRun.errors+'</b></div></div>'+
    progressHtml('harvest')+stallHtml('harvest')+
    '<p class="status-line" id="harvestStatus">'+esc(harvestRun.status)+'</p>'+
    '<div class="actions"><button type="button" data-act="harvestExport" '+(harvestRun.rows.length?'':'disabled')+'>Export CSV</button><button type="button" class="aqua" data-act="harvestSave" '+(harvestRun.rows.length&&!harvestRun.running?'':'disabled')+'>Save as list</button></div>'+
    '<div class="live-list" id="harvestRows">'+harvestRowsHtml()+'</div></div>'
}
function contactLogHtml(){
  if(!contactRun.log.length)return '<p class="muted">Each site ALO checks will be logged here: sent, skipped, or failed — with the reason.</p>'
  return contactRun.log.slice(-300).reverse().map(r=>'<div class="live-row"><div><b>'+esc(r.site||r.url)+'</b><small>'+esc(r.reason)+'</small></div><div><span class="badge">'+esc(r.status)+'</span><small>'+link(r.url,'Contact page')+'</small></div></div>').join('')+
    (contactRun.log.length>300?'<p class="muted">Showing the latest 300 of '+contactRun.log.length+' sites checked.</p>':'')
}
function contactPanel(){
  const p=state.contactProfile,ready=desktop&&p.name.trim()&&p.email.trim()&&p.phone.trim()&&p.message.trim()&&!contactRun.running
  return '<div class="panel pad flow"><div class="bar"><div><h2>Contact pages</h2><p>Find each site’s contact page, fill the form with your saved message, and submit it.</p></div><div class="actions">'+
    (contactRun.running?'<button type="button" class="primary" data-act="contactStop">STOP</button>':
      '<button type="button" class="primary" id="contactGo" data-act="contactStart" '+(ready?'':'disabled')+'>GO</button>')+'</div></div>'+
    '<div class="fields">'+profileField('Your name','name','maxlength="120" autocomplete="name"')+
    profileField('Your email','email','type="email" maxlength="220" autocomplete="email"')+
    profileField('Your phone','phone','type="tel" maxlength="55" autocomplete="tel"')+
    '<label class="full">Message<textarea data-profile-field="message" rows="5" maxlength="7000" placeholder="Write the message ALO should send through each contact form…">'+esc(p.message)+'</textarea></label></div>'+
    '<small>Your profile and message save on this device. GO stays disabled until name, email, phone and message are filled. CAPTCHA forms and forms with no message box are skipped and logged.</small>'+
    '<div class="counter-grid"><div><span>Sent</span><b id="contactSent">'+contactRun.sent+'</b></div><div><span>Skipped</span><b id="contactSkipped">'+contactRun.skipped+'</b></div><div><span>Failed</span><b id="contactFailed">'+contactRun.failed+'</b></div><div><span>Sites checked</span><b id="contactChecked">'+contactRun.checked+'</b></div></div>'+
    progressHtml('contact')+stallHtml('contact')+
    '<p class="status-line" id="contactStatus">'+esc(contactRun.status)+'</p>'+
    '<div class="live-list" id="contactLog">'+contactLogHtml()+'</div></div>'
}
function emailsPage(){
  return heading('Emails','Collect published emails and phones, or send your message through company contact pages.')+
    '<div class="segmented" role="tablist" aria-label="Email tools">'+
    '<button type="button" data-act="emailMode" data-val="harvest" class="'+(emailMode==='harvest'?'on':'')+'">Emails &amp; phones</button>'+
    '<button type="button" data-act="emailMode" data-val="sites" class="'+(emailMode==='sites'?'on':'')+'">From websites</button>'+
    '<button type="button" data-act="emailMode" data-val="contact" class="'+(emailMode==='contact'?'on':'')+'">Contact pages</button></div>'+
    (!desktop?'<p class="notice">Live web collecting and contact-form sending run in the desktop app. Your search and message can be prepared here.</p>':'')+
    (emailMode==='sites'?sitesPanel():searchPanel())+(emailMode==='contact'?contactPanel():harvestPanel())
}
function bindEmailInputs(){
  document.querySelectorAll('[data-email-field]').forEach(input=>{
    input.oninput=()=>{
      const key=input.dataset.emailField
      emailForm[key]=input.type==='checkbox'?input.checked:['limit','pageBudget'].includes(key)?Number(input.value):input.value
      if(key==='sites'&&$('siteCount')){
        const count=countSites(emailForm.sites)
        $('siteCount').textContent=count+' website'+(count===1?'':'s')+' recognized'
      }
    }
  })
  const picker=$('siteFile')
  if(picker)picker.onchange=async e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(!file)return
    try{
      if(file.size>5000000)throw Error('Please upload up to 5 MB at a time.')
      const text=await file.text()
      emailForm.sites=(emailForm.sites.trim()?emailForm.sites.trim()+'\n':'')+text.trim()
      render()
      notify(countSites(emailForm.sites)+' websites recognized from '+file.name+'.')
    }catch(err){error(err)}
  }
  document.querySelectorAll('[data-profile-field]').forEach(input=>{
    input.oninput=()=>{
      state.contactProfile[input.dataset.profileField]=input.value;save()
      const go=$('contactGo'),p=state.contactProfile
      if(go)go.disabled=!(desktop&&p.name.trim()&&p.email.trim()&&p.phone.trim()&&p.message.trim()&&!contactRun.running)
    }
  })
}
function webOptions(){
  return {mode:emailMode==='sites'?'sites':'search',sites:emailForm.sites,
    keyword:emailForm.keyword,locations:emailForm.locations,engine:emailForm.engine,
    limit:Number(emailForm.limit)||0,pageBudget:Number(emailForm.pageBudget)||500,seeds:emailForm.seeds,
    wantEmails:!!emailForm.wantEmails,wantPhones:!!emailForm.wantPhones}
}
async function startHarvest(){
  if(!desktop)return notify('Open the desktop app to collect from the web.')
  if(emailMode==='sites'&&!countSites(emailForm.sites))return notify('Paste at least one website, or upload a CSV list.')
  if(emailMode!=='sites'&&!emailForm.keyword.trim()&&!emailForm.seeds.trim())return notify('Add a keyword or paste a website URL.')
  if(!emailForm.wantEmails&&!emailForm.wantPhones)return notify('Choose emails, phones, or both.')
  const options=webOptions()
  harvestRun={id:'',running:true,rows:[],found:0,emails:0,phones:0,pages:0,queued:0,errors:0,status:'Starting…',
    limit:options.limit,pageBudget:options.pageBudget,lastIncreaseAt:Date.now(),stalled:false}
  render()
  try{harvestRun.id=(await desktop.startHarvest(options)).id}
  catch(e){harvestRun.running=false;harvestRun.stalled=false;harvestRun.status=e.message;render()}
}
async function startContact(){
  if(!desktop)return notify('Open the desktop app to send through contact pages.')
  if(!emailForm.keyword.trim()&&!emailForm.seeds.trim())return notify('Add a keyword or paste a website URL.')
  const options=webOptions()
  contactRun={id:'',running:true,log:[],sent:0,skipped:0,failed:0,checked:0,queued:0,status:'Starting…',
    limit:options.limit,pageBudget:options.pageBudget,lastIncreaseAt:Date.now(),stalled:false}
  render()
  try{contactRun.id=(await desktop.startContact({...options,profile:state.contactProfile})).id}
  catch(e){contactRun.running=false;contactRun.stalled=false;contactRun.status=e.message;render()}
}
function updateHarvestDom(){
  if($('harvestFound'))$('harvestFound').textContent=harvestRun.found
  if($('harvestSplit'))$('harvestSplit').textContent=harvestRun.emails+' emails · '+harvestRun.phones+' phones'
  if($('harvestPages'))$('harvestPages').textContent=harvestRun.pages
  if($('harvestQueued'))$('harvestQueued').textContent=harvestRun.queued
  if($('harvestErrors'))$('harvestErrors').textContent=harvestRun.errors
  if($('harvestStatus'))$('harvestStatus').textContent=harvestRun.status
  updateProgressDom('harvest')
  if($('harvestRows'))$('harvestRows').innerHTML=harvestRowsHtml()
}
function updateContactDom(){
  if($('contactSent'))$('contactSent').textContent=contactRun.sent
  if($('contactSkipped'))$('contactSkipped').textContent=contactRun.skipped
  if($('contactFailed'))$('contactFailed').textContent=contactRun.failed
  if($('contactChecked'))$('contactChecked').textContent=contactRun.checked
  if($('contactStatus'))$('contactStatus').textContent=contactRun.status
  updateProgressDom('contact')
  if($('contactLog'))$('contactLog').innerHTML=contactLogHtml()
}
function webEvent(event){
  if(event.kind==='harvest'){
    if(!harvestRun.running&&event.type!=='done'&&event.type!=='error')return
    harvestRun.id=event.id||harvestRun.id
    if(event.type==='row'){
      noteCounterIncrease('harvest',event.found)
      harvestRun.rows.push(event.row);harvestRun.found=event.found;harvestRun.pages=event.pages;harvestRun.queued=event.queued
      if(event.row.email)harvestRun.emails++
      if(event.row.phone)harvestRun.phones++
    }
    if(event.type==='progress'){noteCounterIncrease('harvest',event.found);harvestRun.pages=event.pages;harvestRun.queued=event.queued;harvestRun.found=event.found;harvestRun.status=event.message}
    if(event.type==='status'||event.type==='warning')harvestRun.status=event.message
    if(event.type==='warning')harvestRun.errors++
    if(event.type==='done'||event.type==='error'){
      harvestRun.running=false;harvestRun.stalled=false
      if(event.type==='done'){harvestRun.found=event.found;harvestRun.pages=event.pages;harvestRun.errors=event.errors;
        if(Number.isFinite(event.emails))harvestRun.emails=event.emails
        if(Number.isFinite(event.phones))harvestRun.phones=event.phones
        harvestRun.status=event.stopped?'Stopped. '+event.found+' results collected.':'Done. '+event.found+' results collected from '+event.pages+' pages.'}
      else harvestRun.status=event.message
      if(tab==='Emails')render();else notify(harvestRun.status)
      return
    }
    updateHarvestDom();return
  }
  if(event.kind==='contact'){
    if(!contactRun.running&&event.type!=='done'&&event.type!=='error')return
    contactRun.id=event.id||contactRun.id
    if(event.type==='log')contactRun.log.push(event.entry)
    if(event.type==='log'||event.type==='progress'){
      noteCounterIncrease('contact',event.sent)
      contactRun.checked=event.checked;contactRun.sent=event.sent;contactRun.skipped=event.skipped;contactRun.failed=event.failed;contactRun.queued=event.queued
      if(event.message)contactRun.status=event.message
    }
    if(event.type==='status'||event.type==='warning')contactRun.status=event.message
    if(event.type==='done'||event.type==='error'){
      contactRun.running=false;contactRun.stalled=false
      if(event.type==='done'){contactRun.sent=event.sent;contactRun.skipped=event.skipped;contactRun.failed=event.failed;contactRun.checked=event.checked;contactRun.status=event.stopped?'Stopped. '+event.sent+' messages sent.':'Done. '+event.sent+' messages sent, '+event.skipped+' skipped, '+event.failed+' failed.'}
      else contactRun.status=event.message
      if(tab==='Emails')render();else notify(contactRun.status)
      return
    }
    updateContactDom()
  }
}
if(desktop?.onWebEvent)desktop.onWebEvent(webEvent)
function harvestCsv(){
  const cols=['name','company','email','phone','website','city','source','via']
  const quoted=v=>'"'+String(v??'').replace(/^\s*[=+\-@]/,s=>"'"+s).replaceAll('"','""')+'"'
  return '\uFEFF'+[cols.join(','),...harvestRun.rows.map(r=>cols.map(k=>quoted(r[k])).join(','))].join('\r\n')
}
function saveHarvestList(){
  if(!harvestRun.rows.length)return
  const place=emailForm.locations.split(/\n|;/)[0]?.trim()||''
  const firstSite=emailMode==='sites'?harvestRun.rows.find(r=>r.website)?.website:''
  const name=(emailMode==='sites'?(firstSite?O.host(firstSite):'Websites'):
    (emailForm.keyword.trim()||'Web results')+(place?' · '+place:''))+' · Emails'
  const c=O.campaign({name:name.slice(0,90),sector:campaign().sector,place,
    brand:campaign().demo?'':campaign().brand,sender:campaign().demo?'':campaign().sender,
    offer:campaign().demo?'':campaign().offer,question:campaign().demo?'':campaign().question})
  const seen=new Set();let blockedCount=0
  for(const r of harvestRun.rows){
    if(r.email&&state.blocked.includes(r.email)){blockedCount++;continue}
    const key=r.email?'e:'+r.email:'p:'+r.phone
    if(seen.has(key))continue
    seen.add(key)
    c.leads.push(O.lead({name:r.company||r.name||O.host(r.website),contact:r.company&&r.name!==r.company?r.name:'',
      email:r.email,phone:r.phone,website:r.website,city:r.city||place,source:r.source,
      origin:'Emails harvest',note:'Collected from '+r.source+(r.via?' · '+r.via:'')}))
  }
  if(!c.leads.length)return notify('No unblocked results to save.')
  state.campaigns.push(c);switchTo(c.id)
  notify(c.leads.length+' prospects saved as a list'+(blockedCount?' · '+blockedCount+' blocked skipped':'')+'.')
}

const github='https://github.com/transformaiton-ai/tnet-outreach'
function setup(){
  if(!desktop)return dialog('Desktop setup','<p>Paste this into Claude Code or Codex on your computer.</p><p class="evidence">Setup github.com/transformaiton-ai/tnet-outreach</p>'+link(github,'GitHub project')+'<small>Use Export CSV to transfer your prospect list. This browser keeps its own workspace.</small>'+btn('close','Got it','aqua'))
  dialog('Install Sellbird','<p>Download the pinned engine and dependencies from GitHub and PyPI. You’ll need Python 3.11 or newer. Installation can take several minutes.</p><p>On Windows, use Claude for model calls. macOS and Linux also support Codex CLI 0.159.3 in this engine version. Verification providers may use credits.</p>','Install engine',async()=>{
    await desktop.install();ready=true;go('Connections');notify('Sellbird installed. Start with your business profile.')
  })
}
async function run(task,data={}){
  const output=await desktop.run(task,data)
  if(!output||output.error)throw Error(output?.error||'No response from Sellbird.')
  return output
}
async function progress(title,task,data){
  dialog(title,'<p>Working with Sellbird…</p>')
  const form=$('form')
  try{return await run(task,data)}
  finally{if(form===$('form'))box.close()}
}
async function engine(action,key,p){
  if(!ready)return setup()
  if(action==='engine')return progress('Opening your dashboard','open',{tab:key})
  if(action==='sync'){
    const result=await progress('Loading people','people')
    if(result.rows.length)return preview(result.rows)
    return notify('No eligible contacts in the latest 200 Sellbird records.')
  }
  if(action==='pause')return dialog('Pause native email?','<p>Existing Instantly campaigns have their own controls in Instantly.</p>','Pause sending',async()=>{await run('pause');box.close();notify('Native email paused.')})
  if(!p||p.sample||!active(p))return
  if(action==='research'){
    const result=await progress('Reading public pages','research',{website:p.website})
    if(p!==current())return
    dialog('Review website findings','<p>'+result.pages+' pages checked. Match each address to the person or office before using it.</p><label>Published address<select name="mail"><option value="">Keep current</option>'+options(result.emails.map(e=>e.email))+'</select></label><label>Named staff<select name="person"><option value="">Keep current</option>'+result.people.map((v,i)=>'<option value="'+i+'">'+esc(v.name+' · '+v.title)+'</option>').join('')+'</select></label>'+
      result.emails.map(e=>link(e.source,e.email)).join('')+result.people.map(e=>link(e.source,e.name)).join('')+'<small>Verify published addresses before outreach.</small>','Review details',data=>{
        const person=result.people[data.person],mail=result.emails.find(e=>e.email===data.mail)
        leadForm(p,{email:mail?.email||p.email,contact:person?.name||p.contact,title:person?.title||p.title,source:p.source||person?.source||mail?.source||p.website})
      })
  }
  if(action==='verify')return dialog('Check email address','<p>Check '+esc(p.email)+' with Sellbird. Your configured checker may use a credit.</p>','Check address',async()=>{
    const email=p.email,result=await run('verify',{email})
    if(email!==p.email)throw Error('The address changed. Check it again.')
    p.status=result.status;O.change(p,null,'Verification · '+result.status);save();box.close();render();notify(result.message)
  })
  if(action==='queue'&&p.draft&&p.status==='Verified'&&!p.queued){
    const snapshot=JSON.stringify(p)
    return dialog('Send this draft to review?','<b>'+esc(p.email)+'</b><p>'+esc(p.draft.subject)+'</p><p class="note evidence">'+esc(p.draft.body)+'</p><small>Sellbird rechecks the address, which may use a credit. Review and approve the email separately in the outbox.</small>','Add to review queue',async()=>{
      if(snapshot!==JSON.stringify(p)||!active(p))throw Error('Review the latest changes first.')
      const response=await run('queue',{email:p.email,name:p.name,draft:p.draft,contact:p.contact,title:p.title,phone:p.phone})
      p.queued=response.item;O.change(p,null,'Added to Sellbird for human review');save();box.close();render()
    })
  }
}

function recommended(){
  const list=campaign().leads.filter(p=>active(p)&&!p.queued&&['New','Shortlisted','Drafted'].includes(p.stage))
  return list.sort((a,b)=>O.priority(b)-O.priority(a))[0]
}
function explain(p){
  if(!active(p))return 'This contact is on hold.'
  if(p.stage==='Won')return 'You marked this deal won. Record its value and any next steps below.'
  return (p.evidence?'You have a specific detail for the opening line. ':'Check the website for a detail you can use in the opening line. ')+
    (p.sample?'This is a fictional example.':p.status==='Verified'?'The address passed the last check.':p.email?'The address still needs a successful check.':'Find a published business email or call to ask who handles this.')+
    ' Buying interest is unknown.'
}
function renderChat(){
  const p=current(),c=campaign(),top=recommended()
  const context=p?.id||tab
  $('pose').src=p?.stage==='Won'?'mascot-03-celebrate.png':p?'mascot-08-thinking.png':'mascot-01-hello.png'
  $('mode').innerHTML=(ready&&state.ai?'AI chat':'Guided mode')+icon('down')
  const intro=p?(active(p)?(p.draft?'I can suggest a shorter draft or schedule a follow-up. You control what goes out.':explain(p)):explain(p)):
    tab==='Emails'?'Search a keyword and city, capture every email and phone from whole websites, or save your message and send it through contact pages. Google may block automated search; DuckDuckGo is the safer default.':
    tab==='Connections'?'Start with your business profile. Then connect a mailbox and check that human approval is turned on.':
    tab==='Pipeline'?c.leads.filter(p=>active(p)&&due(p)).length+' follow-ups due. Log replies and meetings here to see how your campaign is doing.':
    tab==='Drafts'?'Choose a draft to edit. Check the opening line against your source before you use it.':
    top?'I’d start with '+top.name+'. '+explain(top):'Tell me who you want to reach, like “Find dentists in Irvine, CA”. You can also import a spreadsheet.'
  const first=tab==='Prospects'&&!p&&top?btn('open','Review '+top.name,'aqua','next',top.id):''
  $('chat').innerHTML='<div class="bubble">'+esc(intro)+first+'</div>'+messages.filter(m=>m.context===context).map(m=>'<div class="bubble'+(m.user?' user':'')+'">'+esc(m.text)+'</div>').join('')
  $('chat').scrollTop=$('chat').scrollHeight
  const hints=p&&active(p)?['Why this lead?',p.draft?'Make it shorter':'Write a draft','Follow up tomorrow']:
    tab==='Emails'?['Find emails','From websites','Contact pages']:tab==='Connections'?['How do I verify emails?','How does sending work?']:['Who should I start with?','Find more leads','What’s due?']
  $('ideas').innerHTML=hints.map(v=>btn('ask',v,'','',v)).join('')
}
async function ask(text){
  text=text.trim()
  if(!text)return
  const q=O.norm(text),p=current(),context=p?.id||tab,c=campaign(),top=recommended()
  const reply=text=>{messages.push({context,text});renderChat()}
  messages.push({user:true,text,context});messages=messages.slice(-50);renderChat()
  const action=()=>{if(p&&active(p))return true;reply('Open an active prospect first.');return false}
  if(/call script|call guide|what.*say.*phone/.test(q)&&p&&active(p))return callScript(p)
  if(/^(?:show |start |take |replay )?(?:the |a )?(?:guided |quick )?(?:tour|tutorial|walkthrough)/.test(q))return startTour()
  if(/from websites|website list|whole website|entire website|capture.*website/.test(q)){
    emailMode='sites';if(Number(emailForm.pageBudget)<=500)emailForm.pageBudget=5000;go('Emails')
    return reply('Paste websites or upload a CSV list, set a limit, then start collecting. I read each site’s sitemaps and directory pages — every city and state it lists — and collect published emails and phones until your limit or STOP.')
  }
  if(/find emails|collect|harvest|contact pages?|emails & phones/.test(q)){
    emailMode=/contact page/.test(q)?'contact':'harvest';go('Emails')
    return reply(emailMode==='contact'?'Save your name, email, phone and message, choose the search, then press GO. I log every site as sent, skipped or failed.':'Choose a keyword, cities and engine, then start collecting. I read page source, learn each business domain, and follow directory links until your limit or STOP.')
  }
  if(/registry|npi/.test(q))return registryDialog()
  if(/^(find|look for|search|show me) /.test(q)&&!/draft|due|pipeline|shortlist/.test(q)){
    const sector=Object.keys(O.industries).find(k=>q.includes(k.toLowerCase().replace(/s$/,'')))
    const distance=text.match(/\b(20|10|5|2)\s*(?:mi|miles?)\b/i)
    const place=text.match(/\bwithin\s+\d+\s+(?:miles?|mi)\s+of\s+(.+)$/i)?.[1]?.replace(/[?.!]$/,'')||text.split(/\s+(?:in|near|around|of)\s+/i)[1]?.replace(/\s+(?:within|in a)\s+.*$/i,'').replace(/[?.!]$/,'')
    reply('Check the category and location, then review the results before saving.')
    return find(place||c.place,sector||c.sector,Number(distance?.[1]||5))
  }
  if(/who should|prioriti|best lead|where.*start|rank.*lead/.test(q)){
    return reply(top?top.name+' looks easiest to research first. '+explain(top)+' I rank available evidence, names, sources and email readiness.':'Add prospects or check your follow-ups in Pipeline.')
  }
  if(/due|show.*pipeline/.test(q)){
    const list=c.leads.filter(l=>active(l)&&due(l))
    if(!list.length)return reply('No follow-ups are due. Set a date inside any prospect.')
    go('Pipeline');filter='Due';render();messages.push({context:'Pipeline',text:'Showing '+list.length+' due now, earliest first.'});renderChat();return
  }
  if(/why.*(lead|prospect|this)/.test(q))return reply(p?explain(p):'Choose a prospect to see the supporting evidence.')
  if(/tomorrow|remind me|schedule.*follow/.test(q)){
    if(!action())return
    if(p.stage==='Won')return reply('Won deals are excluded from reminders.')
    const days=Number(q.match(/in (\d{1,3}) days?/)?.[1]||1)
    p.due=O.today(days);O.change(p,null,'Reminder set for '+p.due);save();render()
    return reply('Reminder set for '+p.due+' in Pipeline. No email is scheduled.')
  }
  if(/^(please )?(shortlist|add.*shortlist)/.test(q)){
    if(!action())return
    if(p.stage!=='New')return reply('The current stage is '+p.stage+'. You can change it in Follow-up & deal.')
    O.change(p,'Shortlisted');save();render();return reply('Added to your shortlist.')
  }
  if(/^(write|draft|compose|make it|shorten|rewrite|create .*draft|follow[- ]up)/.test(q)&&(!state.ai||['write a draft','make it shorter','make it softer','write a follow-up'].includes(q))){
    if(!action())return
    const old=p.draft
    write(/short/.test(q)?'short':/soft|friendl/.test(q)?'soft':/follow/.test(q)?'follow':'first')
    return reply(old?'Compare the suggestion with your draft before accepting it.':'Your draft is ready to edit. Check the details and add your signature.')
  }
  if(/^(new campaign|create (a )?campaign|start (a )?campaign)/.test(q))return brief()
  if(/^import/.test(q))return importDialog()
  if(/verify|verification/.test(q))return reply('Install Sellbird in Connections and set up a verifier. Open a prospect with a work email and choose Verify address. Each check may use a credit.')
  if(/^(send|email them|how does sending)/.test(q))return reply('I can prepare drafts. To send, verify the address, add the draft to review, then open the Sellbird outbox and approve it yourself.')
  if(ready&&state.ai){
    const pending={context,text:'Thinking…'}
    messages.push(pending);renderChat()
    try{
      const history=messages.filter(m=>m.context===context&&m!==pending).slice(-7,-1).map(({user,text})=>({user:!!user,text}))
      const result=await run('ask',{question:text,history,brief:{brand:c.brand,offer:c.offer,question:c.question,sector:c.sector,place:c.place},lead:p?{name:p.name,stage:p.stage,status:p.status,evidence:p.evidence,draft:p.draft}:null,count:c.leads.filter(active).length})
      pending.text=result.answer
    }catch(e){pending.text=e.message}
    renderChat();return
  }
  reply('In guided mode I can find businesses, explain priorities, write drafts and set reminders. Try “Find plumbers in Anaheim, CA” or switch to AI chat in the mode menu for open questions.')
}
function mode(){
  dialog('Chat with ALO','<h3>Guided mode</h3><p>Use built-in actions and draft templates on this device. Searches contact public map services.</p>'+btn('guided','Use guided mode','aqua')+
    '<h3>AI chat with Sellbird</h3><p>For open questions, send your message, recent chat, campaign brief, selected business, evidence and draft to your configured model. This may consume your model allowance. Guided actions remain available.</p>'+btn(ready?'ai':'install',ready?'Enable AI chat':'Set up Sellbird','primary'))
}
function preventContact(p){
  const sync=ready&&p.email&&!p.sample
  dialog('Block this contact?','<p>'+esc(p.name)+' will be removed from active lists. '+(p.email?'This address will be blocked across local campaigns.':'This block applies to this record.')+'</p><p>'+(sync?'The address will also be added to Sellbird’s suppression list.':'Separately block any existing campaigns in your sending provider.')+' This cannot be undone here.</p>','Block contact',async()=>{
    p.blocked=true
    if(p.email&&!state.blocked.includes(p.email))state.blocked.push(p.email)
    O.change(p,'Archived','Do not contact');save();render()
    if(sync){
      try{await run('suppress',{email:p.email})}
      catch{throw Error('Blocked locally. Could not sync. Pause sending and add this address in Sellbird before resuming.')}
    }
    go();notify('Contact blocked.')
  })
}
function help(){
  dialog('Getting started',btn('tour','Replay ALO’s five-step tour','aqua','help')+'<h3>1. Choose your audience</h3><p>Use the campaign menu to describe your offer. Find leads by location or import a spreadsheet.</p><h3>2. Check the evidence</h3><p>Open a prospect and add a fact you can support. Ask ALO for a draft and edit it in place.</p><h3>3. Review before outreach</h3><p>Use Emails to collect published emails/phones by search or from whole websites, or send through contact pages. Each run shows a progress bar and counter, and warns you if nothing new arrives for 5 minutes. Use Connections for research, verification, mail and replies. Log meetings and deal values in Pipeline. Local stages are manual.</p>'+link(github+'#readme','Setup and source code')+link('https://www.transformaiton.net/tools/tnet-outreach','TNet Outreach help page')+'<small>TNet Outreach 0.4.4 · AGPL-3.0-only · Includes work by Sellbird contributors.</small>')
}
async function handle(a,v){
  const p=current()
  switch(a){
    case 'campaign':return campaigns()
    case 'new':return brief()
    case 'brief':return brief(true)
    case 'switch':return switchTo(v)
    case 'nav':return go(v)
    case 'emailMode':
      emailMode=v
      // A whole directory site needs a bigger page budget than a search.
      if(v==='sites'&&Number(emailForm.pageBudget)<=500)emailForm.pageBudget=5000
      return render()
    case 'siteFile':return $('siteFile').click()
    case 'harvestStart':return startHarvest()
    case 'harvestStop':harvestRun.status='Stopping…';harvestRun.stalled=false;updateHarvestDom();return desktop?.stopWebRun(harvestRun.id)
    case 'contactStart':return startContact()
    case 'contactStop':contactRun.status='Stopping…';contactRun.stalled=false;updateContactDom();return desktop?.stopWebRun(contactRun.id)
    case 'harvestExport':return download('emails-'+O.today()+'.csv',harvestCsv())
    case 'harvestSave':return saveHarvestList()
    case 'open':return go(tab==='Connections'?'Prospects':tab,v)
    case 'back':return go(tab)
    case 'close':return box.close()
    case 'clear':return go(tab)
    case 'filter':filter=filter===v?'':v;offset=0;return render()
    case 'prev':case 'next':offset=Math.max(0,offset+(a==='next'?30:-30));render();return scrollTo(0,0)
    case 'add':return leadForm()
    case 'edit':return leadForm(p)
    case 'block':return preventContact(p)
    case 'shortlist':O.change(p,'Shortlisted');save();return render()
    case 'write':return write()
    case 'call':return callScript(p)
    case 'improve':return improve(p)
    case 'rewrite':return write(v)
    case 'undo':p.draft=p.previous;delete p.previous;O.change(p,null,'Restored previous draft');save();return render()
    case 'copy':
      try{await navigator.clipboard.writeText('Subject: '+p.draft.subject+'\n\n'+p.draft.body);notify('Draft copied.')}
      catch{$('body').select();notify('Copy the selected message using your keyboard.')}
      return
    case 'export':{
      const rows=filtered().filter(l=>!blocked(l))
      if(!rows.length)return notify('Blocked contacts are excluded from export.')
      return download('outreach-'+O.today()+'.csv',O.csv(rows))
    }
    case 'pick':return box.querySelectorAll('[name=pick]').forEach(el=>el.checked=v==='yes')
    case 'template':return download('contacts.csv','Company,Contact,Email,Phone,Website,City,Title,Source,Evidence,Notes\r\n')
    case 'import':return importDialog()
    case 'file':return $('file').click()
    case 'find':return find()
    case 'registry':return registryDialog(Object.fromEntries(new FormData($('form'))))
    case 'ask':return ask(v)
    case 'mode':return mode()
    case 'guided':case 'ai':state.ai=a==='ai'&&ready;messages=[];box.close();save();return renderChat()
    case 'reset':messages=[];return renderChat()
    case 'engine':case 'sync':case 'pause':case 'research':case 'queue':case 'verify':return engine(a,v,p)
    case 'help':return help()
    case 'tour':return startTour()
    case 'install':return setup()
    case 'owner':return progress('Opening owner dashboard','owner')
    case 'startWorker':case 'stopWorker':
      await progress(a==='startWorker'?'Checking live settings':'Stopping worker',a)
      render();return
    case 'update':return desktop?desktop.update():setup()
  }
}
document.addEventListener('click',e=>{
  const button=e.target.closest('button[data-act]')
  if(button)handle(button.dataset.act,button.dataset.val).catch(error)
})
$('ask').onsubmit=e=>{
  e.preventDefault()
  const value=$('question').value
  $('question').value='';ask(value).catch(error)
}
$('question').onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('ask').requestSubmit()}
}
if(desktop)setInterval(()=>{
  if($('workerStatus')&&!box.open&&($('workerStatus').textContent==='Running')!==desktop.running())render()
},2000)
render();save()

if(!state.tourSeen&&!damaged)startTour()

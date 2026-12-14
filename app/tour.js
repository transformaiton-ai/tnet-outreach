'use strict'
// Isolated practice controls never call a live provider or write to a campaign.
function startTour(){
  const panel=document.getElementById('tour')
  const poses=['mascot-01-hello.png','mascot-08-thinking.png','mascot-19-jetpack-flying.png','mascot-08-thinking.png','mascot-03-celebrate.png']
  const company='Citrus Grove Clinic'
  const steps=[
    ['Find','search','Find your first lead','Start with Find leads on the Prospects tab. Choose a business category, location and distance. Try this example with me.'],
    ['Review','target','Pick a good match','Select a few results and add them to a campaign. Open a prospect, check its source and save a fact you could mention.'],
    ['Draft','pen','Ask me for a draft','In Edit campaign, describe your offer. Then ask me to write a draft using the detail you just found.'],
    ['Approve','check','Review before sending','You can edit my draft. For live email, set up Sellbird in Connections, verify the address and send the draft to review. You approve it in the outbox.'],
    ['Track','calendar','Plan the next step','Ask me to follow up tomorrow. I’ll add a reminder in Pipeline, where you can also record replies, meetings and deal values.']
  ]
  let index=0,reminded=false
  let message='Hi Citrus Grove team,\n\nI noticed your appointment form is open after hours. How do you handle requests that come in overnight?'
  const nextDay=new Date()
  nextDay.setDate(nextDay.getDate()+1)
  const when=nextDay.toLocaleDateString('en-US',{month:'short',day:'numeric'})
  function sample(){
    const chip='<div class="tour-contact"><span class="initial t1">CG</span><div><b>'+company+'</b><small>Orange County, CA</small></div></div>'
    const button=(text,glyph)=>'<button class="primary tour-advance" data-tour="next">'+icon(glyph)+esc(text)+'</button>'
    if(index===0)return '<h3>'+icon('search')+' Find leads</h3><div class="mock-input"><small>Business category</small><b>Clinics</b></div><div class="mock-input"><small>Location and radius</small><b>Orange County, CA · 20 miles</b></div>'+button('Search businesses','search')
    if(index===1)return chip+'<div class="evidence"><b>Why this prospect?</b><p>The clinic accepts appointment requests after hours through its website.</p><small>Source · Example appointment page</small></div>'+button('Shortlist','target')
    if(index===2)return '<h3>'+icon('pen')+' Ask ALO</h3><div class="bubble user">Write a draft</div><div class="bubble">I’ll connect your offer to the clinic’s after-hours appointment form and ask one question.</div>'+button('Write a draft','pen')
    if(index===3)return '<div class="bar"><h3>Email draft</h3><span class="badge s2">Practice only</span></div><label>Try editing this message<textarea id="tourBody" maxlength="1200" rows="5">'+esc(message)+'</textarea></label>'+button('Practice review','check')
    return chip+'<div class="mock-input"><small>Pipeline · Next follow-up</small><b>'+ (reminded?'Tomorrow, '+esc(when):'No date set')+'</b></div>'+
      (reminded?'<div class="tour-success">'+icon('check')+' Practice complete. Nothing was sent.</div><button class="primary tour-advance" data-tour="search">'+icon('search')+' Try the real search</button>':button('Follow up tomorrow','calendar'))
  }
  function draw(){
    const [,,title,copy]=steps[index]
    panel.innerHTML='<div class="tour-cap"><b>'+icon('send')+' ALO’s quick tour</b><span>Step '+(index+1)+' of 5</span><button data-tour="close" class="flat">'+(reminded?'Finish':'Skip tour')+icon('close')+'</button></div>'+
      '<div class="stepbar" role="group" aria-label="Tour steps">'+steps.map(([name,ic],i)=>'<button type="button" data-tour="'+i+'" class="'+(i===index?'here':i<index?'visited':'')+'" '+(i===index?'aria-current="step"':'')+'>'+icon(i<index?'check':ic)+esc(name)+'</button>').join('')+'</div>'+
      '<div class="tour-page"><section class="tour-guide"><div class="tour-art"><img src="'+poses[index]+'" alt="ALO"></div><div><h2 id="tourHeading" tabindex="-1">'+title+'</h2><p>'+copy+'</p></div></section>'+
      '<div class="tour-action"><span class="tour-eyebrow">Interactive example</span><div class="tour-demo">'+sample()+'</div></div></div>'+
      '<div class="tour-bottom"><button class="flat" data-tour="back" '+(index===0?'disabled':'')+'>'+icon('back')+' Back</button><small>Practice only · Your contacts stay unchanged</small><button class="flat" data-tour="'+(index===4?'close':'next')+'">'+(index===4?'Finish tour':'Next')+icon('next')+'</button></div>'
    if(!panel.open)panel.showModal()
    panel.scrollTop=0
    panel.querySelector('#tourHeading').focus({preventScroll:true})
    if($('tourBody'))$('tourBody').oninput=e=>{message=e.target.value}
  }
  function finish(){
    state.tourSeen=true
    save()
    panel.close()
  }
  panel.onclick=e=>{
    const action=e.target.closest('[data-tour]')?.dataset.tour
    if(!action)return
    if(action==='close')return finish()
    if(action==='search'){finish();return find('Orange County, CA','Clinics',20)}
    if(action==='back')index--
    else if(action==='next'){if(index===4)reminded=true;else index++}
    else index=Number(action)
    if(index<4)reminded=false
    draw()
  }
  panel.oncancel=e=>{e.preventDefault();finish()}
  if(box.open)box.close()
  draw()
}

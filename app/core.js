'use strict'
const Outreach=(()=>{
  const stages=['New','Shortlisted','Drafted','Contacted','Replied','Meeting','Won','Archived']
  const industries={
    'Dentists':['amenity=dentist','healthcare=dentist'],'Restaurants':['amenity=restaurant'],
    'Cafés':['amenity=cafe'],'Law firms':['office=lawyer'],'Real estate agencies':['office=estate_agent'],
    'Clinics':['amenity=clinic','healthcare=clinic'],'Physicians':['amenity=doctors'],'Veterinarians':['amenity=veterinary'],
    'Gyms':['leisure=fitness_centre'],'Hair salons':['shop=hairdresser'],'Beauty salons':['shop=beauty'],
    'Hotels':['tourism=hotel'],'Accountants':['office=accountant'],'Car repair shops':['shop=car_repair'],
    'Car dealers':['shop=car'],'Plumbers':['craft=plumber'],'Roofers':['craft=roofer','shop=roofing'],
    'Electricians':['craft=electrician'],'HVAC companies':['craft=hvac'],'Bakeries':['shop=bakery'],
    'Insurance agencies':['office=insurance'],'Construction companies':['craft=builder','office=construction_company'],
    'Pharmacies':['amenity=pharmacy'],'Chiropractors':['healthcare=chiropractor'],'Childcare centers':['amenity=childcare'],
    'Florists':['shop=florist'],'Travel agencies':['shop=travel_agency'],'Opticians':['shop=optician'],
    'Marketing agencies':['office=advertising_agency'],'Software companies':['office=it']
  }
  const id=()=>crypto.randomUUID()
  const clean=v=>String(v??'').trim()
  const norm=v=>clean(v).toLowerCase().replace(/\s+/g,' ')
  const emailOK=v=>/^[^\s,;<>@]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(v)
  function today(offset=0){
    const d=new Date()
    d.setDate(d.getDate()+offset)
    return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
  }
  function url(value){
    if(!clean(value))return ''
    try{
      const u=new URL(/^[a-z][a-z0-9+.-]*:/i.test(value)?value:'https://'+value)
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.hostname.includes('.'))return ''
      return u.href
    }catch{return ''}
  }
  const host=v=>url(v)?new URL(url(v)).hostname.replace(/^www\./,''):''
  function campaign(values={}){
    return {id:id(),name:'',sector:'Dentists',place:'',brand:'',sender:'',offer:'',question:'',leads:[],...values}
  }
  function lead(input){
    const p={id:id(),stage:'New',status:'Unchecked',value:0,due:'',draft:null,history:[]}
    for(const key of ['name','city','contact','title','website','email','phone','source','evidence','note','origin','date'])p[key]=clean(input[key])
    if(input.origin==='CSV'){
      if(stages.includes(input.stage))p.stage=input.stage
      if(/^\d{4}-\d{2}-\d{2}$/.test(input.due))p.due=input.due
      if(Number.isFinite(Number(input.value)))p.value=Math.max(0,Number(input.value))
      if(input.body)p.draft={body:clean(input.body).slice(0,7000),subject:clean(input.subject).slice(0,180)}
    }
    if(input.origin===cdphName&&/^\d+$/.test(input.facilityId))p.facilityId=input.facilityId
    p.email=norm(p.email)
    p.website=url(p.website)
    p.source=url(p.source)
    p.name=p.name||host(p.website)||p.email.split('@')[1]||p.contact
    p.date=p.date||today()
    p.origin=p.origin||'Manual'
    return p
  }
  function demo(){
    const c=campaign({name:'Dental practices · Example',brand:'Brightdesk',sender:'Alex',sector:'Dentists',
      place:'Fountain Valley, CA',offer:'help dental teams respond to new-patient inquiries',
      question:'How do you handle new-patient inquiries that come in after hours?'})
    c.demo=true
    c.leads=[
      ['Birchline Family Dental','Jamie Lee','jamie@birchline.example','Your new-patient page asks visitors to call your front desk.'],
      ['Juniper Creek Dental','','hello@junipercreek.example','Your contact page gives patients a choice between calling and submitting a form.'],
      ['Cedar & Cove Smiles','Robin Tan','','Your site lists extended hours on Thursdays.'],
      ['Meadowgate Dental Studio','','','Your new-patient page welcomes online appointment requests.']
    ].map(([name,contact,email,evidence])=>({...lead({name,contact,email,evidence,city:c.place,origin:'Practice example'}),sample:true}))
    return c
  }
  function duplicateKeys(p){
    const keys=[]
    if(p.email)keys.push('e:'+p.email)
    if(p.facilityId)keys.push('facility:'+p.facilityId)
    else if(!p.email||!p.contact)keys.push('c:'+norm(p.name)+'/'+norm(p.city))
    if(!p.email&&p.website)keys.push('w:'+host(p.website))
    return keys
  }
  function preview(c,rows,blocked){
    const keys=new Set(c.leads.flatMap(duplicateKeys))
    const accepted=[]
    let invalid=0,skipped=0,excluded=0
    for(const input of rows){
      const p=lead(input)
      if(!p.name || (p.email&&!emailOK(p.email))){invalid++;continue}
      if(p.email&&blocked.includes(p.email)){excluded++;continue}
      if(duplicateKeys(p).some(k=>keys.has(k))){skipped++;continue}
      duplicateKeys(p).forEach(k=>keys.add(k))
      accepted.push(p)
    }
    return {accepted,invalid,skipped,excluded}
  }
  function change(p,stage,text){
    if(stages.includes(stage))p.stage=stage
    p.history.unshift({date:today(),text:text||stage})
    p.history=p.history.slice(0,120)
  }
  function priority(p){
    return Number(!!p.evidence)*2+Number(!!p.source)+Number(!!p.contact)+Number(!!p.email)*2+Number(p.status==='Verified')*3
  }
  function draft(c,p,style='first'){
    const greeting='Hi '+(p.contact?p.contact.split(' ')[0]:p.name+' team')+','
    const offer=c.offer?(c.brand?'At '+c.brand+', we ':'We ')+c.offer.replace(/[. ]+$/,'')+'.':''
    const question=c.question||'Who would be the right person to ask about this?'
    const lines=[greeting,style==='follow'?'I wanted to follow up on my earlier note.':p.evidence]
    if(style!=='short'&&style!=='follow')lines.push(offer)
    if(style==='soft')lines.push('If you have a moment, I’d be curious to hear your perspective.')
    lines.push(question,c.sender||c.brand)
    return {subject:(style==='follow'?'Following up with ':'A question for ')+p.name,body:lines.filter(Boolean).join('\n\n')}
  }
  function parseCSV(text){
    text=text.replace(/^\uFEFF/,'')
    const delimiter=text.split(/\r?\n/)[0].includes('\t')?'\t':','
    let rows=[],row=[],cell='',quoted=false
    for(let i=0;i<text.length;i++){
      const ch=text[i]
      if(ch==='"'){
        if(quoted&&text[i+1]==='"'){cell+='"';i++}
        else quoted=!quoted
      }else if(!quoted&&ch===delimiter){row.push(cell);cell=''}
      else if(!quoted&&/[\r\n]/.test(ch)){
        if(cell||row.length)rows.push([...row,cell])
        cell='';row=[]
      }else cell+=ch
    }
    if(quoted)throw Error('Close all quoted fields in your CSV.')
    if(cell||row.length)rows.push([...row,cell])
    if(rows.length<2||rows.length>5001)throw Error('Include a header and 1 to 5,000 rows.')
    const headers=rows.shift().map(s=>norm(s).replace(/[^a-z]/g,''))
    const names={name:['company','companyname','business','organization','practice','name'],email:['email','emailaddress','workemail'],
      phone:['phone','telephone','phonenumber'],website:['website','domain','url'],contact:['fullname','contactname','contact','person'],
      title:['role','title','jobtitle'],city:['city','location'],evidence:['evidence','observation','signal'],source:['source','sourceurl'],
      note:['notes','note'],subject:['subject'],body:['body'],due:['due'],stage:['stage'],value:['value'],date:['date','checked'],first:['firstname'],last:['lastname']}
    const cols={}
    for(const [key,choices] of Object.entries(names))cols[key]=choices.map(v=>headers.indexOf(v)).find(i=>i>=0)
    if(headers.includes('name')&&cols.name!==headers.indexOf('name')&&cols.contact===undefined)cols.contact=headers.indexOf('name')
    if(['name','contact','email','website','first'].every(k=>cols[k]===undefined))throw Error('Include Company, Contact, Website or Email.')
    return rows.map(fields=>{
      const p={origin:'CSV'}
      for(const [k,i] of Object.entries(cols))if(i!==undefined)p[k]=clean(fields[i])
      p.contact=p.contact||[p.first,p.last].filter(Boolean).join(' ')
      return p
    })
  }
  function csv(rows){
    const cols=['name','contact','email','phone','website','city','title','source','date','evidence','note','status','stage','value','due','subject','body']
    const quoted=v=>'"'+String(v??'').replace(/^\s*[=+\-@]/,s=>"'"+s).replaceAll('"','""')+'"'
    return '\uFEFF'+[cols.map(k=>k==='name'?'company':k).join(','),...rows.map(p=>cols.map(k=>quoted(p[k]??p.draft?.[k])).join(','))].join('\r\n')
  }
const places=new Map()
  let last=0
  const directory=typeof module!=='undefined'?require('./clinics.js'):clinicDirectory
  const cdphURL='https://publish.data.ca.gov/dataset/licensed-and-certified-healthcare-facility-listing'
  const cdphName='California Department of Public Health'
  function validLocation({lat,lon}){
    return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180
  }
  function milesApart(a,b){
    const rad=Math.PI/180
    const d=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2
    return 7917.5226*Math.asin(Math.sqrt(Math.min(1,d)))
  }
  const keyPlace=v=>norm(v).replace(/[.]/g,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  async function localPoints(place,allowBare=false){
    let text=keyPlace(place).replace(/,?\s+(?:us|usa|united states(?: of america)?)$/,'')
    if(/^(oc|orange co)(?:,? (ca|california))?$/.test(text))text='orange county ca'
    const key=text.replace(/,?\s+(?:ca|california)$/,'').trim()
    if(!key||(!allowBare&&key===text))return []
    const data=await directory()
    return data.places.filter(([name])=>keyPlace(name)===key).map(([label,lat,lon])=>{
      const county=/ County$/.test(label)
      return {name:label+', California, United States',lat,lon,state:'CA',city:county?'':label,county:county?label.slice(0,-7):'',local:true}
    })
  }
  async function request(address,body){
    const options={credentials:'omit',redirect:'error',signal:AbortSignal.timeout(body?14500:13500)}
    if(typeof window==='undefined')options.headers={'User-Agent':'TNetOutreach/0.4.4 (https://www.transformaiton.net)'}
    if(body){options.body=new URLSearchParams({data:body});options.method='POST'}
    const response=await fetch(address,options)
    if(!response.ok)throw Error('Service returned '+response.status)
    return response.json()
  }
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function locate(place){
    place=clean(place).slice(0,120)
    if(places.has(place))return places.get(place)
    if(!place)throw Error('Add a city and region.')
    const local=await localPoints(place).catch(()=>[])
    if(local.length)return local
    await wait(Math.max(0,1100-(Date.now()-last)));last=Date.now()
    try{
      const list=await request('https://nominatim.openstreetmap.org/search?'+new URLSearchParams({format:'jsonv2',limit:'4',addressdetails:'1',q:place}))
      const options=list.map(p=>{
        const a=p.address||{}
        const state=a['ISO3166-2-lvl4']?.match(/^US-([A-Z]{2})$/)?.[1]||(/, California, United States$/.test(p.display_name)?'CA':'')
        const city=a.city||a.town||a.village||a.municipality||''
        const county=!city&&p.addresstype==='county'?(a.county||p.name||'').replace(/ County$/,''):''
        return {name:p.display_name,lat:Number(p.lat),lon:Number(p.lon),city,county,state}
      }).filter(validLocation)
      if(options.length){places.set(place,options);return options}
    }catch{
      const backup=await localPoints(place,true).catch(()=>[])
      if(backup.length)return backup
      throw Error('The location service is busy. Keep this search and try again, or choose another source below.')
    }
    return localPoints(place,true).catch(()=>[])
  }
  function titleCase(value){
    return value.toLowerCase().replace(/(^|[\s./(-])([a-z])/g,(_,prefix,letter)=>prefix+letter.toUpperCase())
      .replace(/\b(Uci|Ucla|Usc|Aids|Ucsd|Usa|Llc|Lp|Dds|Md|Choc|Fqhc|Chla|Uc)\b/g,w=>w.toUpperCase())
  }
  async function clinicMatches({point,miles,whole=false}){
    if(!point||point.state!=='CA'||!validLocation(point)||![2,5,10,20].includes(miles)||whole&&!point.county)throw Error('Confirm a California location and radius.')
    const data=await directory()
    const rows=[]
    for(const [lat,lon,id,name,kind,address,city,zip,county,number] of data.clinics){
      const distance=milesApart(point,{lat,lon})
      if(whole?norm(county)!==norm(point.county):distance>miles)continue
      const phone=number?number.replace(/^(\d{3})(\d{3})(\d{4})$/,'($1) $2-$3'):''
      const street=titleCase(address)
      rows.push({name:titleCase(name),city:titleCase(city)+', CA',phone,origin:cdphName,source:cdphURL,
        date:data.asOf,kind,distance,street,facilityId:id,
        note:kind+' · '+street+', '+titleCase(city)+', CA '+zip+' · '+titleCase(county)+' County\nCDPH facility ID '+id+'. Confirm current details before contacting the office.'})
    }
    return {asOf:data.asOf,rows:rows.sort((a,b)=>a.distance-b.distance)}
  }
  // Two independent Overpass instances serve the same underlying map data.
  async function search({sector,place,miles,lat,lon}){
    if(!Object.hasOwn(industries,sector)||![2,5,10,20].includes(miles)||!validLocation({lat,lon}))throw Error('Invalid search area.')
    const radius=Math.round(miles*1609.344)
    const clauses=industries[sector].map(t=>'nwr["'+t.replace('=','"="')+'"](around:'+radius+','+lat+','+lon+');').join('')
    const query='[out:json][timeout:12];('+clauses+');out center 80;'
    for(const endpoint of ['https://overpass.private.coffee/api/interpreter','https://overpass-api.de/api/interpreter']){
      try{
        const data=await request(endpoint,query)
        if(data.error||data.remark||!Array.isArray(data.elements))continue
        return data.elements.filter(e=>e.tags?.name).map(({type,id,tags:t})=>{
          const mail=clean(t.email||t['contact:email']).split(/[;,]/)[0]
          return {name:t.name,city:[t['addr:city'],t['addr:state']].filter(Boolean).join(', ')||place,
            email:emailOK(mail)?mail:'',phone:t.phone||t['contact:phone'],website:t.website||t['contact:website'],
            source:'https://www.openstreetmap.org/'+type+'/'+id,origin:'OpenStreetMap',
            note:[t['addr:housenumber'],t['addr:street']].filter(Boolean).join(' ')}
        })
      }catch{}
    }
    throw Error('Map search is temporarily unavailable.')
  }
  const specialties={'Dentists':'Dentist','Clinics':'Clinic/Center','Pharmacies':'Pharmacy','Chiropractors':'Chiropractor','Optometrists':'Optometrist','Physical therapists':'Physical Therapist','Audiologists':'Audiologist','Podiatrists':'Podiatrist','Pediatricians':'Pediatrics','Psychologists':'Psychologist','Speech therapists':'Speech-Language Pathologist'}
  async function registry({sector,city,state}){
    city=clean(city)
    state=clean(state).toUpperCase()
    if(!Object.hasOwn(specialties,sector)||!city||!/^[A-Z]{2}$/.test(state))throw Error('Choose a practice type, city and two-letter state code.')
    const params=new URLSearchParams({version:'2.1',enumeration_type:'NPI-2',taxonomy_description:specialties[sector],city,state,address_purpose:'LOCATION',limit:'80'})
    const response=await request('https://npiregistry.cms.hhs.gov/api/?'+params)
    if(response.Errors)throw Error('Check the city and two-letter state code.')
    const output=[]
    for(const row of response.results||[]){
      const office=row.addresses?.find(a=>a.address_purpose==='LOCATION'&&norm(a.city)===norm(city)&&a.state===state)
      if(!office||row.basic?.status!=='A'||!row.basic.organization_name)continue
      const title=row.basic.organization_name.toLowerCase().replace(/\b[a-z]/g,l=>l.toUpperCase()).replace(/\b(Llc|Dds|Dmd|Pc|Pllc|Llp|Md|Inc)\b/g,s=>s==='Inc'?s:s.toUpperCase())
      const source='https://npiregistry.cms.hhs.gov/provider-view/'+row.number
      const classification=row.taxonomies?.find(t=>t.primary)?.desc||specialties[sector]
      output.push({name:title,city:city+', '+state,source,phone:office.telephone_number,origin:'CMS NPI Registry',
        note:classification+' · '+[office.address_1,office.address_2,office.postal_code?.slice(0,5)].filter(Boolean).join(' ')+'. Confirm the current business name and decision maker.'})
    }
    return output
  }
  // Emails-tab run feedback. Progress prefers the result limit the user set;
  // with no limit (0 = until STOP) it falls back to pages read against the
  // page budget, and only then to an indeterminate bar.
  function runProgress({found=0,limit=0,pages=0,pageBudget=0}={}){
    const count=Math.max(0,Number(found)||0),cap=Math.max(0,Number(limit)||0)
    const read=Math.max(0,Number(pages)||0),budget=Math.max(0,Number(pageBudget)||0)
    if(cap>0)return {fraction:Math.min(1,count/cap),basis:'limit'}
    if(budget>0)return {fraction:Math.min(1,read/budget),basis:'pages'}
    return {fraction:null,basis:'indeterminate'}
  }
  // A run is stalled when its counter (contacts found, or messages sent) has
  // not increased for the whole stall window. The UI resets lastIncreaseAt on
  // every increase and clears the warning when the run ends.
  function runStalled({running=false,lastIncreaseAt=0,now=Date.now(),stallMs=5*60*1000}={}){
    return !!running&&lastIncreaseAt>0&&now-lastIncreaseAt>=stallMs
  }
  return {cdphName,cdphURL,clinicMatches,localPoints,milesApart,registry,specialties,id,stages,industries,today,norm,url,host,emailOK,campaign,lead,demo,preview,change,priority,draft,csv,parseCSV,locate,search,runProgress,runStalled}
})()
if(typeof module!=='undefined')module.exports=Outreach

'use strict'
// Main-process web harvester for the Emails tab. Plain Node only: no Electron
// imports, so extraction, crawling and form handling can be tested headlessly.
const PROVIDERS=['gmail.com','hotmail.com','yahoo.com','msn.com','live.com','outlook.com']
const USER_AGENT='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const STATE_NAMES={
  alabama:'AL',alaska:'AK',arizona:'AZ',arkansas:'AR',california:'CA',colorado:'CO',connecticut:'CT',delaware:'DE',
  'district of columbia':'DC',florida:'FL',georgia:'GA',hawaii:'HI',idaho:'ID',illinois:'IL',indiana:'IN',iowa:'IA',
  kansas:'KS',kentucky:'KY',louisiana:'LA',maine:'ME',maryland:'MD',massachusetts:'MA',michigan:'MI',minnesota:'MN',
  mississippi:'MS',missouri:'MO',montana:'MT',nebraska:'NE',nevada:'NV','new hampshire':'NH','new jersey':'NJ',
  'new mexico':'NM','new york':'NY','north carolina':'NC','north dakota':'ND',ohio:'OH',oklahoma:'OK',oregon:'OR',
  pennsylvania:'PA','rhode island':'RI','south carolina':'SC','south dakota':'SD',tennessee:'TN',texas:'TX',utah:'UT',
  vermont:'VT',virginia:'VA',washington:'WA','west virginia':'WV',wisconsin:'WI',wyoming:'WY'
}
const STATE_CODES=new Set(Object.values(STATE_NAMES))
const clean=v=>String(v??'').trim()
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const slug=v=>clean(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ')
  .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
function decode(value=''){
  return String(value)
    .replace(/\\u([0-9a-f]{4})/gi,(_,n)=>String.fromCharCode(parseInt(n,16)))
    .replace(/\\\//g,'/')
    .replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
    .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&commat;/gi,'@')
    .replace(/&#0*64;/g,'@').replace(/&#x0*40;/gi,'@').replace(/&nbsp;/gi,' ')
}
function stripTags(value=''){
  return decode(String(value).replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
}
function validUrl(value,base){
  try{
    const u=base?new URL(value,base):new URL(/^[a-z][a-z0-9+.-]*:/i.test(value)?value:'https://'+value)
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.hostname.includes('.'))return ''
    u.hash=''
    return u.href
  }catch{return ''}
}
const hostOf=value=>{try{return new URL(value).hostname.replace(/^www\./,'').toLowerCase()}catch{return ''}}
const originOf=value=>{try{return new URL(value).origin}catch{return ''}}
function pageTitle(html){
  const og=html.match(/<meta[^>]+(?:property|name)=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)?.[1]||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:site_name["']/i)?.[1]
  return stripTags(og||html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'').slice(0,160)
}
function validEmail(value){
  const email=clean(value).toLowerCase().replace(/[),.;:]+$/,'')
  if(!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email))return ''
  const [local,domain]=email.split('@'),tld=domain.split('.').pop()
  if(local.startsWith('.')||local.endsWith('.')||local.includes('..'))return ''
  if(['png','jpg','jpeg','gif','webp','svg','css','js','json','xml','woff','woff2','ico'].includes(tld))return ''
  if(domain==='example.com'||domain.endsWith('.example')||domain.endsWith('.invalid')||domain.endsWith('.test'))return ''
  if(/^(?:noreply|no-reply|donotreply|do-not-reply)@/.test(email))return ''
  if(/(?:sentry\.io|wixpress\.com|schema\.org)/.test(domain))return ''
  return email
}
function nearbyFieldInfo(html,index,fields,before=9000,after=1800){
  const start=Math.max(0,index-before),text=html.slice(start,index+after)
  for(const field of fields){
    let best=null
    const re=new RegExp('["\']'+field+'["\']\s*:\s*["\']([^"\']{1,180})["\']','gi')
    for(const match of text.matchAll(re)){
      const at=start+match.index,distance=index-at
      const score=distance>=0?distance:100000-distance
      if(!best||score<best.score)best={value:stripTags(match[1]),distance,score}
    }
    if(best?.value)return best
  }
  return {value:'',distance:Infinity,score:Infinity}
}
function nearbyField(html,index,fields,before,after){
  return nearbyFieldInfo(html,index,fields,before,after).value
}
function associatedName(source,occurrences){
  let best=null
  for(const occurrence of occurrences){
    const info=nearbyFieldInfo(source,occurrence.index,['fullName','displayName','agentName','contactName','name'])
    if(!info.value)continue
    // Directory JSON also carries timezone objects ({"name":"Central Standard
    // Time"}) near contact fields; those are not people.
    if(/(?:standard|daylight) time$/i.test(info.value)||/time ?zone/i.test(info.value))continue
    // Directory JSON puts fullName before phone/email in the same object.
    // A following name usually belongs to the next person, so do not use it
    // for JSON fields. Visible mailto/tel cards can have the name either side,
    // but only within a much smaller window.
    const usable=occurrence.via==='json'?info.distance>=0&&info.distance<=9000:Math.abs(info.distance)<=1800
    if(!usable)continue
    const score=(occurrence.via==='json'?0:10000)+Math.abs(info.distance)
    if(!best||score<best.score)best={value:info.value,score}
  }
  return best?.value||''
}
function emailOccurrences(html){
  const source=decode(html),found=[]
  const add=(raw,index,via)=>{
    const email=validEmail(raw)
    if(email)found.push({email,index,via})
  }
  for(const m of source.matchAll(/mailto:([^"'<>\s?]+)/gi)){
    try{add(decodeURIComponent(m[1]),m.index,'mailto')}catch{add(m[1],m.index,'mailto')}
  }
  for(const m of source.matchAll(/["'](?:emailAddress|businessEmail|email)["']\s*:\s*["']([^"']+)["']/gi))add(m[1],m.index,'json')
  for(const m of source.matchAll(/(?<![a-z0-9.!#$%&'*+/=?^_`{|}~-])[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}(?![a-z0-9-])/gi))add(m[0],m.index,'page')
  return {source,found}
}
function learnDomains(input){
  const emails=Array.isArray(input)?input.map(v=>typeof v==='string'?v:v.email):extractEmails(input).map(v=>v.email)
  return [...new Set(emails.map(v=>validEmail(v)?.split('@')[1]).filter(v=>v&&!PROVIDERS.includes(v)))]
}
function extractEmails(html,{sourceUrl='',company=''}={}){
  const {source,found}=emailOccurrences(html)
  const priority={mailto:0,json:1,'domain-learned':2,provider:3,page:4}
  // Royal's manual trick: first learn the business domain from explicit
  // mailto/JSON addresses, then collect every address at that domain. The
  // known-provider pass is classified separately for the same reason.
  const learned=new Set(found.filter(v=>v.via!=='page').map(v=>v.email.split('@')[1]).filter(v=>!PROVIDERS.includes(v)))
  const byEmail=new Map()
  for(const item of found){
    const domain=item.email.split('@')[1]
    const via=item.via==='page'&&learned.has(domain)?'domain-learned':
      item.via==='page'&&PROVIDERS.includes(domain)?'provider':item.via
    const old=byEmail.get(item.email)
    if(!old||priority[via]<priority[old.via])byEmail.set(item.email,{...item,via,domain})
  }
  const title=company||pageTitle(source)
  return [...byEmail.values()].sort((a,b)=>a.index-b.index).map(item=>({
    email:item.email,
    name:associatedName(source,found.filter(v=>v.email===item.email)),indexes:found.filter(v=>v.email===item.email).map(v=>v.index),
    company:title||nearbyField(source,item.index,['companyName','officeName','businessName','organizationName']),
    via:item.via,domain:item.domain,source:sourceUrl,index:item.index
  }))
}
function normalizePhone(value){
  let digits=String(value??'').replace(/\D/g,'')
  if(digits.length===11&&digits.startsWith('1'))digits=digits.slice(1)
  if(digits.length!==10)return ''
  const area=digits.slice(0,3),exchange=digits.slice(3,6)
  if(!/^[2-9]\d\d$/.test(area)||!/^[2-9]\d\d$/.test(exchange))return ''
  if(area==='555'||exchange==='555')return ''
  return '('+area+') '+exchange+'-'+digits.slice(6)
}
function extractPhones(html,{sourceUrl='',company=''}={}){
  const source=decode(html),found=[]
  const add=(raw,index,via)=>{
    const phone=normalizePhone(raw)
    if(phone)found.push({phone,index,via})
  }
  for(const m of source.matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi))add(m[1],m.index,'tel')
  for(const m of source.matchAll(/["'](?:cellPhoneNumber|businessPhoneNumber|cellPhone|businessPhone|phoneNumber|phone|telephone)["']\s*:\s*["']([^"']+)["']/gi))add(m[1],m.index,'json')
  const title=company||pageTitle(source),byPhone=new Map()
  for(const item of found)if(!byPhone.has(item.phone))byPhone.set(item.phone,item)
  return [...byPhone.values()].sort((a,b)=>a.index-b.index).map(item=>({
    phone:item.phone,
    name:associatedName(source,found.filter(v=>v.phone===item.phone)),indexes:found.filter(v=>v.phone===item.phone).map(v=>v.index),
    company:title||nearbyField(source,item.index,['companyName','officeName','businessName','organizationName']),
    via:item.via,source:sourceUrl,index:item.index
  }))
}
function extractRecords(html,{sourceUrl='',city='',wantEmails=true,wantPhones=true}={}){
  const emails=wantEmails?extractEmails(html,{sourceUrl}):[]
  const phones=wantPhones?extractPhones(html,{sourceUrl}):[]
  const usedPhones=new Set(),rows=[]
  for(const item of emails){
    let phone=phones.find(p=>!usedPhones.has(p.phone)&&item.name&&p.name&&item.name.toLowerCase()===p.name.toLowerCase())
    if(!phone&&wantPhones)phone=phones.filter(p=>!usedPhones.has(p.phone)).map(p=>({p,d:Math.min(...p.indexes.flatMap(a=>item.indexes.map(b=>Math.abs(a-b))))})).filter(v=>v.d<1800).sort((a,b)=>a.d-b.d)[0]?.p
    if(phone)usedPhones.add(phone.phone)
    rows.push({name:item.name,company:item.company,email:item.email,phone:phone?.phone||'',website:originOf(sourceUrl),
      city,source:sourceUrl,via:item.via})
  }
  if(wantPhones)for(const item of phones)if(!usedPhones.has(item.phone))rows.push({
    name:item.name,company:item.company,email:'',phone:item.phone,website:originOf(sourceUrl),city,source:sourceUrl,via:item.via
  })
  return rows
}
function anchors(html,baseUrl=''){
  const source=decode(html),links=[]
  for(const m of source.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
    const attrs=m[1],href=attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    if(!href)continue
    const raw=decode(href[1]||href[2]||href[3]||'').trim()
    if(!raw||/^(?:#|javascript:|mailto:|tel:)/i.test(raw))continue
    const url=validUrl(raw,baseUrl||undefined)
    if(url)links.push({url,text:stripTags(m[2]).slice(0,160)})
  }
  for(const m of source.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)){
    const url=validUrl(decode(m[1]),baseUrl||undefined)
    if(url)links.push({url,text:'Sitemap'})
  }
  return links
}
function findContactLinks(html,baseUrl=''){
  const seen=new Set()
  return anchors(html,baseUrl).filter(link=>{
    const path=new URL(link.url).pathname.toLowerCase()
    const likely=/(?:^|\/)(?:contact|contact-us|contactus|get-in-touch|reach-us)(?:\/|$)/.test(path)||
      /\bcontact(?: us)?\b/i.test(link.text)
    if(!likely||seen.has(link.url))return false
    seen.add(link.url);return true
  }).map(v=>v.url)
}
function parseLocation(value){
  const label=clean(value)
  if(!label)return null
  if(/^\d{5}(?:-\d{4})?$/.test(label))return {label,zip:label.slice(0,5),city:'',state:''}
  const parts=label.split(',').map(clean).filter(Boolean)
  let city='',state=''
  if(parts.length>1){
    city=parts.slice(0,-1).join(', ')
    const last=parts.at(-1).toLowerCase().replace(/\./g,'')
    state=STATE_CODES.has(last.toUpperCase())?last.toUpperCase():STATE_NAMES[last]||''
    if(!state)city=label
  }else{
    const lower=label.toLowerCase(),code=label.toUpperCase()
    if(STATE_CODES.has(code))state=code
    else if(STATE_NAMES[lower])state=STATE_NAMES[lower]
    else city=label
  }
  return {label,city,state,zip:''}
}
function parseLocations(value){
  const list=Array.isArray(value)?value:String(value??'').split(/\n|;/)
  return list.map(v=>v&&typeof v==='object'?v:parseLocation(v)).filter(Boolean).slice(0,100)
}
function detectUrlPattern(value){
  const url=validUrl(value)
  if(!url)return null
  const u=new URL(url),parts=u.pathname.split('/').filter(Boolean)
  const stateAt=parts.findIndex(part=>STATE_CODES.has(part.toUpperCase())&&part.length===2)
  if(stateAt<0||stateAt+1>=parts.length)return null
  const cityAt=stateAt+1
  // Avoid treating ordinary two-letter path fragments as geography unless the
  // surrounding route looks like a directory (city/agents/offices/etc.).
  const route=parts.join('/').toLowerCase()
  if(!/(?:city|agents?|offices?|locations?|directory|realtors?|brokers?|professionals?)/.test(route))return null
  return {url:u.href,origin:u.origin,parts,stateAt,cityAt,state:parts[stateAt].toUpperCase(),city:parts[cityAt]}
}
function expandPattern(value,locations=[]){
  const pattern=typeof value==='string'?detectUrlPattern(value):value
  if(!pattern)return []
  const places=parseLocations(locations),urls=new Set()
  for(const place of places){
    if(place.zip&&!place.city&&!place.state)continue
    const parts=[...pattern.parts]
    if(place.state)parts[pattern.stateAt]=place.state.toLowerCase()
    if(place.city)parts[pattern.cityAt]=slug(place.city)
    const url=pattern.origin+'/'+parts.join('/')
    if(url!==pattern.url)urls.add(url)
  }
  return [...urls]
}
function crawlLinks(html,baseUrl,locations=[]){
  const host=hostOf(baseUrl),seen=new Set(),scored=[]
  const patternUrls=expandPattern(baseUrl,locations).map(url=>({url,text:'Generated city page',score:100}))
  for(const link of [...patternUrls,...anchors(html,baseUrl)]){
    if(hostOf(link.url)!==host||seen.has(link.url))continue
    const u=new URL(link.url)
    if(/\.(?:pdf|jpg|jpeg|png|gif|webp|svg|css|js|zip|mp4|mp3|woff2?)$/i.test(u.pathname))continue
    const hay=(u.pathname+' '+link.text).toLowerCase()
    let score=link.score||0
    if(/(?:contact|get-in-touch)/.test(hay))score+=70
    if(/(?:agents?|offices?|locations?|directory|team|staff|people|professionals?|realtors?|brokers?)/.test(hay))score+=60
    if(/(?:sitemap|find-an-agent|our-team|meet-the-team)/.test(hay))score+=55
    if(detectUrlPattern(link.url))score+=45
    if(score<45)continue
    seen.add(link.url);scored.push({...link,score})
  }
  return scored.sort((a,b)=>b.score-a.score).slice(0,300)
}
// --- From-websites deep crawl helpers -------------------------------------
// Parse a pasted list or CSV text into normalized site URLs. Tokens may be
// separated by commas, newlines, semicolons, tabs or spaces; CSV cells may be
// quoted and mixed with names/emails/headers — only URL/domain-looking cells
// are kept.
const SITE_FILE_EXT=new Set(['csv','tsv','txt','png','jpg','jpeg','gif','webp','svg','pdf','xlsx','xls','docx','doc','json','xml','zip','mp4','mp3'])
function parseSiteList(input){
  const text=Array.isArray(input)?input.join('\n'):String(input??'')
  const sites=[],seen=new Set()
  for(const raw of text.split(/[\s,;]+/)){
    const token=raw.replace(/^["'([{<]+/,'').replace(/["')\]}>]+$/,'').trim()
    if(!token||token.includes('@'))continue
    const bare=token.replace(/^https?:\/\//i,'')
    const host=bare.split(/[/?#]/)[0].split(':')[0].toLowerCase()
    const labels=host.split('.')
    if(labels.length<2)continue
    const tld=labels.at(-1)
    if(!/^[a-z]{2,24}$/.test(tld)||SITE_FILE_EXT.has(tld))continue
    if(!labels.every(label=>/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)))continue
    const url=validUrl(token)
    if(!url)continue
    const key=url.replace(/\/$/,'')
    if(seen.has(key))continue
    seen.add(key);sites.push(url)
    if(sites.length>=500)break
  }
  return sites
}
function parseRobotsSitemaps(text){
  const urls=[],seen=new Set()
  for(const line of String(text??'').split(/\r?\n/)){
    const match=line.match(/^\s*sitemap\s*:\s*(\S+)/i)
    if(!match)continue
    const url=validUrl(decode(match[1]))
    if(url&&!seen.has(url)){seen.add(url);urls.push(url)}
  }
  return urls
}
// Parse a sitemap document. Returns {index, urls}: index=true when the file
// is a sitemap index whose <loc> entries are child sitemap files. Plain-text
// sitemaps (one URL per line) are accepted too.
function extractSitemapUrls(xml){
  const source=decode(String(xml??''))
  const index=/<sitemapindex[\s>]/i.test(source)
  const urls=[],seen=new Set()
  const add=raw=>{
    const url=validUrl(clean(raw))
    if(url&&!seen.has(url)){seen.add(url);urls.push(url)}
  }
  for(const match of source.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)){
    add(match[1])
    if(urls.length>=50000)break
  }
  if(!urls.length)for(const line of source.split(/\r?\n/)){
    const token=line.trim()
    if(/^https?:\/\//i.test(token))add(token)
    if(urls.length>=50000)break
  }
  return {index,urls}
}
const ID_SEGMENT=/^(?:aid|oid|pid|id)-|^[a-z0-9]{16,}$/i
// Group directory URLs by route template, e.g. every
// /{state}/{city}/agents/{name}/aid-… profile page becomes one pattern with
// the states and cities the site itself lists.
function discoverPatterns(urls){
  const groups=new Map()
  for(const value of urls||[]){
    const pattern=detectUrlPattern(value)
    if(!pattern)continue
    // Everything after the directory keyword (agents/offices/…) identifies a
    // person or office, so it placeholders into one shared template.
    const keywordAt=pattern.parts.findIndex((part,i)=>i>pattern.cityAt&&
      /^(?:agents?|offices?|teams?|realtors?|brokers?|professionals?|people|staff)$/i.test(part))
    const template=pattern.origin+'/'+pattern.parts.map((part,i)=>
      i===pattern.stateAt?'{state}':i===pattern.cityAt?'{city}':
      (keywordAt>=0&&i>keywordAt)||ID_SEGMENT.test(part)?'{id}':part).join('/')
    let group=groups.get(template)
    if(!group){
      group={template,origin:pattern.origin,parts:pattern.parts,stateAt:pattern.stateAt,cityAt:pattern.cityAt,
        count:0,states:new Set(),cities:new Set(),urls:[]}
      groups.set(template,group)
    }
    group.count++;group.states.add(pattern.state);group.cities.add(pattern.city)
    if(group.urls.length<5)group.urls.push(pattern.url)
  }
  return [...groups.values()].map(group=>({...group,states:[...group.states].sort(),cities:[...group.cities].sort()}))
    .sort((a,b)=>b.count-a.count)
}
// City directory pages carry many agents per page, so derive them from the
// profile URLs a sitemap lists: /{state}/{city}/agents/{name}/aid-… implies
// /city/{state}/{city}/agents exists on the same site.
function deriveDirectoryPages(urls){
  const pages=new Set()
  for(const value of urls||[]){
    const pattern=detectUrlPattern(value)
    if(!pattern)continue
    const tail=pattern.parts.slice(pattern.cityAt+1).map(part=>part.toLowerCase())
    if(!tail.some(part=>/^(?:agents?|offices?|teams?|realtors?|brokers?)$/.test(part)))continue
    const kind=tail.find(part=>/^(?:agents?|offices?|teams?|realtors?|brokers?)$/.test(part))
    pages.add(pattern.origin+'/city/'+pattern.state.toLowerCase()+'/'+pattern.city+'/'+kind)
    if(pages.size>=20000)break
  }
  return [...pages]
}
const ASSET_PATH=/\.(?:pdf|jpg|jpeg|png|gif|webp|svg|css|js|zip|mp4|mp3|woff2?|ico)$/i
const DEEP_QUEUE_CAP=60000
// Hard cap on total waiting pages in sites mode, whatever their priority:
// a big realty sitemap can name millions of URLs, and remembering them all
// is its own memory problem. Lowest-priority waiting pages drop first.
const DEEP_TOTAL_QUEUE_CAP=120000
const DEEP_STALL_LIMIT=500
// Directory-tier pages score at or above this; city/area and generic pages
// score below it and are the ones the stall guard and queue caps drop.
const DEEP_HIGH_PRIORITY_SCORE=700
const LISTING_SEGMENTS=new Set([
  'homes-for-sale','home-for-sale','homes-for-rent','home-for-rent','homes','condos','condo',
  'townhomes','townhome','property','properties','listing','listings','for-sale','for-rent',
  'rentals','rental','mls','sold','open-houses','open-house','real-estate-for-sale',
  // RE/MAX-style listing detail routes: /{state}/{city}/home-details/{address}/{id}
  'home-details','home-detail','property-details','property-detail'
])
const DIRECTORY_SEGMENTS=new Set([
  'agent','agents','real-estate-agent','real-estate-agents','office','offices','team','teams',
  'directory','location','locations','contact','contact-us','contactus','get-in-touch','about',
  'about-us','staff','people','professional','professionals','realtor','realtors','broker','brokers',
  'find-an-agent','our-team','meet-the-team'
])
function listingSegment(segment){
  if(LISTING_SEGMENTS.has(segment))return true
  if(/(?:^|-)(?:homes?|houses?|condos?|townhomes?|apartments?|properties|property)-for-(?:sale|rent)(?:-|$)/.test(segment))return true
  if(/(?:^|-)for-(?:sale|rent)(?:-|$)/.test(segment))return true
  if(/(?:^|-)mls-(?:listings?|properties|homes?)(?:-|$)/.test(segment))return true
  if(/^(?:sold-homes?|sold-properties|sold-listings?|recently-sold)$/.test(segment))return true
  // Do not skip city/area routes merely because a segment ends in
  // "-real-estate" (for example /durham-ca-real-estate/ or
  // /durham-ca-real-estate/agents): on some brokerages those are the
  // contact-bearing directory pages. True listing child segments such as
  // condos, homes-for-sale and mls still skip via the rules above.
  return false
}
// Address-like segments name one property, not a directory: a house number
// plus street words ending in a street suffix (123-main-st, 4567-elm-ave),
// or a bare long numeric ID (8+ digits, the listing ID RE/MAX-style routes
// end with). eXp address pages look like
// /{city}-real-estate/{neighborhood}/{house-number}-{street}.
const STREET_SUFFIX='(?:st|street|ave|avenue|rd|road|ln|lane|dr|drive|ct|court|blvd|boulevard|hwy|highway|pl|place|cir|circle)'
const ADDRESS_SEGMENT=new RegExp('^\\d+-(?:[a-z0-9]+-)*'+STREET_SUFFIX+'(?:-|$)')
const LONG_ID_SEGMENT=/^\d{8,}$/
function addressSegment(segment){
  return ADDRESS_SEGMENT.test(segment)||LONG_ID_SEGMENT.test(segment)
}
// Property-listing pages almost never yield new contacts, and big realty
// sites have millions of them. They are dropped before queueing in sites
// mode. Directory/contact/about routes are protected: /real-estate-agents/
// stays, and a directory segment after a listing segment (for example
// /homes-for-sale/wa/seattle/agents) also stays. Address/ID segments are
// listing pages too, unless they sit under an agents/offices/teams/
// directory segment — Coldwell profile URLs (/agents/{name}/aid-…) and
// numeric agent IDs under /agents/ must stay.
function isListingUrl(value){
  const url=validUrl(value)
  if(!url)return false
  const segments=new URL(url).pathname.toLowerCase().split('/').filter(Boolean).map(segment=>{
    try{return decodeURIComponent(segment)}catch{return segment}
  })
  const listingAt=segments.findIndex(listingSegment)
  if(listingAt>=0&&!segments.slice(listingAt+1).some(segment=>DIRECTORY_SEGMENTS.has(segment)))return true
  const addressAt=segments.findIndex(addressSegment)
  if(addressAt>=0&&!segments.slice(0,addressAt).some(segment=>DIRECTORY_SEGMENTS.has(segment)))return true
  return false
}
function isListingSitemapUrl(value){
  const url=validUrl(value)
  if(!url)return false
  const path=new URL(url).pathname.toLowerCase()
  return /listing|homes?-for-(?:sale|rent)|for-(?:sale|rent)|condos?|townhomes?|properties|rentals?|open-houses?|(?:home|property)-details?/.test(path)
}
// Priority for deep-crawl pages. The tiers are deliberately far apart so
// agent/office/team/directory/contact pages always crawl before city/area
// and generic pages, even when sitemaps queue millions of other URLs:
// directory tier 700+, sitemap discovery files 500, city/area 250-300,
// generic 10. Listing and address pages score -1 and are never queued.
function scoreSiteUrl(value){
  const url=validUrl(value)
  if(!url)return -1
  const path=new URL(url).pathname.toLowerCase()
  if(ASSET_PATH.test(path)||isListingUrl(url))return -1
  if(/\/city\/[a-z]{2}\/[^/]+\/(?:agents?|offices?|teams?)\/?$/.test(path))return 900
  if(/\/[a-z]{2}\/[^/]+\/(?:agents?|offices?|teams?)\/[^/]+\/(?:aid|oid)-/i.test(path))return 850
  if(/(?:^|\/)(?:contact|contact-us|contactus|get-in-touch)(?:\/|$)/.test(path))return 800
  if(/(?:agents?|offices?|locations?|directory|team|staff|people|professionals?|realtors?|brokers?|about(?:-us)?)/.test(path))return 750
  if(/(?:sitemap|find-an-agent|our-team|meet-the-team)/.test(path))return 700
  // City/area directory routes (eXp-style /durham-ca-real-estate/...) are
  // contact-bearing often enough to queue ahead of generic pages; the
  // stall guard and queue caps remain the backstop if they yield nothing.
  if(path.split('/').some(segment=>segment.endsWith('-real-estate')))return 300
  if(detectUrlPattern(url))return 250
  return 10
}
function attr(attrs,name){
  const m=attrs.match(new RegExp('\\b'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'))
  return decode(m?.[1]||m?.[2]||m?.[3]||'')
}
function parseForms(html,baseUrl=''){
  const source=decode(html),labels={}
  for(const m of source.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/gi)){
    const id=attr(m[1],'for')
    if(id)labels[id]=stripTags(m[2])
  }
  const forms=[]
  for(const m of source.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)){
    const attrs=m[1],body=m[2],fields=[]
    for(const f of body.matchAll(/<(input|textarea|select)\b([^>]*)>([\s\S]*?)(?:<\/\1>)?/gi)){
      const tag=f[1].toLowerCase(),a=f[2],type=(attr(a,'type')||(tag==='textarea'?'textarea':tag)).toLowerCase()
      const name=attr(a,'name'),id=attr(a,'id')
      const field={tag,type,name,id,placeholder:attr(a,'placeholder'),autocomplete:attr(a,'autocomplete'),
        label:labels[id]||'',value:tag==='textarea'?stripTags(f[3]):attr(a,'value'),
        required:/\brequired\b/i.test(a)||attr(a,'aria-required')==='true',
        checked:/\bchecked\b/i.test(a),options:[]}
      if(tag==='select')field.options=[...f[3].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].map(o=>({
        value:attr(o[1],'value')||stripTags(o[2]),label:stripTags(o[2]),selected:/\bselected\b/i.test(o[1])
      }))
      if(name||id)fields.push(field)
    }
    const action=validUrl(attr(attrs,'action')||baseUrl,baseUrl||undefined)
    forms.push({action,method:(attr(attrs,'method')||'get').toLowerCase(),
      enctype:(attr(attrs,'enctype')||'application/x-www-form-urlencoded').toLowerCase(),fields,
      captcha:/g-recaptcha|h-captcha|cf-turnstile|captcha|data-sitekey/i.test(body)})
  }
  return forms
}
function fieldKind(field){
  const hay=[field.type,field.name,field.id,field.placeholder,field.label,field.autocomplete].join(' ').toLowerCase()
  if(/honeypot|bot-field|website-url|url-field/.test(hay))return 'honeypot'
  if(field.type==='hidden')return 'hidden'
  if(field.type==='email'||/\bemail\b|e-mail/.test(hay))return 'email'
  if(field.type==='tel'||/\bphone\b|mobile|telephone/.test(hay))return 'phone'
  if(field.tag==='textarea'||/\bmessage\b|comment|details|inquiry|enquiry|question|how can we help/.test(hay))return 'message'
  if(/first.?name|given.?name/.test(hay))return 'firstName'
  if(/last.?name|family.?name|surname/.test(hay))return 'lastName'
  if(/subject/.test(hay))return 'subject'
  if(/\bname\b|full.?name|your.?name/.test(hay))return 'name'
  return 'other'
}
function formScore(form){
  const kinds=form.fields.map(fieldKind)
  return Number(kinds.includes('message'))*10+Number(kinds.includes('email'))*4+
    Number(kinds.includes('name')||kinds.includes('firstName'))*3+Number(kinds.includes('phone'))*2
}
function parseForm(html,baseUrl=''){
  return parseForms(html,baseUrl).sort((a,b)=>formScore(b)-formScore(a))[0]||null
}
class Pacer{
  constructor(delay=350){this.delay=delay;this.next=new Map()}
  async wait(url,signal){
    const host=hostOf(url),now=Date.now(),at=Math.max(now,this.next.get(host)||0)
    this.next.set(host,at+this.delay)
    if(at>now)await abortableWait(at-now,signal)
  }
}
function abortableWait(ms,signal){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(signal.reason||Error('Stopped'))
    const timer=setTimeout(resolve,ms)
    signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason||Error('Stopped'))},{once:true})
  })
}
async function readLimited(response,limit=3000000){
  const declared=Number(response.headers.get('content-length')||0)
  if(declared>limit)throw Error('Page is larger than 3 MB')
  if(!response.body)return ''
  const reader=response.body.getReader(),chunks=[];let total=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    total+=value.byteLength
    if(total>limit){await reader.cancel().catch(()=>{});throw Error('Page is larger than 3 MB')}
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks).toString('utf8')
}
async function fetchPage(url,{signal,fetchImpl=fetch,timeout=15000,pacer,method='GET',body,headers={},redirect='follow',maxBytes=3000000}={}){
  const target=validUrl(url)
  if(!target)throw Error('Invalid web address')
  if(pacer)await pacer.wait(target,signal)
  const signals=[AbortSignal.timeout(timeout)]
  if(signal)signals.push(signal)
  const response=await fetchImpl(target,{
    method,body,redirect,
    signal:signals.length>1&&AbortSignal.any?AbortSignal.any(signals):signals[0],
    headers:{'User-Agent':USER_AGENT,Accept:'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language':'en-US,en;q=0.9',...headers}
  })
  const html=method==='HEAD'?'':await readLimited(response,maxBytes)
  return {url:response.url||target,status:response.status,ok:response.ok,html,headers:response.headers,
    location:response.headers.get('location')||''}
}
function searchUrl(engine,query){
  const q=encodeURIComponent(query)
  if(engine==='bing')return 'https://www.bing.com/search?q='+q+'&count=30'
  if(engine==='google')return 'https://www.google.com/search?q='+q+'&num=30'
  return 'https://html.duckduckgo.com/html/?q='+q
}
function parseSearchResults(html,engine='duckduckgo'){
  const blocked=engine==='google'&&/(?:unusual traffic|are you a robot|captcha|detected unusual|\/sorry\/)/i.test(html)
  const urls=[],seen=new Set()
  const add=raw=>{
    let value=decode(raw)
    try{
      const u=new URL(value,'https://duckduckgo.com')
      if(u.hostname.endsWith('bing.com')&&u.pathname.startsWith('/ck/')&&u.searchParams.get('u')?.startsWith('a1'))
        value=Buffer.from(u.searchParams.get('u').slice(2).replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8')
      else if(u.hostname.endsWith('duckduckgo.com')&&u.searchParams.get('uddg'))value=u.searchParams.get('uddg')
      else if(u.pathname==='/url'&&u.searchParams.get('q'))value=u.searchParams.get('q')
      else value=u.href
    }catch{}
    const url=validUrl(value)
    if(!url)return
    const host=hostOf(url)
    if(/(?:duckduckgo\.com|bing\.com|google\.|gstatic\.com|microsoft\.com)$/.test(host))return
    const key=url.replace(/\/$/,'')
    if(!seen.has(key)){seen.add(key);urls.push(url)}
  }
  for(const link of anchors(html,'https://html.duckduckgo.com/'))add(link.url)
  return {urls:urls.slice(0,50),blocked}
}
async function searchWeb({engine='duckduckgo',query,signal,fetchImpl,pacer}={}){
  const page=await fetchPage(searchUrl(engine,query),{signal,fetchImpl,pacer})
  const result=parseSearchResults(page.html,engine)
  if(result.blocked)throw Error('Google blocked automated search — switch engine')
  if(!page.ok)throw Error((engine==='google'?'Google':engine==='bing'?'Bing':'DuckDuckGo')+' returned '+page.status)
  return result.urls
}
function normalizeOptions(options={}){
  const locations=parseLocations(options.locations)
  const seeds=(Array.isArray(options.seeds)?options.seeds:String(options.seeds??'').split(/\n/))
    .map(v=>validUrl(clean(v))).filter(Boolean).slice(0,100)
  return {
    mode:options.mode==='sites'?'sites':'search',
    sites:parseSiteList(options.sites),
    keyword:clean(options.keyword).slice(0,160),locations,seeds,
    engine:['duckduckgo','bing','google'].includes(options.engine)?options.engine:'duckduckgo',
    limit:Math.max(0,Math.min(100000,Math.floor(Number(options.limit)||0))),
    pageBudget:Math.max(1,Math.min(50000,Math.floor(Number(options.pageBudget)||500))),
    wantEmails:options.wantEmails!==false,wantPhones:options.wantPhones!==false,
    concurrency:Math.max(1,Math.min(4,Math.floor(Number(options.concurrency)||4))),
    delay:Math.max(0,Math.min(5000,Number(options.delay??350))),
    // Internal guardrails for sites mode; UI uses the defaults. They are
    // options so the cap/stall behavior can be tested without 60k pages.
    queueCap:Math.max(1,Math.min(1000000,Math.floor(Number(options.queueCap)||DEEP_QUEUE_CAP))),
    totalQueueCap:Math.max(1,Math.min(1000000,Math.floor(Number(options.totalQueueCap)||DEEP_TOTAL_QUEUE_CAP))),
    stallPageLimit:Math.max(1,Math.min(100000,Math.floor(Number(options.stallPageLimit)||DEEP_STALL_LIMIT))),
    fetchImpl:options.fetchImpl||fetch
  }
}
function queriesFor(options){
  if(!options.keyword)return []
  if(!options.locations.length)return [{query:options.keyword,location:null}]
  return options.locations.map(location=>({query:options.keyword+' '+location.label,location}))
}
async function seedQueue(options,signal,pacer,emit){
  if(options.mode==='sites'){
    if(!options.sites.length)throw Error('Paste at least one website, or upload a CSV list of websites.')
    const queue=[],origins=new Set()
    for(const url of options.sites){
      queue.push({url,depth:0,location:null,via:'Provided website',score:1000,kind:'page'})
      const origin=originOf(url)
      if(origins.has(origin))continue
      origins.add(origin)
      // Discovery first: robots.txt names the sitemap indexes, and the
      // conventional /sitemap.xml covers sites that do not list one.
      queue.push({url:origin+'/robots.txt',depth:0,location:null,via:'robots.txt',score:990,kind:'robots'})
      queue.push({url:origin+'/sitemap.xml',depth:0,location:null,via:'Sitemap',score:980,kind:'sitemap'})
    }
    emit({type:'status',message:'Deep-crawling '+options.sites.length+' website'+(options.sites.length===1?'':'s')+
      ' — reading sitemaps to map every directory page.'})
    return queue
  }
  const queue=options.seeds.map(url=>({url,depth:0,location:null,via:'Pasted URL'}))
  for(const {query,location} of queriesFor(options)){
    if(signal.aborted)break
    emit({type:'status',message:'Searching '+options.engine+' for “'+query+'”'})
    try{
      const urls=await searchWeb({engine:options.engine,query,signal,fetchImpl:options.fetchImpl,pacer})
      emit({type:'status',message:urls.length+' search results for “'+query+'”'})
      queue.push(...urls.map(url=>({url,depth:0,location,via:'Search result'})))
    }catch(error){
      if(signal.aborted)throw error
      emit({type:'warning',message:error.message})
      if(/blocked automated search/.test(error.message)&&!queue.length)throw error
    }
  }
  if(!queue.length)throw Error('Add a keyword or paste at least one website URL.')
  return queue
}
function createHarvestRun(rawOptions,onEvent=()=>{}){
  const options=normalizeOptions(rawOptions),controller=new AbortController(),pacer=new Pacer(options.delay)
  const emit=event=>{try{onEvent(event)}catch{}}
  const deep=options.mode==='sites'
  const allowedHosts=new Set(options.sites.map(hostOf))
  let stopped=false
  const promise=(async()=>{
    const rows=[],seenRows=new Set(),visited=new Set(),queued=new Set(),announcedPatterns=new Set()
    let pages=0,errors=0,activeWorkers=0,sitemapsRead=0,listingsSkipped=0,listingPagesSkipped=0
    let lowPriorityDropped=0,totalQueueCapDropped=0,consecutiveNoNewContacts=0,stallSkipLowPriority=false
    let queueCapAnnounced=false,totalQueueCapAnnounced=false
    // Deep mode crawls by priority buckets (directory pages before profiles
    // before generic pages); search mode keeps its depth-ordered array.
    const buckets=new Map();let bucketSize=0
    const queue=[]
    const queueLength=()=>deep?bucketSize:queue.length
    function pushItems(items){
      for(const item of items){
        const key=item.url.replace(/\/$/,'')
        if(visited.has(key)||queued.has(key))continue
        if(deep){
          const score=item.score??10
          // Never fetch property-listing pages in sites mode. Do not add
          // them to the queued set either: a big realty sitemap can name
          // millions, and remembering every one is its own memory problem.
          if((!item.kind||item.kind==='page')&&isListingUrl(item.url)){listingPagesSkipped++;continue}
          if(score<DEEP_HIGH_PRIORITY_SCORE&&(stallSkipLowPriority||bucketSize>=options.queueCap)){
            lowPriorityDropped++
            if(bucketSize>=options.queueCap&&!queueCapAnnounced){
              queueCapAnnounced=true
              emit({type:'status',message:'Queue cap reached ('+options.queueCap.toLocaleString('en-US')+
                ' waiting) — skipping low-priority pages; directory and agent pages still queue.'})
            }
            continue
          }
          // Total waiting cap, whatever the priority: when full, a new
          // page only queues by evicting the lowest-priority waiting page,
          // so directory pages displace generic ones and the queue can
          // never grow to the millions a big sitemap names.
          if(bucketSize>=options.totalQueueCap){
            let lowest=null
            for(const [waitingScore,bucket] of buckets)
              if(bucket.head<bucket.items.length&&(lowest===null||waitingScore<lowest))lowest=waitingScore
            if(lowest===null||score<=lowest){
              lowPriorityDropped++;totalQueueCapDropped++
              if(!totalQueueCapAnnounced){
                totalQueueCapAnnounced=true
                emit({type:'status',message:'Total queue cap reached ('+options.totalQueueCap.toLocaleString('en-US')+
                  ' waiting) — dropping lowest-priority pages first.'})
              }
              continue
            }
            const bucket=buckets.get(lowest)
            queued.delete(bucket.items[bucket.head++].url.replace(/\/$/,''))
            bucketSize--;lowPriorityDropped++;totalQueueCapDropped++
            if(bucket.head>1000&&bucket.head*2>bucket.items.length){
              bucket.items=bucket.items.slice(bucket.head);bucket.head=0
            }
            if(!totalQueueCapAnnounced){
              totalQueueCapAnnounced=true
              emit({type:'status',message:'Total queue cap reached ('+options.totalQueueCap.toLocaleString('en-US')+
                ' waiting) — dropping lowest-priority pages first.'})
            }
          }
          queued.add(key)
          if(!buckets.has(score))buckets.set(score,{items:[],head:0})
          buckets.get(score).items.push(item);bucketSize++
        }else{
          queued.add(key);queue.push(item)
        }
      }
    }
    function nextItem(){
      if(!deep)return queue.shift()
      let best=null
      for(const [score,bucket] of buckets)
        if(bucket.head<bucket.items.length&&(best===null||score>best))best=score
      if(best===null)return undefined
      const bucket=buckets.get(best);bucketSize--
      if(bucketSize<options.queueCap)queueCapAnnounced=false
      if(bucketSize<options.totalQueueCap)totalQueueCapAnnounced=false
      const item=bucket.items[bucket.head++]
      // The worker marks it visited synchronously, so the queued set only
      // needs to remember pages still waiting.
      queued.delete(item.url.replace(/\/$/,''))
      if(bucket.head>1000&&bucket.head*2>bucket.items.length){
        bucket.items=bucket.items.slice(bucket.head);bucket.head=0
      }
      return item
    }
    function dropLowPriorityQueue(){
      let dropped=0
      for(const [score,bucket] of [...buckets]){
        if(score>=DEEP_HIGH_PRIORITY_SCORE)continue
        for(let i=bucket.head;i<bucket.items.length;i++)
          queued.delete(bucket.items[i].url.replace(/\/$/,''))
        dropped+=bucket.items.length-bucket.head
        bucketSize-=bucket.items.length-bucket.head
        buckets.delete(score)
      }
      lowPriorityDropped+=dropped
      return dropped
    }
    function noteDeepPageOutcome(newContacts){
      if(!deep)return
      if(newContacts>0){
        consecutiveNoNewContacts=0
        stallSkipLowPriority=false
        return
      }
      consecutiveNoNewContacts++
      if(consecutiveNoNewContacts<options.stallPageLimit)return
      consecutiveNoNewContacts=0
      stallSkipLowPriority=true
      const dropped=dropLowPriorityQueue()
      emit({type:'status',message:options.stallPageLimit+
        ' pages with no new contacts — likely listing pages; skipping ahead ('+
        dropped.toLocaleString('en-US')+' low-priority pages dropped).'})
    }
    function enqueueSitemapUrls(urls,depth){
      const items=[]
      for(const url of urls){
        if(!allowedHosts.has(hostOf(url)))continue
        const score=scoreSiteUrl(url)
        if(score<0){
          if(isListingUrl(url))listingPagesSkipped++
          continue
        }
        items.push({url,depth,location:null,via:'Sitemap',score,kind:'page'})
      }
      for(const url of deriveDirectoryPages(urls))
        if(allowedHosts.has(hostOf(url)))
          items.push({url,depth,location:null,via:'Directory page',score:900,kind:'page'})
      const before=queueLength();pushItems(items)
      for(const pattern of discoverPatterns(urls)){
        if(pattern.count<3||announcedPatterns.has(pattern.template))continue
        announcedPatterns.add(pattern.template)
        emit({type:'status',message:'Directory pattern '+pattern.template.slice(pattern.origin.length)+
          ' — '+pattern.count+' pages across '+pattern.states.length+' state'+(pattern.states.length===1?'':'s')+'.'})
      }
      return queueLength()-before
    }
    pushItems(await seedQueue(options,controller.signal,pacer,emit))
    const enough=()=>options.limit&&rows.length>=options.limit
    const depthCap=deep?6:3
    async function worker(){
      while(!controller.signal.aborted&&!enough()&&pages<options.pageBudget){
        const item=nextItem()
        if(!item){
          if(!activeWorkers)return
          await wait(25);continue
        }
        const key=item.url.replace(/\/$/,'')
        if(visited.has(key))continue
        visited.add(key);pages++;activeWorkers++
        emit({type:'progress',pages,queued:queueLength(),found:rows.length,message:'Reading '+item.url})
        let page
        try{
          page=await fetchPage(item.url,{signal:controller.signal,fetchImpl:options.fetchImpl,pacer,
            maxBytes:item.kind==='sitemap'?12000000:3000000})
          if(!page.ok)throw Error('Returned '+page.status)
          const type=page.headers.get('content-type')||''
          if(type&&!/(?:text\/html|application\/xhtml|xml|json|text\/plain)/i.test(type))throw Error('Not a web page ('+type.split(';')[0]+')')
        }catch(error){
          activeWorkers--
          if(controller.signal.aborted)return
          if(deep&&item.kind&&item.kind!=='page'){
            emit({type:'status',message:'No '+(item.kind==='robots'?'robots.txt':'sitemap')+' at '+item.url+
              ' ('+error.message+') — continuing with page links.'})
            continue
          }
          if(deep&&(!item.kind||item.kind==='page'))noteDeepPageOutcome(0)
          errors++;emit({type:'warning',message:item.url+' — '+error.message});continue
        }
        if(deep&&item.kind==='robots'){
          const listed=parseRobotsSitemaps(page.html).filter(url=>allowedHosts.has(hostOf(url)))
          // Property-listing sitemaps would flood the queue with homes for
          // sale; agent/office/team directories are the contact pages.
          const sitemaps=listed.filter(url=>!isListingSitemapUrl(url))
          listingsSkipped+=listed.length-sitemaps.length
          pushItems(sitemaps.map(url=>({url,depth:0,location:null,via:'robots.txt',score:970,kind:'sitemap'})))
          if(sitemaps.length)emit({type:'status',message:'robots.txt lists '+sitemaps.length+' directory sitemap'+
            (sitemaps.length===1?'':'s')+' for '+hostOf(item.url)+
            (listingsSkipped?' ('+listingsSkipped+' listing sitemaps skipped)':'')+'.'})
          activeWorkers--;continue
        }
        if(deep&&item.kind==='sitemap'){
          sitemapsRead++
          if(sitemapsRead>400){
            emit({type:'status',message:'Sitemap limit reached (400 files) — crawling the pages already queued.'})
            activeWorkers--;continue
          }
          const {index,urls}=extractSitemapUrls(page.html)
          if(index){
            const children=[]
            for(const url of urls){
              if(!allowedHosts.has(hostOf(url)))continue
              // Property-listing sitemaps would flood the queue with homes
              // for sale; agent/office/team directories are the contact pages.
              if(isListingSitemapUrl(url)){listingsSkipped++;continue}
              // Below directory pages (700+) so results stream while
              // later states are still being discovered, but above
              // city/area and generic pages so discovery keeps moving.
              children.push({url,depth:item.depth+1,location:null,via:'Sitemap index',score:500,kind:'sitemap'})
            }
            const before=queueLength();pushItems(children)
            emit({type:'status',message:'Sitemap index '+item.url+' — '+(queueLength()-before)+' directory sitemaps queued'+
              (listingsSkipped?', '+listingsSkipped+' listing sitemaps skipped':'')+'.'})
          }else{
            const added=enqueueSitemapUrls(urls,item.depth+1)
            emit({type:'status',message:'Sitemap '+item.url.split('/').pop()+' — '+added+' pages queued ('+
              queueLength()+' waiting).'})
          }
          activeWorkers--;continue
        }
        const city=item.location?.label||'',rowsBefore=rows.length
        for(const row of extractRecords(page.html,{sourceUrl:page.url,city,wantEmails:options.wantEmails,wantPhones:options.wantPhones})){
          if(enough())break
          const rowKey=row.email?'e:'+row.email:'p:'+row.phone
          if(seenRows.has(rowKey))continue
          seenRows.add(rowKey);rows.push(row)
          emit({type:'row',row,found:rows.length,pages,queued:queueLength()})
        }
        noteDeepPageOutcome(rows.length-rowsBefore)
        if(enough()||item.depth>=depthCap){activeWorkers--;continue}
        if(deep){
          // Link-text scores use crawlLinks' own small scale and can stack
          // (contact + team + pattern); cap their contribution below the
          // directory tier so a generic page never outranks agent pages.
          const items=crawlLinks(page.html,page.url,[])
            .filter(link=>allowedHosts.has(hostOf(link.url)))
            .map(link=>({url:link.url,depth:item.depth+1,location:null,via:link.text,
              score:Math.max(Math.min(link.score,400),scoreSiteUrl(link.url)),kind:'page'}))
          const linked=anchors(page.html,page.url).map(link=>link.url)
          for(const url of linked){
            if(!allowedHosts.has(hostOf(url)))continue
            const score=scoreSiteUrl(url)
            if(score>=DEEP_HIGH_PRIORITY_SCORE)items.push({url,depth:item.depth+1,location:null,via:'Directory link',score,kind:'page'})
          }
          for(const url of deriveDirectoryPages(linked))
            if(allowedHosts.has(hostOf(url)))
              items.push({url,depth:item.depth+1,location:null,via:'Directory page',score:900,kind:'page'})
          pushItems(items)
        }else{
          pushItems(crawlLinks(page.html,page.url,options.locations)
            .map(link=>({url:link.url,depth:item.depth+1,location:item.location,via:link.text})))
          queue.sort((a,b)=>a.depth-b.depth)
        }
        activeWorkers--
      }
    }
    await Promise.all(Array.from({length:options.concurrency},worker))
    const summary={rows,found:rows.length,pages,errors,stopped:stopped||controller.signal.aborted,
      emails:rows.filter(r=>r.email).length,phones:rows.filter(r=>r.phone).length,
      mode:options.mode,sitemaps:sitemapsRead,listingPagesSkipped,lowPriorityDropped,totalQueueCapDropped}
    emit({type:'done',...summary})
    return summary
  })()
  return {promise,stop(){stopped=true;controller.abort(Error('Stopped'))}}
}
async function runHarvest(options,onEvent){
  return createHarvestRun(options,onEvent).promise
}
async function findContactPage(site,{signal,fetchImpl=fetch,pacer}={}){
  const start=validUrl(site)
  if(!start)throw Error('Invalid website')
  const origin=originOf(start),candidates=[],seen=new Set()
  const add=url=>{
    const value=validUrl(url,origin)
    if(value&&!seen.has(value)){seen.add(value);candidates.push(value)}
  }
  if(/\/(?:contact|contact-us|contactus)(?:\/|$)/i.test(new URL(start).pathname))add(start)
  for(const path of ['/contact','/contact-us','/contactus'])add(origin+path)
  let firstContact=null,homepage=null
  for(let i=0;i<candidates.length;i++){
    const url=candidates[i]
    let page
    try{
      page=await fetchPage(url,{signal,fetchImpl,pacer})
      if(!page.ok)continue
    }catch(error){
      if(signal?.aborted)throw error
      continue
    }
    if(url===origin+'/'||url===origin)homepage=page
    const form=parseForm(page.html,page.url)
    const contactish=/contact/i.test(page.url)||/contact/i.test(pageTitle(page.html))
    if(contactish&&!firstContact)firstContact={...page,form}
    if(form&&formScore(form)>=10)return {...page,form}
    if(i===candidates.length-1&&!homepage){
      try{
        homepage=await fetchPage(origin+'/',{signal,fetchImpl,pacer})
        if(homepage.ok)for(const link of findContactLinks(homepage.html,homepage.url))add(link)
      }catch(error){if(signal?.aborted)throw error}
    }
  }
  return firstContact
}
function fillForm(form,profile){
  const first=clean(profile.name).split(/\s+/)[0]||'',last=clean(profile.name).split(/\s+/).slice(1).join(' ')
  const values={name:profile.name,firstName:first,lastName:last,email:profile.email,phone:profile.phone,
    message:profile.message,subject:'Website inquiry'}
  const data=new URLSearchParams(),missing=[]
  for(const field of form.fields){
    if(!field.name||['submit','button','image','file','reset'].includes(field.type))continue
    const kind=fieldKind(field)
    if(kind==='honeypot'){data.set(field.name,'');continue}
    if(field.type==='checkbox'||field.type==='radio'){
      if(field.checked)data.append(field.name,field.value||'on')
      else if(field.required)missing.push(field.label||field.name)
      continue
    }
    if(field.tag==='select'){
      const chosen=field.options.find(o=>o.selected&&o.value)||field.options.find(o=>o.value&&!/select|choose/i.test(o.label))
      if(chosen)data.set(field.name,chosen.value)
      else if(field.required)missing.push(field.label||field.name)
      continue
    }
    const value=kind==='hidden'?field.value:values[kind]??field.value
    if(value!==undefined&&value!=='')data.set(field.name,value)
    else if(field.required)missing.push(field.label||field.name)
  }
  return {data,missing}
}
async function submitContactForm({url,html,profile,signal,fetchImpl=fetch,pacer,cookies=''}={}){
  const form=parseForm(html,url)
  if(!form)return {ok:false,status:'skipped',reason:'No contact form found',url}
  if(form.captcha)return {ok:false,status:'skipped',reason:'CAPTCHA present',url}
  const kinds=form.fields.map(fieldKind)
  if(!kinds.includes('message'))return {ok:false,status:'skipped',reason:'No message box',url}
  const {data,missing}=fillForm(form,profile)
  if(missing.length)return {ok:false,status:'skipped',reason:'Required field needs a choice: '+missing[0],url}
  if(!form.action)return {ok:false,status:'skipped',reason:'Form has no submit address',url}
  let target=form.action,body,headers={Referer:url,Origin:originOf(url)}
  if(cookies)headers.Cookie=cookies
  if(form.method==='get'){
    const u=new URL(target)
    for(const [key,value] of data)u.searchParams.set(key,value)
    target=u.href
  }else if(form.enctype.includes('multipart/form-data')){
    body=new FormData()
    for(const [key,value] of data)body.append(key,value)
  }else if(form.enctype.includes('text/plain')){
    body=[...data].map(([k,v])=>k+'='+v).join('\r\n')
    headers['Content-Type']='text/plain'
  }else{
    body=data
    headers['Content-Type']='application/x-www-form-urlencoded'
  }
  try{
    const response=await fetchPage(target,{signal,fetchImpl,pacer,method:form.method==='get'?'GET':'POST',body,headers,redirect:'manual'})
    if(response.status>=200&&response.status<400)return {ok:true,status:'sent',reason:'Submitted · HTTP '+response.status,
      url,action:target,httpStatus:response.status,location:response.location}
    return {ok:false,status:'failed',reason:'Submit returned HTTP '+response.status,url,action:target,httpStatus:response.status}
  }catch(error){
    if(signal?.aborted)throw error
    return {ok:false,status:'failed',reason:error.message,url,action:target}
  }
}
function cookieHeader(headers){
  const values=typeof headers.getSetCookie==='function'?headers.getSetCookie():
    String(headers.get('set-cookie')||'').split(/,(?=[^;,]+=)/)
  return values.map(v=>v.split(';')[0].trim()).filter(Boolean).join('; ')
}
function createContactRun(rawOptions,onEvent=()=>{}){
  const options=normalizeOptions(rawOptions),controller=new AbortController(),pacer=new Pacer(options.delay)
  const profile={
    name:clean(rawOptions.profile?.name).slice(0,160),email:clean(rawOptions.profile?.email).toLowerCase().slice(0,254),
    phone:clean(rawOptions.profile?.phone).slice(0,80),message:clean(rawOptions.profile?.message).slice(0,7000)
  }
  const emit=event=>{try{onEvent(event)}catch{}}
  let stopped=false
  const promise=(async()=>{
    if(!profile.name||!validEmail(profile.email)||!profile.phone||!profile.message)
      throw Error('Fill your name, email, phone and message first.')
    const queue=await seedQueue(options,controller.signal,pacer,emit)
    const sites=[],seenHosts=new Set()
    for(const item of queue){
      const host=hostOf(item.url)
      if(!seenHosts.has(host)){seenHosts.add(host);sites.push(item)}
    }
    const log=[];let sent=0,skipped=0,failed=0,checked=0
    const enough=()=>options.limit&&sent>=options.limit
    async function worker(){
      while(!controller.signal.aborted&&!enough()&&checked<options.pageBudget){
        const item=sites.shift()
        if(!item)return
        checked++
        emit({type:'progress',checked,sent,skipped,failed,queued:sites.length,message:'Checking '+originOf(item.url)})
        let result
        try{
          const contact=await findContactPage(item.url,{signal:controller.signal,fetchImpl:options.fetchImpl,pacer})
          if(!contact)result={ok:false,status:'skipped',reason:'No contact page found',url:originOf(item.url)}
          else result=await submitContactForm({url:contact.url,html:contact.html,profile,
            signal:controller.signal,fetchImpl:options.fetchImpl,pacer,cookies:cookieHeader(contact.headers)})
        }catch(error){
          if(controller.signal.aborted)return
          result={ok:false,status:'failed',reason:error.message,url:originOf(item.url)}
        }
        if(result.status==='sent')sent++
        else if(result.status==='skipped')skipped++
        else failed++
        const entry={...result,site:originOf(item.url),checkedAt:new Date().toISOString()}
        log.push(entry)
        emit({type:'log',entry,checked,sent,skipped,failed,queued:sites.length})
      }
    }
    await Promise.all(Array.from({length:Math.min(2,options.concurrency)},worker))
    const summary={log,sent,skipped,failed,checked,stopped:stopped||controller.signal.aborted}
    emit({type:'done',...summary})
    return summary
  })()
  return {promise,stop(){stopped=true;controller.abort(Error('Stopped'))}}
}
async function runContact(options,onEvent){
  return createContactRun(options,onEvent).promise
}
module.exports={
  PROVIDERS,USER_AGENT,decode,validUrl,hostOf,originOf,pageTitle,validEmail,learnDomains,
  extractEmails,extractPhones,extractRecords,normalizePhone,anchors,findContactLinks,
  parseLocation,parseLocations,detectUrlPattern,expandPattern,crawlLinks,
  parseSiteList,parseRobotsSitemaps,extractSitemapUrls,discoverPatterns,deriveDirectoryPages,scoreSiteUrl,isListingUrl,isListingSitemapUrl,
  DEEP_QUEUE_CAP,DEEP_TOTAL_QUEUE_CAP,DEEP_STALL_LIMIT,DEEP_HIGH_PRIORITY_SCORE,
  parseForms,parseForm,fieldKind,formScore,fillForm,Pacer,fetchPage,
  searchUrl,parseSearchResults,searchWeb,normalizeOptions,queriesFor,
  createHarvestRun,runHarvest,findContactPage,submitContactForm,createContactRun,runContact
}

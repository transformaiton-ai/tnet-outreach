const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const H=require('../app/harvest.cjs')

const fixture=fs.readFileSync(path.join(__dirname,'fixtures/coldwell-irvine.html'),'utf8')
const response=(html,status=200,url='https://example.com/')=>{
  const r=new Response(html,{status,headers:{'content-type':'text/html'}})
  Object.defineProperty(r,'url',{value:url})
  return r
}

test('extracts mailto, JSON emails and phones from the Coldwell fixture',()=>{
  const emails=H.extractEmails(fixture,{sourceUrl:'https://www.coldwellbanker.com/ca/irvine/offices/test'})
  assert.deepEqual(emails.map(v=>v.email),[
    'erol.bayraktar@camoves.com','jeff.anderson@cbrealty.com',
    'rochelle.armstrong@camoves.com','saul.barajas@camoves.com'
  ])
  assert.equal(emails.find(v=>v.email.startsWith('jeff.')).name,'Jeff Anderson')
  assert.equal(emails.find(v=>v.email.startsWith('rochelle.')).name,'Shelley Armstrong')
  const phones=H.extractPhones(fixture)
  assert.ok(phones.some(v=>v.phone==='(949) 872-6285'&&v.name==='Jeff Anderson'))
  assert.equal(phones.filter(v=>v.phone==='(949) 697-3728').length,1)
  const records=H.extractRecords(fixture,{sourceUrl:'https://www.coldwellbanker.com/ca/irvine/offices/test',city:'Irvine, CA'})
  assert.equal(records.find(v=>v.email.startsWith('jeff.')).phone,'(949) 872-6286')
})

test('domain learning, provider pass and dedupe',()=>{
  const html=`<title>Acme</title><a href="mailto:info@acme.com">mail</a>
    <script>{"emailAddress":"owner@acme.com"}</script>
    <p>sales@acme.com sales@acme.com helper@gmail.com other@elsewhere.com</p>`
  const emails=H.extractEmails(html)
  assert.deepEqual(H.learnDomains(emails),['acme.com','elsewhere.com'])
  assert.equal(emails.find(v=>v.email==='sales@acme.com').via,'domain-learned')
  assert.equal(emails.find(v=>v.email==='helper@gmail.com').via,'provider')
  assert.equal(emails.filter(v=>v.email==='sales@acme.com').length,1)
})

test('phone normalization rejects non-NANP and placeholder numbers',()=>{
  assert.equal(H.normalizePhone('+1 949-872-6285'),'(949) 872-6285')
  assert.equal(H.normalizePhone('949.872.6285'),'(949) 872-6285')
  assert.equal(H.normalizePhone('+44 20 7946 0958'),'')
  assert.equal(H.normalizePhone('(555) 123-4567'),'')
})

test('detects and expands city/state directory URL patterns',()=>{
  const url='https://www.coldwellbanker.com/city/ny/plattsburgh-town/agents'
  assert.deepEqual(H.detectUrlPattern(url),{
    url,origin:'https://www.coldwellbanker.com',parts:['city','ny','plattsburgh-town','agents'],
    stateAt:1,cityAt:2,state:'NY',city:'plattsburgh-town'
  })
  assert.deepEqual(H.expandPattern(url,['San Diego, CA','Los Angeles, CA','92618']),[
    'https://www.coldwellbanker.com/city/ca/san-diego/agents',
    'https://www.coldwellbanker.com/city/ca/los-angeles/agents'
  ])
  const links=H.crawlLinks('<a href="/contact">Contact</a><a href="/sitemap/real-estate">Sitemap</a><a href="/about">About</a>',
    'https://www.coldwellbanker.com/city/ny/plattsburgh-town/agents',['San Diego, CA'])
  assert.equal(links[0].url,'https://www.coldwellbanker.com/city/ca/san-diego/agents')
  assert.ok(links.some(v=>v.url.endsWith('/contact')))
})

test('finds contact links and parses a complete form with hidden fields',()=>{
  const html=`<a href="/about">About</a><a href="/contact-us">Contact us</a>
    <form action="/send" method="post">
      <input type="hidden" name="token" value="abc123">
      <label for="n">Your name</label><input id="n" name="full_name" required>
      <input type="email" name="email" placeholder="Email" required>
      <input type="tel" name="mobile" placeholder="Phone">
      <label>Message <textarea name="comments" required></textarea></label>
      <input type="text" name="honeypot" value="">
      <button type="submit">Send</button>
    </form>`
  assert.deepEqual(H.findContactLinks(html,'https://example.com/'),['https://example.com/contact-us'])
  const form=H.parseForm(html,'https://example.com/contact')
  assert.equal(form.action,'https://example.com/send')
  assert.equal(form.method,'post')
  assert.deepEqual(form.fields.map(H.fieldKind),['hidden','name','email','phone','message','honeypot'])
  const filled=H.fillForm(form,{name:'Royal Dean',email:'royal@example.org',phone:'949-555-0100',message:'Hello there'})
  assert.equal(filled.data.get('token'),'abc123')
  assert.equal(filled.data.get('comments'),'Hello there')
  assert.deepEqual(filled.missing,[])
})

test('parses search engines and reports a Google block plainly',async()=>{
  const ddg='<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Facme.com%2F">Acme</a>'
  assert.deepEqual(H.parseSearchResults(ddg,'duckduckgo').urls,['https://acme.com/'])
  const bing='<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=a1'+Buffer.from('https://broker.example.org/agents').toString('base64url')+'">Broker</a></h2></li>'
  assert.deepEqual(H.parseSearchResults(bing,'bing').urls,['https://broker.example.org/agents'])
  await assert.rejects(()=>H.searchWeb({engine:'google',query:'realtors Irvine',delay:0,
    fetchImpl:async()=>response('<title>Sorry</title>Our systems have detected unusual traffic. CAPTCHA')}),
    /Google blocked automated search — switch engine/)
})

test('harvest run streams rows, expands directory links and honors the limit',async()=>{
  const pages=new Map([
    ['https://broker.com/city/ny/plattsburgh-town/agents',
      '<title>Broker</title><a href="mailto:one@broker.com">one</a>'],
    ['https://broker.com/city/ca/san-diego/agents',
      '<title>Broker</title><script>{"fullName":"Two Agent","cellPhone":"+19495550101","emailAddress":"two@broker.com"}</script>']
  ])
  const events=[]
  const summary=await H.runHarvest({
    seeds:['https://broker.com/city/ny/plattsburgh-town/agents'],locations:['San Diego, CA'],
    limit:2,pageBudget:10,delay:0,concurrency:1,
    fetchImpl:async url=>response(pages.get(url)||'missing',pages.has(url)?200:404,url)
  },event=>events.push(event))
  assert.equal(summary.found,2)
  assert.deepEqual(summary.rows.map(v=>v.email),['one@broker.com','two@broker.com'])
  assert.equal(events.filter(v=>v.type==='row').length,2)
  assert.equal(events.at(-1).type,'done')
})

test('harvest STOP aborts an in-flight page cleanly',async()=>{
  const run=H.createHarvestRun({seeds:['https://slow.example.com/'],delay:0,
    fetchImpl:(url,options)=>new Promise((_,reject)=>{
      options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true})
    })})
  setTimeout(()=>run.stop(),20)
  const summary=await run.promise
  assert.equal(summary.stopped,true)
  assert.equal(summary.found,0)
})

test('contact run finds /contact, submits fields and logs honest success',async()=>{
  const calls=[]
  const fetchImpl=async(url,options={})=>{
    calls.push({url,options})
    if(url==='https://agent.example.com/contact')return response(`<form action="/send" method="post">
      <input type="hidden" name="token" value="xyz"><input name="name" required>
      <input type="email" name="email" required><input type="tel" name="phone">
      <textarea name="message" required></textarea></form>`,200,url)
    if(url==='https://agent.example.com/send')return response('Thanks',200,url)
    return response('missing',404,url)
  }
  const summary=await H.runContact({
    seeds:['https://agent.example.com/'],limit:1,pageBudget:5,delay:0,
    profile:{name:'Royal Dean',email:'royal@example.org',phone:'949-555-0100',message:'Please call me.'},
    fetchImpl
  })
  assert.equal(summary.sent,1)
  assert.equal(summary.log[0].status,'sent')
  const post=calls.find(v=>v.url.endsWith('/send'))
  assert.equal(post.options.method,'POST')
  assert.equal(post.options.body.get('token'),'xyz')
  assert.equal(post.options.body.get('message'),'Please call me.')
})

test('contact submitter skips CAPTCHA and no-message forms without claiming success',async()=>{
  const profile={name:'Royal Dean',email:'royal@example.org',phone:'949-555-0100',message:'Hello'}
  const captcha=await H.submitContactForm({url:'https://example.com/contact',profile,
    html:'<form><textarea name="message"></textarea><div class="g-recaptcha" data-sitekey="x"></div></form>'})
  assert.deepEqual([captcha.ok,captcha.status,captcha.reason],[false,'skipped','CAPTCHA present'])
  const noMessage=await H.submitContactForm({url:'https://example.com/contact',profile,
    html:'<form><input type="email" name="email"></form>'})
  assert.deepEqual([noMessage.ok,noMessage.status,noMessage.reason],[false,'skipped','No message box'])
})

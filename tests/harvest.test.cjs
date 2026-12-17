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

test('parses pasted and CSV website lists into normalized sites',()=>{
  assert.deepEqual(H.parseSiteList('https://www.coldwellbanker.com/, example.com\nbroker.example.org/agents; https://www.coldwellbanker.com/'),
    ['https://www.coldwellbanker.com/','https://example.com/','https://broker.example.org/agents'])
  const csv=['Website,Company,Email',
    'https://www.coldwellbanker.com/,Coldwell Banker,info@coldwellbanker.com',
    '"example.com",Example,',
    'broker.example.org/agents,Broker,',
    'not a url,Nope,',
    'https://www.coldwellbanker.com/,Duplicate,'].join('\n')
  assert.deepEqual(H.parseSiteList(csv),
    ['https://www.coldwellbanker.com/','https://example.com/','https://broker.example.org/agents'])
  assert.deepEqual(H.parseSiteList(['coldwellbanker.com','https://example.com/path']),
    ['https://coldwellbanker.com/','https://example.com/path'])
  assert.deepEqual(H.parseSiteList(''),[])
  assert.deepEqual(H.parseSiteList('websites.csv, version 3.5, hello'),[])
})

test('parses robots sitemap lines and sitemap documents',()=>{
  assert.deepEqual(H.parseRobotsSitemaps(
    'User-agent: *\nSitemap: https://broker.com/sitemapindex-agents.xml\nSitemap: https://broker.com/sitemapindex-listings.xml\nDisallow: /admin'),
    ['https://broker.com/sitemapindex-agents.xml','https://broker.com/sitemapindex-listings.xml'])
  const index=H.extractSitemapUrls(`<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <sitemap><loc>https://broker.com/sitemap-agents-ca.xml</loc></sitemap>
    <sitemap><loc>https://broker.com/sitemap-agents-ny.xml</loc></sitemap></sitemapindex>`)
  assert.equal(index.index,true)
  assert.deepEqual(index.urls,['https://broker.com/sitemap-agents-ca.xml','https://broker.com/sitemap-agents-ny.xml'])
  const urlset=H.extractSitemapUrls(`<urlset><url><loc>https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA</loc></url>
    <url><loc>https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA</loc></url></urlset>`)
  assert.equal(urlset.index,false)
  assert.deepEqual(urlset.urls,['https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA'])
  assert.deepEqual(H.extractSitemapUrls('https://broker.com/a\nhttps://broker.com/b\nnot a url'),
    {index:false,urls:['https://broker.com/a','https://broker.com/b']})
})

test('discovers directory patterns and derives city pages at scale',()=>{
  const urls=[
    'https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111',
    'https://broker.com/ca/san-diego/agents/john-roe/aid-BBB222',
    'https://broker.com/ny/plattsburgh-town/agents/amy-poe/aid-CCC333',
    'https://broker.com/city/ca/san-diego/agents',
    'https://broker.com/about'
  ]
  const patterns=H.discoverPatterns(urls)
  const profiles=patterns.find(p=>p.template.includes('/{state}/{city}/agents/'))
  assert.equal(profiles.count,3)
  assert.deepEqual(profiles.states,['CA','NY'])
  assert.deepEqual(profiles.cities,['plattsburgh-town','san-diego'])
  assert.deepEqual(H.deriveDirectoryPages(urls).sort(),[
    'https://broker.com/city/ca/san-diego/agents',
    'https://broker.com/city/ny/plattsburgh-town/agents'
  ])
  assert.equal(H.scoreSiteUrl('https://broker.com/city/ca/san-diego/agents'),900)
  assert.equal(H.scoreSiteUrl('https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111'),850)
  assert.equal(H.scoreSiteUrl('https://broker.com/contact'),800)
  assert.equal(H.scoreSiteUrl('https://broker.com/property/123-main-st'),-1)
  assert.equal(H.scoreSiteUrl('https://broker.com/logo.png'),-1)
})

function deepFixture(){
  const agent=(name,email,phone)=>`<script>{"fullName":"${name}","emailAddress":"${email}","cellPhoneNumber":"${phone}"}</script>`
  const pages=new Map([
    ['https://broker.com/','<title>Broker</title><a href="/contact">Contact</a><a href="https://elsewhere.example.net/agents">Partner</a>'],
    ['https://broker.com/robots.txt','User-agent: *\nSitemap: https://broker.com/sitemapindex-agents.xml\nSitemap: https://broker.com/sitemapindex-listings.xml'],
    ['https://broker.com/sitemapindex-agents.xml',`<sitemapindex>
      <sitemap><loc>https://broker.com/sitemap-agents-ca.xml</loc></sitemap>
      <sitemap><loc>https://broker.com/sitemap-agents-ny.xml</loc></sitemap></sitemapindex>`],
    ['https://broker.com/sitemap-agents-ca.xml',`<urlset>
      <url><loc>https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111</loc></url>
      <url><loc>https://broker.com/ca/san-diego/agents/john-roe/aid-BBB222</loc></url>
      <url><loc>https://broker.com/ca/los-angeles/agents/amy-poe/aid-CCC333</loc></url>
      <url><loc>https://elsewhere.example.net/ca/san-diego/agents/eve/aid-DDD444</loc></url>
      <url><loc>https://broker.com/property/123-main-st</loc></url></urlset>`],
    ['https://broker.com/sitemap-agents-ny.xml',`<urlset>
      <url><loc>https://broker.com/ny/plattsburgh-town/agents/kim-fox/aid-EEE555</loc></url></urlset>`],
    ['https://broker.com/city/ca/san-diego/agents','<title>Broker San Diego</title>'+
      agent('Jane Doe','jane.doe@broker.com','+16198720101')+agent('John Roe','john.roe@broker.com','+16198720102')],
    ['https://broker.com/city/ca/los-angeles/agents','<title>Broker Los Angeles</title>'+
      agent('Amy Poe','amy.poe@broker.com','+12138720103')],
    ['https://broker.com/city/ny/plattsburgh-town/agents','<title>Broker Plattsburgh</title>'+
      agent('Kim Fox','kim.fox@broker.com','+15188720104')],
    ['https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111','<title>Jane Doe</title>'+agent('Jane Doe','jane.doe@broker.com','+16198720101')],
    ['https://broker.com/ca/san-diego/agents/john-roe/aid-BBB222','<title>John Roe</title>'+agent('John Roe','john.roe@broker.com','+16198720102')],
    ['https://broker.com/ca/los-angeles/agents/amy-poe/aid-CCC333','<title>Amy Poe</title>'+agent('Amy Poe','amy.poe@broker.com','+12138720103')],
    ['https://broker.com/ny/plattsburgh-town/agents/kim-fox/aid-EEE555','<title>Kim Fox</title>'+agent('Kim Fox','kim.fox@broker.com','+15188720104')],
    ['https://broker.com/contact','<title>Contact Broker</title><a href="mailto:info@broker.com">info@broker.com</a>']
  ])
  const fetched=[]
  const fetchImpl=async url=>{
    fetched.push(url)
    return response(pages.get(url)||'missing',pages.has(url)?200:404,url)
  }
  return {pages,fetched,fetchImpl}
}

test('deep crawl: seed → robots → sitemap index → city pages, deduped, on-domain only',async()=>{
  const {fetched,fetchImpl}=deepFixture()
  const events=[]
  const summary=await H.runHarvest({
    mode:'sites',sites:'broker.com',limit:0,pageBudget:50,delay:0,concurrency:1,fetchImpl
  },event=>events.push(event))
  assert.equal(summary.mode,'sites')
  assert.deepEqual(summary.rows.map(r=>r.email).sort(),[
    'amy.poe@broker.com','info@broker.com','jane.doe@broker.com','john.roe@broker.com','kim.fox@broker.com'
  ])
  assert.equal(summary.rows.find(r=>r.email==='jane.doe@broker.com').phone,'(619) 872-0101')
  assert.equal(summary.rows.find(r=>r.email==='jane.doe@broker.com').name,'Jane Doe')
  // Listing sitemaps, listing pages and off-domain pages are never fetched.
  assert.ok(!fetched.some(url=>url.includes('listings')))
  assert.ok(!fetched.some(url=>url.includes('/property/')))
  assert.ok(!fetched.some(url=>url.includes('elsewhere.example.net')))
  // City directory pages are read before individual profiles.
  assert.ok(fetched.indexOf('https://broker.com/city/ca/san-diego/agents')<
    fetched.indexOf('https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111'))
  assert.ok(events.some(e=>e.type==='status'&&/Directory pattern/.test(e.message)))
  assert.equal(events.at(-1).type,'done')
})

test('deep crawl honors the result limit and STOP',async()=>{
  const first=deepFixture()
  const limited=await H.runHarvest({
    mode:'sites',sites:['https://broker.com/'],limit:2,pageBudget:50,delay:0,concurrency:1,fetchImpl:first.fetchImpl
  })
  assert.equal(limited.found,2)
  const run=H.createHarvestRun({mode:'sites',sites:'broker.com',delay:0,
    fetchImpl:(url,options)=>new Promise((_,reject)=>{
      options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true})
    })})
  setTimeout(()=>run.stop(),20)
  const stopped=await run.promise
  assert.equal(stopped.stopped,true)
  assert.equal(stopped.found,0)
  await assert.rejects(()=>H.runHarvest({mode:'sites',sites:'',delay:0,fetchImpl:first.fetchImpl}),
    /Paste at least one website/)
})

test('listing-pattern URLs are skipped while directory pages are kept',()=>{
  const skipped=[
    'https://www.remax.com/homes-for-sale/wa/shaw-island/city/9026859',
    'https://www.exprealty.com/durham-ca-real-estate/condos',
    'https://broker.com/homes/austin',
    'https://broker.com/townhomes/austin',
    'https://broker.com/property/123-main-st',
    'https://broker.com/properties/123-main-st',
    'https://broker.com/listing/123-main-st',
    'https://broker.com/listings/austin',
    'https://broker.com/austin/for-sale',
    'https://broker.com/austin/for-rent',
    'https://broker.com/rentals/austin',
    'https://broker.com/mls/123456',
    'https://broker.com/sold/austin',
    'https://broker.com/open-houses/austin',
    'https://broker.com/agents/jane-doe/listings'
  ]
  for(const url of skipped){
    assert.equal(H.isListingUrl(url),true,url)
    assert.equal(H.scoreSiteUrl(url),-1,url)
  }
  const kept=[
    'https://www.remax.com/usa/en/real-estate-agents',
    'https://www.exprealty.com/durham-ca-real-estate/agents',
    'https://www.exprealty.com/durham-ca-real-estate/',
    'https://broker.com/austin-tx-real-estate/',
    'https://www.compass.com/agents/',
    'https://broker.com/city/ca/san-diego/agents',
    'https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111',
    'https://broker.com/offices/seattle',
    'https://broker.com/team',
    'https://broker.com/about',
    'https://broker.com/contact',
    'https://broker.com/smith-real-estate/about',
    'https://broker.com/homes-for-sale/wa/seattle/agents'
  ]
  for(const url of kept){
    assert.equal(H.isListingUrl(url),false,url)
    assert.ok(H.scoreSiteUrl(url)>=300,url)
  }
})

test('area/address sitemaps queue city and agent pages but not listing children',async()=>{
  // eXp-style regression: area-pages/address-pages sitemap indexes are
  // directory sitemaps, and the city routes inside them must queue even
  // though their segments end in "-real-estate".
  assert.equal(H.isListingSitemapUrl('https://www.exprealty.com/sitemap-area-pages.xml'),false)
  assert.equal(H.isListingSitemapUrl('https://www.exprealty.com/sitemap-address-pages.xml'),false)
  assert.equal(H.isListingSitemapUrl('https://broker.com/sitemapindex-listings.xml'),true)
  assert.equal(H.isListingSitemapUrl('https://broker.com/sitemap-properties.xml'),true)
  const agent=(name,email,phone)=>`<script>{"fullName":"${name}","emailAddress":"${email}","cellPhoneNumber":"${phone}"}</script>`
  const pages=new Map([
    ['https://broker.com/','<title>Broker</title>'],
    ['https://broker.com/robots.txt','User-agent: *\nSitemap: https://broker.com/sitemap-area-pages.xml\nSitemap: https://broker.com/sitemap-address-pages.xml'],
    ['https://broker.com/sitemap-area-pages.xml',`<sitemapindex>
      <sitemap><loc>https://broker.com/sitemap-area-pages-ca.xml</loc></sitemap></sitemapindex>`],
    ['https://broker.com/sitemap-address-pages.xml',`<sitemapindex>
      <sitemap><loc>https://broker.com/sitemap-address-pages-ca.xml</loc></sitemap></sitemapindex>`],
    ['https://broker.com/sitemap-area-pages-ca.xml',`<urlset>
      <url><loc>https://broker.com/durham-ca-real-estate/</loc></url>
      <url><loc>https://broker.com/durham-ca-real-estate/agents</loc></url>
      <url><loc>https://broker.com/durham-ca-real-estate/condos</loc></url></urlset>`],
    ['https://broker.com/sitemap-address-pages-ca.xml',`<urlset>
      <url><loc>https://broker.com/chico-ca-real-estate/</loc></url>
      <url><loc>https://broker.com/chico-ca-real-estate/homes-for-sale</loc></url></urlset>`],
    ['https://broker.com/durham-ca-real-estate/','<title>Durham</title>'+
      agent('Jane Doe','jane.doe@broker.com','+19198720101')],
    ['https://broker.com/durham-ca-real-estate/agents','<title>Durham agents</title>'+
      agent('John Roe','john.roe@broker.com','+19198720102')],
    ['https://broker.com/chico-ca-real-estate/','<title>Chico</title>'+
      agent('Amy Poe','amy.poe@broker.com','+15308720103')]
  ])
  const fetched=[]
  const summary=await H.runHarvest({
    mode:'sites',sites:'broker.com',limit:0,pageBudget:50,delay:0,concurrency:1,
    fetchImpl:async url=>{fetched.push(url);return response(pages.get(url)||'missing',pages.has(url)?200:404,url)}
  })
  assert.deepEqual(summary.rows.map(r=>r.email).sort(),
    ['amy.poe@broker.com','jane.doe@broker.com','john.roe@broker.com'])
  assert.ok(fetched.includes('https://broker.com/durham-ca-real-estate/'))
  assert.ok(fetched.includes('https://broker.com/durham-ca-real-estate/agents'))
  assert.ok(fetched.includes('https://broker.com/chico-ca-real-estate/'))
  assert.ok(!fetched.some(url=>url.includes('/condos')))
  assert.ok(!fetched.some(url=>url.includes('homes-for-sale')))
})

test('deep crawl queue cap drops low-priority pages but keeps agent pages',async()=>{
  assert.equal(H.DEEP_QUEUE_CAP,60000)
  const generic=Array.from({length:10},(_,i)=>`<url><loc>https://broker.com/page-${i+1}</loc></url>`).join('')
  const agents=Array.from({length:3},(_,i)=>`<url><loc>https://broker.com/agents/agent-${i+1}</loc></url>`).join('')
  const pages=new Map([
    ['https://broker.com/','<title>Broker</title>'],
    ['https://broker.com/robots.txt','User-agent: *\nSitemap: https://broker.com/sitemap-pages.xml'],
    ['https://broker.com/sitemap-pages.xml',`<urlset>${generic}${agents}`+
      '<url><loc>https://www.remax.com/homes-for-sale/wa/shaw-island/city/9026859</loc></url>'+
      '<url><loc>https://broker.com/homes-for-sale/wa/shaw-island/city/9026859</loc></url></urlset>']
  ])
  const fetched=[],events=[]
  const summary=await H.runHarvest({
    mode:'sites',sites:'broker.com',limit:0,pageBudget:5,delay:0,concurrency:1,queueCap:5,
    fetchImpl:async url=>{
      fetched.push(url)
      return response(pages.get(url)||'missing',pages.has(url)?200:404,url)
    }
  },event=>events.push(event))
  assert.ok(events.some(e=>e.type==='status'&&/Queue cap reached \(5 waiting\)/.test(e.message)))
  assert.equal(summary.lowPriorityDropped,5)
  // 5 generic pages filled the cap; all 3 agent pages still queued behind
  // it, and the first page read after the sitemap is an agent page.
  assert.equal(events.filter(e=>e.type==='progress').at(-1).queued,7)
  assert.ok(fetched.includes('https://broker.com/agents/agent-1'))
  assert.equal(summary.listingPagesSkipped,1)
  assert.ok(!fetched.some(url=>url.includes('homes-for-sale')))
})

test('deep crawl stall guard drops low-priority queue and keeps directory pages',async()=>{
  assert.equal(H.DEEP_STALL_LIMIT,500)
  const generic=Array.from({length:12},(_,i)=>`<url><loc>https://broker.com/page-${i+1}</loc></url>`).join('')
  const pages=new Map([
    ['https://broker.com/','<title>Broker</title>'],
    ['https://broker.com/robots.txt','User-agent: *\nSitemap: https://broker.com/sitemap-pages.xml'],
    ['https://broker.com/sitemap-pages.xml',`<urlset>${generic}</urlset>`],
    ['https://broker.com/page-4','<title>Generic</title><a href="/agents">Agents</a><a href="/page-99">More</a>'],
    ['https://broker.com/agents','<title>Agents</title><a href="mailto:jane@broker.com">Jane</a>']
  ])
  const fetched=[],events=[]
  const summary=await H.runHarvest({
    mode:'sites',sites:'broker.com',limit:0,pageBudget:50,delay:0,concurrency:1,stallPageLimit:5,
    fetchImpl:async url=>{
      fetched.push(url)
      const html=pages.get(url)||(/^https:\/\/broker\.com\/page-\d+$/.test(url)?'<title>Generic</title>':'missing')
      return response(html,html==='missing'?404:200,url)
    }
  },event=>events.push(event))
  assert.equal(summary.found,1)
  assert.deepEqual(summary.rows.map(r=>r.email),['jane@broker.com'])
  assert.ok(fetched.includes('https://broker.com/agents'))
  assert.ok(!fetched.includes('https://broker.com/page-5'))
  assert.ok(!fetched.includes('https://broker.com/page-99'))
  assert.ok(events.some(e=>e.type==='status'&&
    /5 pages with no new contacts — likely listing pages; skipping ahead \(8 low-priority pages dropped\)/.test(e.message)))
  assert.equal(summary.lowPriorityDropped,8)
})

test('deep crawl stall guard finishes cleanly when only low-priority pages remain',async()=>{
  const generic=Array.from({length:12},(_,i)=>`<url><loc>https://broker.com/page-${i+1}</loc></url>`).join('')
  const pages=new Map([
    ['https://broker.com/','<title>Broker</title>'],
    ['https://broker.com/robots.txt','User-agent: *\nSitemap: https://broker.com/sitemap-pages.xml'],
    ['https://broker.com/sitemap-pages.xml',`<urlset>${generic}</urlset>`]
  ])
  const fetched=[]
  const summary=await H.runHarvest({
    mode:'sites',sites:'broker.com',limit:0,pageBudget:50,delay:0,concurrency:1,stallPageLimit:5,
    fetchImpl:async url=>{
      fetched.push(url)
      const html=pages.get(url)||(/^https:\/\/broker\.com\/page-\d+$/.test(url)?'<title>Generic</title>':'missing')
      return response(html,html==='missing'?404:200,url)
    }
  })
  assert.equal(summary.found,0)
  assert.ok(summary.pages<50)
  assert.ok(!fetched.includes('https://broker.com/page-5'))
  assert.equal(summary.stopped,false)
})

test('home-details and address-like listing pages are skipped, profiles kept',()=>{
  // Live Dec 17 evidence: RE/MAX crawled /{state}/{city}/home-details/…
  // listing pages (504 contacts in 2,377 pages, 84k queue) and eXp crawled
  // /{city}-real-estate/{neighborhood}/{house-number}-{street} address
  // pages (mostly 404s, 2.7M queue). Both shapes must never queue.
  const skipped=[
    'https://www.remax.com/wa/seattle/home-details/123-main-st/12345678901',
    'https://www.remax.com/wa/seattle/home-detail/123-main-st/12345678901',
    'https://broker.com/wa/seattle/property-details/123-main-st',
    'https://broker.com/wa/seattle/property-detail/123-main-st',
    'https://www.exprealty.com/durham-ca-real-estate/downtown/123-main-st',
    'https://www.exprealty.com/durham-ca-real-estate/downtown/4567-elm-ave',
    'https://broker.com/austin/neighborhood/89-oak-ridge-rd',
    'https://broker.com/austin/1200-congress-ave-apt-4',
    'https://broker.com/wa/seattle/123456789',
    'https://broker.com/wa/seattle/home-details/12345678901'
  ]
  for(const url of skipped){
    assert.equal(H.isListingUrl(url),true,url)
    assert.equal(H.scoreSiteUrl(url),-1,url)
  }
  assert.equal(H.isListingSitemapUrl('https://www.remax.com/sitemap-home-details-wa.xml'),true)
  const kept=[
    // Coldwell agent/office profiles keep their ID segments.
    'https://www.coldwellbanker.com/ca/san-diego/agents/jane-doe/aid-AAA111',
    'https://www.coldwellbanker.com/ca/irvine/offices/coldwell-banker-realty/oid-P00400000000030OYPAc4EOaNPSzUmPlcgfi8iIm',
    // Numeric IDs and address-like segments under a directory segment stay.
    'https://broker.com/agents/123456789',
    'https://broker.com/real-estate-agents/jane-doe/12345678',
    'https://broker.com/offices/123-main-st',
    'https://broker.com/team/12345678',
    // City/area and directory pages are untouched.
    'https://www.exprealty.com/durham-ca-real-estate/',
    'https://www.exprealty.com/durham-ca-real-estate/agents',
    'https://www.remax.com/usa/en/real-estate-agents',
    'https://broker.com/city/ca/san-diego/agents'
  ]
  for(const url of kept){
    assert.equal(H.isListingUrl(url),false,url)
    assert.ok(H.scoreSiteUrl(url)>=300,url)
  }
  // Directory tier decisively outranks city/area and generic pages.
  assert.ok(H.scoreSiteUrl('https://broker.com/agents')>=H.DEEP_HIGH_PRIORITY_SCORE)
  assert.ok(H.scoreSiteUrl('https://broker.com/contact')>=H.DEEP_HIGH_PRIORITY_SCORE)
  assert.ok(H.scoreSiteUrl('https://www.exprealty.com/durham-ca-real-estate/')<H.DEEP_HIGH_PRIORITY_SCORE)
  assert.ok(H.scoreSiteUrl('https://broker.com/some-page')<H.DEEP_HIGH_PRIORITY_SCORE)
})

test('deep crawl reads directory pages before city and generic pages',async()=>{
  // Sitemap lists generic and city pages first; priority must still fetch
  // city directory, agent, contact and directory pages ahead of them.
  const urls=[
    'https://broker.com/page-1',
    'https://broker.com/page-2',
    'https://broker.com/durham-ca-real-estate/',
    'https://broker.com/contact',
    'https://broker.com/agents',
    'https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111',
    'https://broker.com/city/ca/san-diego/agents',
    'https://broker.com/page-3'
  ]
  const pages=new Map([
    ['https://broker.com/','<title>Broker</title>'],
    ['https://broker.com/robots.txt','User-agent: *\nSitemap: https://broker.com/sitemap-pages.xml'],
    ['https://broker.com/sitemap-pages.xml',
      '<urlset>'+urls.map(url=>`<url><loc>${url}</loc></url>`).join('')+'</urlset>']
  ])
  const fetched=[]
  await H.runHarvest({
    mode:'sites',sites:'broker.com',limit:0,pageBudget:50,delay:0,concurrency:1,
    fetchImpl:async url=>{
      fetched.push(url)
      return response(pages.get(url)||'<title>Page</title>',200,url)
    }
  })
  const order=url=>fetched.indexOf(url)
  assert.ok(order('https://broker.com/city/ca/san-diego/agents')<order('https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111'))
  assert.ok(order('https://broker.com/ca/san-diego/agents/jane-doe/aid-AAA111')<order('https://broker.com/contact'))
  assert.ok(order('https://broker.com/contact')<order('https://broker.com/agents'))
  assert.ok(order('https://broker.com/agents')<order('https://broker.com/durham-ca-real-estate/'))
  assert.ok(order('https://broker.com/durham-ca-real-estate/')<order('https://broker.com/page-1'))
  assert.ok(order('https://broker.com/page-1')<order('https://broker.com/page-2'))
  assert.ok(order('https://broker.com/page-2')<order('https://broker.com/page-3'))
})

test('deep crawl total queue cap drops lowest priority first',async()=>{
  assert.equal(H.DEEP_TOTAL_QUEUE_CAP,120000)
  const generic=Array.from({length:10},(_,i)=>`<url><loc>https://broker.com/page-${i+1}</loc></url>`).join('')
  const agents=Array.from({length:3},(_,i)=>`<url><loc>https://broker.com/agents/agent-${i+1}</loc></url>`).join('')
  const pages=new Map([
    ['https://broker.com/','<title>Broker</title>'],
    ['https://broker.com/robots.txt','User-agent: *\nSitemap: https://broker.com/sitemap-pages.xml'],
    ['https://broker.com/sitemap-pages.xml',`<urlset>${generic}${agents}</urlset>`]
  ])
  const fetched=[],events=[]
  const summary=await H.runHarvest({
    mode:'sites',sites:'broker.com',limit:0,pageBudget:50,delay:0,concurrency:1,totalQueueCap:6,
    fetchImpl:async url=>{
      fetched.push(url)
      return response(pages.get(url)||'<title>Page</title>',200,url)
    }
  },event=>events.push(event))
  // Waiting never exceeds the total cap, whatever the priority mix.
  assert.ok(events.filter(e=>e.type==='progress').every(e=>e.queued<=6))
  assert.ok(events.some(e=>e.type==='status'&&/Total queue cap reached \(6 waiting\)/.test(e.message)))
  // 4 generic pages refused at the cap + 3 generic evicted by agent pages.
  assert.equal(summary.totalQueueCapDropped,7)
  assert.equal(summary.lowPriorityDropped,7)
  // All agent pages queue and crawl; only 3 generic pages survive.
  for(let i=1;i<=3;i++)assert.ok(fetched.includes('https://broker.com/agents/agent-'+i))
  assert.equal(fetched.filter(url=>/\/page-\d+$/.test(url)).length,3)
  assert.ok(fetched.indexOf('https://broker.com/agents/agent-1')<
    fetched.findIndex(url=>/\/page-\d+$/.test(url)))
})

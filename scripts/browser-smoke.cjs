// Requires playwright-core and an installed Chromium/Chrome executable.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const base=process.env.SMOKE_URL||'http://localhost:3000';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const password=process.env.DEMO_ADMIN_PASSWORD;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
 try{
  for(const [role,width] of [['admin',1440],['driver',390],['hospital_staff',390]]){
   const context=await browser.newContext({viewport:{width,height:900}});
   try{
    const page=await context.newPage();const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/dashboard');
    await page.getByLabel('Email').fill(role+'@demo.invalid');
    await page.getByLabel('Password',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Sign in'}).click();
    await page.getByRole('heading',{name:'Operations overview'}).waitFor();
    await page.getByText('Critical active cases').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Dashboard horizontal overflow: '+role);
    if(role==='admin'){
     await page.locator('#operations-nav').getByRole('link',{name:'New emergency',exact:true}).click();
     await page.getByPlaceholder('Latitude',{exact:true}).fill('0');
     await page.getByPlaceholder('Longitude',{exact:true}).fill('0.05');
     await page.getByRole('button',{name:'Critical',exact:true}).click();
     await page.getByRole('button',{name:'Create emergency',exact:true}).click();
     await page.getByRole('heading',{name:'Emergencies',exact:true}).waitFor();
     await page.getByRole('link',{name:'Analytics',exact:true}).click();
     await page.getByRole('heading',{name:'Operational analytics'}).waitFor();
     await page.getByLabel('Period').selectOption('7');
     await page.getByText('Daily emergency activity').waitFor();
     await page.getByText('View exact daily counts').click();
     await page.getByRole('table').waitFor();
     await page.reload();await page.getByRole('heading',{name:'Operational analytics'}).waitFor();
     await page.getByText('Daily emergency activity').waitFor();
    }else{
     await page.getByRole('button',{name:'Menu +'}).click();
     assert.equal(await page.getByRole('link',{name:'Analytics',exact:true}).count(),0);
     await page.goto(base+'/analytics');
     await page.getByText('Access denied',{exact:true}).waitFor();
     await page.getByRole('button',{name:'Go to dashboard'}).click();
     await page.getByRole('heading',{name:'Operations overview'}).waitFor();
    }
    await page.getByRole('button',{name:'Sign out'}).click();
    await page.getByRole('button',{name:'Sign in'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS browser '+role+' at '+width+'px');
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

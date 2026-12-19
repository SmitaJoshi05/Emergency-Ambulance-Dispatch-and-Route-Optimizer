const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const base='http://localhost:3000';
const pass=process.env.DEMO_ADMIN_PASSWORD;
async function api(path,token,body,method='GET'){
  const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await res.json();
  assert.ok(res.ok,path+': '+res.status+' '+(data.message||''));
  return data;
}
async function fixture(){
  const login=async role=>(await api('/auth/login',null,{email:role+'@demo.invalid',password:pass},'POST')).token;
  const A=await login('admin'),D=await login('driver'),H=await login('hospital_staff');
  const fleet=await api('/ambulances',D),vehicle=fleet.ambulances[0],v='/ambulances/'+vehicle.id;
  await api(v+'/location',D,{latitude:0,longitude:0.012,source:'simulated',captured_at:new Date().toISOString()},'PATCH');
  const hospital=(await api('/hospitals',H)).hospitals[0];
  await api('/hospitals/'+hospital.id+'/capacity',H,{er_available:4,icu_available:2,beds_available:8,confirmed:true},'PUT');
  const extra=await api('/hospitals',A,{name:'Synthetic North Hospital',latitude:0.025,longitude:0.07,address:'Demo sector north',operational:true},'POST');
  await api('/hospitals/'+extra.id+'/capacity',A,{er_available:2,icu_available:1,beds_available:5,confirmed:true},'PUT');
  for(const [number,type] of [['DEMO-002','basic'],['DEMO-003','critical_care']])await api('/ambulances',A,{vehicle_number:number,vehicle_type:type,has_oxygen:true,has_defibrillator:type!=='basic',has_ventilator:type==='critical_care',capabilities_confirmed:true},'POST');
  const cases=[];
  for(const [i,severity,address,notes] of [[1,'critical','Synthetic sector A','Demo exercise: operator-confirmed simulated transfer'],[2,'medium','Synthetic sector B','Demo exercise: pending resource allocation'],[3,'low','Synthetic sector C','Demo exercise: pending review']]){
    const e=await api('/emergencies',A,{latitude:0.002*i,longitude:0.02+i*0.001,patient_name:'Demo case '+i,location_address:address,severity,description:notes},'POST');cases.push(e.emergency);
  }
  const e='/emergencies/'+cases[0].id;
  const req={vehicle_type:'advanced',has_oxygen:true,simulation:true};
  await api(e+'/dispatch',A,{...req,mode:'automatic',ambulance_id:vehicle.id,allow_approximate:true},'POST');
  await api(e+'/status',D,{status:'en_route'},'PATCH');
  await api(e+'/status',D,{status:'on_scene'},'PATCH');
  await api(e+'/hospital',A,{resource_kind:'er',hospital_id:hospital.id,mode:'automatic',allow_approximate:true},'POST');
  await api(e+'/status',D,{status:'transporting'},'PATCH');
  await api(e+'/route/refresh',D,{},'POST');
  return {activeRef:cases[0].reference_id,pendingRef:cases[1].reference_id};
}
(async()=>{
  const data=await fixture();
  fs.mkdirSync('screenshots',{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
    const page=await context.newPage();
    async function snap(name){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:'screenshots/'+name+'.png',fullPage:true,animations:'disabled'});console.log('Captured '+name+'.png');}
    await page.goto(base+'/login');await page.getByRole('button',{name:'Sign in'}).waitFor();await snap('01-login');
    await page.getByLabel('Email').fill('admin@demo.invalid');await page.getByLabel('Password',{exact:true}).fill(pass);await page.getByRole('button',{name:'Sign in'}).click();
    await page.getByText('Critical active cases').waitFor();await snap('02-operations-dashboard');
    const nav=label=>page.locator('#operations-nav').getByRole('link',{name:label,exact:true}).click();
    await nav('Emergencies');await page.getByText(/matching emergencies/).waitFor();await page.getByText(data.activeRef,{exact:true}).waitFor();await snap('03-emergency-management');
    await page.getByRole('row').filter({hasText:data.activeRef}).getByRole('button',{name:'Open'}).click();await page.getByText('Status history',{exact:true}).waitFor();await page.waitForTimeout(700);await snap('04-active-dispatch-details');
    await nav('Ambulance fleet');await page.getByText(/matching ambulances/).waitFor();await page.getByText('DEMO-003',{exact:true}).waitFor();await snap('05-ambulance-fleet');
    await nav('Fleet tracking');await page.getByText(/Connected · refreshed/).waitFor();await page.getByRole('button',{name:'DEMO-001',exact:true}).click();await page.getByRole('heading',{name:'Recent observations'}).waitFor();await page.waitForTimeout(700);await snap('06-fleet-tracking');
    await nav('Hospitals');await page.getByText('Synthetic North Hospital',{exact:true}).waitFor();await snap('07-hospital-capacity');
    await nav('Operational exceptions');await page.getByText(/open cases scanned/).waitFor();await snap('08-operational-exceptions');
    await nav('Notifications');await page.getByText(/unread/i).first().waitFor();await page.waitForTimeout(700);await snap('09-notifications');
    await nav('Analytics');await page.getByLabel('Period').selectOption('7');await page.getByText('Daily emergency activity').waitFor();await snap('10-operational-analytics');
    await context.close();
    const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
    const driver=await mobile.newPage();await driver.goto(base+'/login');await driver.getByLabel('Email').fill('driver@demo.invalid');await driver.getByLabel('Password',{exact:true}).fill(pass);await driver.getByRole('button',{name:'Sign in'}).click();await driver.getByText('Critical active cases').waitFor();
    await driver.screenshot({path:'screenshots/11-driver-mobile-dashboard.png',fullPage:true,animations:'disabled'});console.log('Captured 11-driver-mobile-dashboard.png');await mobile.close();
  }finally{await browser.close();}
  assert.equal(fs.readdirSync('screenshots').filter(x=>x.endsWith('.png')).length,11);
})().catch(e=>{console.error(e);process.exitCode=1;});

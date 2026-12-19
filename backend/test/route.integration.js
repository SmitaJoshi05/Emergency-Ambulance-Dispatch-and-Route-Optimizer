const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
const bcrypt=require('bcryptjs');
after(async()=>{await pool.end();await sequelize.close();});
test('scoped routing, refresh persistence, GPS invalidation, cooldown, hospital leg and release',async()=>{
  delete process.env.ROUTING_BASE_URL;
  const server=createApp().listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  const mock=http.createServer((req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    const coords=path.split('/').pop().split(';').map(p=>p.split(',').map(Number));
    res.end(JSON.stringify({code:'Ok',routes:[{duration:123,distance:1500,geometry:{type:'LineString',coordinates:coords},legs:[{steps:[{duration:123,distance:1500,name:'Synthetic Road',maneuver:{type:'depart',location:coords[0]}}]}]}]}));
  }).listen(0,'127.0.0.1');
  await new Promise(resolve=>mock.once('listening',resolve));
  async function login(email){const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:process.env.DEMO_ADMIN_PASSWORD})});assert.equal(r.status,200);return (await r.json()).token;}
  async function call(path,token,body,method='POST'){const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};}
  try{
    const admin=await login('admin@demo.invalid');
    const hash=await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD,12);
    const driver=await m.users.create({name:'Phase 7 synthetic driver',email:'phase7driver@demo.invalid',role:'driver',password:hash});
    const other=await m.users.create({name:'Phase 7 other driver',email:'phase7other@demo.invalid',role:'driver',password:hash});
    const [driverToken,otherToken,staffToken]=await Promise.all([driver.email,other.email,'hospital_staff@demo.invalid'].map(login));
    const now=new Date();
    const a=await m.ambulances.create({vehicle_number:'PHASE7-TEST-01',driver_id:driver.id,vehicle_type:'critical_care',has_ventilator:true,has_oxygen:true,capabilities_verified_at:now,status:'available',latitude:0,longitude:.01,gps_updated_at:now,gps_captured_at:now,location_source:'device'});
    const created=await call('/emergencies',admin,{latitude:0,longitude:0,severity:'critical'});
    assert.equal(created.status,201);const id=created.data.emergency.id,p='/emergencies/'+id;
    const dispatch=await call(p+'/dispatch',admin,{mode:'manual',ambulance_id:a.id,vehicle_type:'critical_care',has_ventilator:true,allow_approximate:true,override_reason:'Synthetic test'});
    assert.equal(dispatch.status,201,JSON.stringify(dispatch));const assignment=dispatch.data.assignment_id;
    assert.equal((await call(p+'/route',otherToken,undefined,'GET')).status,404);
    assert.equal((await call(p+'/route',staffToken,undefined,'GET')).status,403);
    assert.equal((await call(p+'/route/refresh',driverToken,{latitude:10})).status,400);
    assert.equal((await call(p+'/route',driverToken,undefined,'GET')).data.route,null);
    process.env.ROUTING_BASE_URL='http://127.0.0.1:'+mock.address().port;
    const results=await Promise.all([call(p+'/route/refresh',driverToken,{}),call(p+'/route/refresh',admin,{})]);
    assert.deepEqual(results.map(x=>x.status).sort(),[201,429],JSON.stringify(results));
    const r=results.find(x=>x.status===201).data.route;
    assert.equal(r.leg,'to_scene');assert.equal(r.estimate_type,'road_network');assert.equal(r.eta_seconds,123);
    assert.deepEqual(r.geometry.coordinates,[[.01,0],[0,0]]);
    const read=await call(p+'/route',driverToken,undefined,'GET');assert.equal(read.status,200);assert.equal(read.data.route.id,r.id,JSON.stringify(read));
    assert.equal(await m.route_history.count({where:{assignment_id:assignment}}),2);
    await m.ambulances.update({longitude:.02,gps_captured_at:new Date(Date.now()+1),gps_updated_at:new Date()},{where:{id:a.id}});
    assert.equal((await call(p+'/route',driverToken,undefined,'GET')).data.route,null);
    assert.equal((await call(p+'/route/refresh',admin,{})).status,429);
    const h=await m.hospitals.create({name:'Phase 7 synthetic hospital',latitude:0,longitude:.04,operational:true});
    await m.emergencies.update({assigned_hospital_id:h.id},{where:{id}});
    for(const status of ['en_route','on_scene','transporting'])assert.equal((await call(p+'/status',driverToken,{status},'PATCH')).status,200);
    const hospital=await call(p+'/route/refresh',driverToken,{});assert.equal(hospital.status,201,JSON.stringify(hospital));assert.equal(hospital.data.route.leg,'to_hospital');assert.deepEqual(hospital.data.route.context.destination,[.04,0]);
    await m.ambulances.update({gps_captured_at:new Date(Date.now()-180000)},{where:{id:a.id}});
    assert.equal((await call(p+'/route/refresh',admin,{})).status,409);
    assert.equal((await call(p+'/route',driverToken,undefined,'GET')).data.route,null);
    assert.equal((await call(p+'/status',admin,{status:'cancelled',reason:'Synthetic release'},'PATCH')).status,200);
    assert.equal((await call(p+'/route',driverToken,undefined,'GET')).status,404);
  }finally{delete process.env.ROUTING_BASE_URL;await Promise.all([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>mock.close(resolve))]);}
});

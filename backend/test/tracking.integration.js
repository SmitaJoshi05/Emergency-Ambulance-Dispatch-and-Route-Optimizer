const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
const bcrypt=require('bcryptjs');
after(async()=>{await pool.end();await sequelize.close();});
test('scoped tracking, atomic telemetry, rate limits, location freshness and hospital visibility',async()=>{
  const server=createApp().listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function login(email){const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:process.env.DEMO_ADMIN_PASSWORD})});assert.equal(r.status,200);return (await r.json()).token;}
  async function call(path,token,body,method='GET'){const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')};}
  try{
    const hash=await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD,12);
    const driver=await m.users.create({name:'Phase 8 driver',email:'phase8driver@demo.invalid',role:'driver',password:hash});
    const other=await m.users.create({name:'Phase 8 other driver',email:'phase8other@demo.invalid',role:'driver',password:hash});
    const [admin,dt,ot,staff]=await Promise.all(['admin@demo.invalid',driver.email,other.email,'hospital_staff@demo.invalid'].map(login));
    const a=await m.ambulances.create({vehicle_number:'PHASE8-TEST-01',driver_id:driver.id,status:'available',vehicle_type:'critical_care',has_ventilator:true,capabilities_verified_at:new Date()});
    const b=await m.ambulances.create({vehicle_number:'PHASE8-TEST-02',driver_id:other.id,status:'available'});
    const path='/tracking/'+a.id;
    const sample={latitude:0,longitude:.03,source:'device',captured_at:new Date().toISOString(),accuracy_meters:8,speed_mps:0,heading_degrees:180};
    assert.equal((await call(path+'/report',admin,sample,'POST')).status,403);
    assert.equal((await call(path+'/report',ot,sample,'POST')).status,403);
    assert.equal((await call(path+'/report',dt,{...sample,captured_at:new Date(Date.now()-180000).toISOString()},'POST')).status,400);
    const first=await call(path+'/report',dt,sample,'POST');assert.equal(first.status,201,JSON.stringify(first));
    assert.equal((await call(path+'/report',dt,sample,'POST')).status,409);
    assert.equal((await call(path+'/report',dt,{...sample,captured_at:new Date(Date.now()+100).toISOString()},'POST')).status,429);
    assert.equal(await m.ambulance_location_history.count({where:{ambulance_id:a.id}}),1);
    let view=await call('/tracking',dt);assert.equal(view.cache,'no-store');assert.deepEqual(view.data.vehicles.map(v=>v.id),[a.id]);assert.equal(view.data.vehicles[0].accuracy_meters,8);assert.equal(view.data.vehicles[0].location_freshness,'fresh');assert.equal(view.data.vehicles[0].speed_mps,0);
    assert.equal((await call(path+'/trail',ot)).status,404);
    assert.equal((await call(path+'/trail',staff)).status,403);
    assert.equal((await call(path+'/trail',dt)).data.points.length,1);
    assert.equal((await call('/tracking',staff)).data.vehicles.some(v=>v.id===a.id),false);
    await m.ambulances.update({gps_updated_at:new Date(Date.now()-6000)},{where:{id:a.id}});
    const updated=await call(path+'/report',dt,{...sample,longitude:.04,captured_at:new Date().toISOString(),speed_mps:5},'POST');
    assert.equal(updated.status,201,JSON.stringify(updated));assert.equal((await call(path+'/trail',dt)).data.points.length,2);
    const adminUser=await m.users.findOne({where:{email:'admin@demo.invalid'}});
    const hospital=await m.hospitals.findOne({where:{name:'Demo Hospital'}});
    const e=await m.emergencies.create({created_by:adminUser.id,latitude:0,longitude:0,severity:'critical',status:'dispatched',assigned_ambulance_id:a.id,assigned_hospital_id:hospital.id});
    const d=await m.dispatch_assignments.create({emergency_id:e.id,ambulance_id:a.id,assigned_by:adminUser.id,requirements:{simulation:false}});
    await m.active_dispatches.create({assignment_id:d.id,emergency_id:e.id,ambulance_id:a.id});
    await m.ambulances.update({status:'dispatched',gps_updated_at:new Date(Date.now()-6000)},{where:{id:a.id}});
    assert.equal((await call(path+'/report',dt,{...sample,source:'simulated',captured_at:new Date().toISOString()},'POST')).status,409);
    assert.equal((await call('/tracking',staff)).data.vehicles.some(v=>v.id===a.id),false);
    for(const status of ['en_route','on_scene','transporting'])assert.equal((await call('/emergencies/'+e.id+'/status',dt,{status},'PATCH')).status,200);
    const incoming=await call('/tracking',staff);assert.equal(incoming.data.vehicles.some(v=>v.id===a.id),true);assert.equal(incoming.data.vehicles.some(v=>v.id===b.id),false);
    await m.ambulances.update({gps_captured_at:new Date(Date.now()-180000)},{where:{id:a.id}});
    view=await call('/tracking',dt);assert.equal(view.data.vehicles[0].location_freshness,'stale');
    assert.equal((await call('/emergencies/'+e.id+'/status',admin,{status:'cancelled',reason:'Synthetic tracking test'},'PATCH')).status,200);
    assert.equal((await call('/tracking',staff)).data.vehicles.some(v=>v.id===a.id),false);
    // A manual report must clear old sensor metadata.
    assert.equal((await call('/ambulances/'+a.id+'/location',admin,{latitude:0,longitude:0,source:'manual'},'PATCH')).status,200);
    assert.equal((await m.ambulances.findByPk(a.id)).accuracy_meters,null);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

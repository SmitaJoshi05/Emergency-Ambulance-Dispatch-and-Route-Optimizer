const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
const bcrypt=require('bcryptjs');
after(async()=>{await pool.end();await sequelize.close();});
test('fleet registration, ownership, GPS freshness, dispatch eligibility and breakdown',async()=>{
  const server=createApp().listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function login(email){
    const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:process.env.DEMO_ADMIN_PASSWORD})});
    assert.equal(r.status,200);return (await r.json()).token;
  }
  async function call(path,token,method='GET',body){
    const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,data:await r.json()};
  }
  const data={vehicle_number:'PHASE5-UNIT-01',vehicle_type:'advanced',has_oxygen:true,has_defibrillator:true,has_ventilator:false,capabilities_confirmed:true};
  try{
    const hash=await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD,12);
    const dr=await m.users.create({name:'Phase 5 driver',email:'phase5driver@demo.invalid',role:'driver',password:hash});
    const otherDriver=await m.users.create({name:'Phase 5 other driver',email:'phase5other@demo.invalid',role:'driver',password:hash});
    const adminUser=await m.users.findOne({where:{email:'admin@demo.invalid'}});
    const hospital=await m.hospitals.findOne({where:{name:'Demo Hospital'}});
    const [admin,driver,other,staff]=await Promise.all(['admin@demo.invalid',dr.email,otherDriver.email,'hospital_staff@demo.invalid'].map(login));
    assert.equal((await call('/ambulances',driver,'POST',data)).status,403);
    assert.equal((await call('/ambulances',admin,'POST',{...data,status:'dispatched'})).status,400);
    const created=await call('/ambulances',admin,'POST',data);assert.equal(created.status,201);
    const a=created.data.ambulance;assert.equal(a.status,'offline');assert.equal(a.dispatch_eligible,false);
    assert.equal((await call('/ambulances',admin,'POST',data)).status,409);
    const second=await call('/ambulances',admin,'POST',{...data,vehicle_number:'PHASE5-UNIT-02'});assert.equal(second.status,201);
    const b=second.data.ambulance;
    assert.equal((await call('/ambulances/'+a.id+'/driver',admin,'PATCH',{driver_id:adminUser.id})).status,400);
    assert.equal((await call('/ambulances/'+a.id+'/status',admin,'PATCH',{status:'available'})).status,409);
    assert.equal((await call('/ambulances/'+a.id+'/driver',admin,'PATCH',{driver_id:dr.id})).status,200);
    assert.equal((await call('/ambulances/'+b.id+'/driver',admin,'PATCH',{driver_id:dr.id})).status,409);
    assert.equal((await call('/ambulances/'+b.id+'/driver',admin,'PATCH',{driver_id:otherDriver.id})).status,200);
    assert.equal((await call('/ambulances/'+a.id+'/status',driver,'PATCH',{status:'available'})).status,200);
    assert.equal((await call('/ambulances/'+a.id+'/status',admin,'PATCH',{status:'dispatched'})).status,409);
    assert.equal((await call('/ambulances/'+a.id,other)).status,403);
    assert.equal((await call('/ambulances/'+a.id+'/location',other,'PATCH',{latitude:0,longitude:0})).status,403);
    assert.equal((await call('/ambulances/'+a.id,staff)).status,404);
    assert.equal((await call('/ambulances/'+a.id+'/location',driver,'PATCH',{latitude:91,longitude:0})).status,400);
    const now=Date.now();
    const stale=await call('/ambulances/'+a.id+'/location',driver,'PATCH',{latitude:0,longitude:0,source:'device',captured_at:new Date(now-180000).toISOString()});
    assert.equal(stale.status,200);assert.equal(stale.data.ambulance.location_freshness,'stale');
    const sim=await call('/ambulances/'+a.id+'/location',driver,'PATCH',{latitude:0,longitude:0,source:'simulated',captured_at:new Date(now-2000).toISOString()});
    assert.equal(sim.status,200);assert.equal(sim.data.ambulance.location_freshness,'fresh');assert.equal(sim.data.ambulance.dispatch_eligible,false);
    assert.equal((await call('/ambulances/available?q=PHASE5-UNIT-01',admin)).data.total,0);
    assert.equal((await call('/ambulances/available?q=PHASE5-UNIT-01&include_simulated=true',admin)).data.total,1);
    const device=await call('/ambulances/'+a.id+'/location',driver,'PATCH',{latitude:0,longitude:0,source:'device',captured_at:new Date(now-1000).toISOString()});
    assert.equal(device.status,200);assert.equal(device.data.ambulance.dispatch_eligible,true);
    assert.equal((await call('/ambulances/'+a.id+'/location',driver,'PATCH',{latitude:1,longitude:1,source:'device',captured_at:new Date(now-2000).toISOString()})).status,409);
    assert.equal((await call('/ambulances/available?q=PHASE5-UNIT-01',admin)).data.total,1);
    const list=await call('/ambulances?q=PHASE5-UNIT&limit=1',admin);assert.equal(list.data.total,2);assert.equal(list.data.pages,2);
    assert.equal((await call('/ambulances?q=PHASE5-UNIT',driver)).data.total,1);
    const h=await call('/ambulances/'+a.id+'/history',driver);assert.equal(h.status,200);assert.equal(h.data.locations.length,3);
    // Synthetic active assignment fixture for later dispatch engine contract.
    const e=await m.emergencies.create({created_by:adminUser.id,latitude:0,longitude:0,severity:'critical',status:'dispatched',assigned_ambulance_id:a.id,assigned_hospital_id:hospital.id});
    const d=await m.dispatch_assignments.create({emergency_id:e.id,ambulance_id:a.id,assigned_by:adminUser.id});
    await m.active_dispatches.create({assignment_id:d.id,emergency_id:e.id,ambulance_id:a.id});
    await m.ambulances.update({status:'dispatched'},{where:{id:a.id}});
    assert.equal((await call('/ambulances/'+a.id+'/status',driver,'PATCH',{status:'available'})).status,409);
    assert.equal((await call('/ambulances/'+a.id+'/driver',admin,'PATCH',{driver_id:null})).status,409);
    assert.equal((await call('/ambulances/'+a.id,admin,'PATCH',data)).status,409);
    assert.equal((await call('/ambulances/'+a.id,staff)).status,200);
    assert.equal((await call('/ambulances/'+a.id+'/history',staff)).status,403);
    const broken=await call('/ambulances/'+a.id+'/status',driver,'PATCH',{status:'breakdown',reason:'Synthetic mechanical fault'});
    assert.equal(broken.status,200);assert.equal(broken.data.ambulance.dispatch_eligible,false);
    assert.equal(await m.active_dispatches.count({where:{ambulance_id:a.id}}),1);
    assert.equal((await call('/ambulances/'+a.id+'/status',admin,'PATCH',{status:'maintenance',reason:'Inspection'})).status,409);
    assert.equal((await call('/emergencies/'+e.id+'/status',admin,'PATCH',{status:'cancelled',reason:'Synthetic test release'})).status,200);
    assert.equal(await m.active_dispatches.count({where:{ambulance_id:a.id}}),0);
    assert.equal((await m.ambulances.findByPk(a.id)).status,'breakdown');
    assert.equal((await call('/ambulances/'+a.id+'/status',driver,'PATCH',{status:'available'})).status,403);
    assert.equal((await call('/ambulances/'+a.id+'/status',admin,'PATCH',{status:'maintenance',reason:'Inspection'})).status,200);
    assert.equal((await call('/ambulances/'+a.id+'/status',admin,'PATCH',{status:'available'})).status,200);
    assert.equal((await call('/ambulances/'+a.id+'/driver',admin,'PATCH',{driver_id:null})).status,200);
    const unassigned=await m.ambulances.findByPk(a.id);assert.equal(unassigned.status,'offline');assert.equal(unassigned.gps_captured_at,null);
    assert.ok(await m.ambulance_status_history.count({where:{ambulance_id:a.id}})>=5);
    assert.ok(await m.audit_logs.count({where:{resource_type:'ambulance',resource_id:String(a.id)}})>=5);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

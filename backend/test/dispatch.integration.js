const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
const bcrypt=require('bcryptjs');
after(async()=>{await pool.end();await sequelize.close();});
test('dispatch confirmation, authorization, resource filters, transactional uniqueness and release',async()=>{
  delete process.env.ROUTING_BASE_URL;
  const server=createApp().listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function login(email){const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:process.env.DEMO_ADMIN_PASSWORD})});assert.equal(r.status,200);return (await r.json()).token;}
  async function call(path,token,body,method='POST'){const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};}
  try{
    const admin=await login('admin@demo.invalid');
    const driver=await m.users.create({name:'Phase 6 synthetic driver',email:'phase6driver@demo.invalid',role:'driver',password:await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD,12)});
    const driverToken=await login(driver.email);
    const now=new Date();
    const a=await m.ambulances.create({vehicle_number:'PHASE6-TEST-01',driver_id:driver.id,vehicle_type:'critical_care',has_ventilator:true,has_oxygen:true,capabilities_verified_at:now,status:'available',latitude:0,longitude:0.01,gps_updated_at:now,gps_captured_at:now,location_source:'device'});
    const make=async()=>{const r=await call('/emergencies',admin,{latitude:0,longitude:0,severity:'critical'});assert.equal(r.status,201);return '/emergencies/'+r.data.emergency.id;};
    const [e1,e2]=await Promise.all([make(),make()]);
    const requirements={vehicle_type:'critical_care',has_ventilator:true};
    assert.equal((await call(e1+'/dispatch/preview',driverToken,requirements)).status,403);
    const preview=await call(e1+'/dispatch/preview',admin,requirements);
    assert.equal(preview.status,200);assert.equal(preview.data.mode,'approximate');assert.deepEqual(preview.data.candidates.map(x=>x.id),[a.id]);
    assert.equal((await call(e1+'/dispatch',admin,{...requirements,mode:'automatic',ambulance_id:a.id})).status,409);
    assert.equal((await call(e1+'/dispatch',admin,{...requirements,mode:'manual',ambulance_id:a.id,allow_approximate:true})).status,400);
    const payload={...requirements,mode:'manual',ambulance_id:a.id,allow_approximate:true,override_reason:'Synthetic test assignment'};
    const results=await Promise.all([e1,e2].map(e=>call(e+'/dispatch',admin,payload)));
    assert.deepEqual(results.map(x=>x.status).sort(),[201,409],JSON.stringify(results));
    const won=results.find(x=>x.status===201).data;
    assert.equal(won.emergency.status,'dispatched');
    assert.equal(await m.active_dispatches.count({where:{ambulance_id:a.id}}),1);
    const d=await m.dispatch_assignments.findByPk(won.assignment_id);
    assert.equal(d.override_reason,payload.override_reason);assert.equal(d.assignment_type,'manual');
    const route=await m.route_history.findOne({where:{assignment_id:d.id}});assert.equal(route.estimate_type,'approximate');
    assert.equal(await m.notifications.count({where:{recipient_id:driver.id,type:'dispatch_assigned'}}),1);
    assert.equal((await call('/emergencies/'+won.emergency.id+'/status',admin,{status:'cancelled',reason:'Synthetic release'},'PATCH')).status,200);
    assert.equal(await m.active_dispatches.count({where:{ambulance_id:a.id}}),0);
    assert.equal((await m.ambulances.findByPk(a.id)).status,'available');
    const retry=await call(results[0].status===409?e1+'/dispatch':e2+'/dispatch',admin,{...requirements,mode:'automatic',ambulance_id:a.id,allow_approximate:true});
    assert.equal(retry.status,201);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

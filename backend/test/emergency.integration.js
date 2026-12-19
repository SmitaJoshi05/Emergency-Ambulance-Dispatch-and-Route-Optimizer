const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
after(async()=>{await pool.end();await sequelize.close();});
test('emergency queue, validation, scoped records, transactional transitions and history',async()=>{
  const server=createApp().listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function login(role){
    const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:role+'@demo.invalid',password:process.env.DEMO_ADMIN_PASSWORD})});
    assert.equal(r.status,200);return (await r.json()).token;
  }
  async function call(path,token,method='GET',body){
    const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,data:await r.json()};
  }
  const input={latitude:0,longitude:0,severity:'critical',patient_name:'Phase4 fixture',location_address:'Synthetic 100% location',description:'Synthetic test'};
  try{
    await m.users.create({name:'Phase4 fixture driver',email:'phase4driver@demo.invalid',role:'driver',password:await require('bcryptjs').hash(process.env.DEMO_ADMIN_PASSWORD,12)});
    const [admin,dispatcher,driver,staff]=await Promise.all(['admin','dispatcher','phase4driver','hospital_staff'].map(login));
    const create=await call('/emergencies',dispatcher,'POST',input);assert.equal(create.status,201);
    const e=create.data.emergency;assert.match(e.reference_id,/^[a-f0-9-]{36}$/i);assert.equal(e.assignment_ready,true);
    const second=await call('/emergencies',admin,'POST',{...input,severity:'low'});assert.equal(second.status,201);assert.notEqual(e.reference_id,second.data.emergency.reference_id);
    assert.equal((await call('/emergencies',driver,'POST',input)).status,403);
    assert.equal((await call('/emergencies',dispatcher,'POST',{...input,status:'resolved'})).status,400);
    assert.equal((await call('/emergencies',dispatcher,'POST',{...input,patient_name:{}})).status,400);
    assert.equal((await call('/emergencies?limit=101',admin)).status,400);
    assert.equal((await call('/emergencies?sort=invalid',admin)).status,400);
    assert.equal((await call('/emergencies/'+e.id+'abc',admin)).status,400);
    const firstPage=await call('/emergencies?q=Phase4%20fixture&sort=priority&limit=1',admin);
    assert.equal(firstPage.status,200);assert.equal(firstPage.data.total,2);assert.equal(firstPage.data.pages,2);assert.equal(firstPage.data.emergencies[0].id,e.id);
    const nextPage=await call('/emergencies?q=Phase4%20fixture&page=2&limit=1',admin);assert.equal(nextPage.data.emergencies[0].id,second.data.emergency.id);
    assert.equal((await call('/emergencies?q='+encodeURIComponent(e.reference_id),admin)).data.total,1);
    assert.equal((await call('/emergencies?q='+encodeURIComponent('100%'),admin)).data.total,2);
    assert.equal((await call('/emergencies?q='+encodeURIComponent('%_'),admin)).data.total,0);
    assert.equal((await call('/emergencies/'+e.id+'/history',driver)).status,404);
    assert.equal((await call('/emergencies/'+e.id+'/history',staff)).status,404);
    const initial=await call('/emergencies/'+e.id+'/history',admin);assert.equal(initial.data.history.length,1);assert.equal(initial.data.history[0].previous_status,null);
    assert.equal((await call('/emergencies/'+e.id+'/status',admin,'PATCH',{status:'dispatched'})).status,409);
    assert.equal((await call('/emergencies/'+e.id+'/status',admin,'PATCH',{status:'resolved'})).status,409);
    assert.equal((await call('/emergencies/'+second.data.emergency.id+'/status',admin,'PATCH',{status:'cancelled'})).status,400);
    const cancelled=await call('/emergencies/'+second.data.emergency.id+'/status',admin,'PATCH',{status:'cancelled',reason:'Duplicate synthetic request'});
    assert.equal(cancelled.status,200);assert.ok(cancelled.data.emergency.cancelled_at);
    assert.equal((await call('/emergencies/'+second.data.emergency.id+'/status',admin,'PATCH',{status:'pending'})).status,409);
    assert.equal((await call('/emergencies?status=active&q='+second.data.emergency.reference_id,admin)).data.total,0);
    assert.equal((await call('/emergencies?status=cancelled&q='+second.data.emergency.reference_id,admin)).data.total,1);
    const d=await m.users.findOne({where:{email:'phase4driver@demo.invalid'}});
    const a=await m.users.findOne({where:{email:'admin@demo.invalid'}});
    const hospital=await m.hospitals.findOne({where:{name:'Demo Hospital'}});
    const vehicle=await m.ambulances.create({vehicle_number:'PHASE4-SYNTHETIC',driver_id:d.id,status:'dispatched'});
    // Test fixture simulates the future Phase 6 transaction, not a public assignment endpoint.
    const assignment=await m.dispatch_assignments.create({emergency_id:e.id,ambulance_id:vehicle.id,assigned_by:a.id});
    await m.emergencies.update({assigned_ambulance_id:vehicle.id,assigned_hospital_id:hospital.id},{where:{id:e.id}});
    await m.active_dispatches.create({assignment_id:assignment.id,emergency_id:e.id,ambulance_id:vehicle.id});
    assert.equal((await call('/emergencies/'+e.id+'/status',admin,'PATCH',{status:'dispatched'})).status,200);
    assert.equal((await call('/emergencies?q='+e.reference_id,driver)).data.total,1);
    assert.equal((await call('/emergencies/'+e.id+'/status',staff,'PATCH',{status:'en_route'})).status,403);
    assert.equal((await call('/emergencies/'+e.id+'/status',driver,'PATCH',{status:'cancelled',reason:'No'})).status,403);
    const race=await Promise.all([call('/emergencies/'+e.id+'/status',driver,'PATCH',{status:'en_route'}),call('/emergencies/'+e.id+'/status',driver,'PATCH',{status:'en_route'})]);
    assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    for(const status of ['on_scene','transporting','resolved'])assert.equal((await call('/emergencies/'+e.id+'/status',driver,'PATCH',{status})).status,200);
    const resolved=await m.emergencies.findByPk(e.id);assert.equal(resolved.status,'resolved');assert.ok(resolved.resolved_at);
    assert.equal(await m.active_dispatches.count({where:{emergency_id:e.id}}),0);
    assert.ok((await m.dispatch_assignments.findByPk(assignment.id)).released_at);
    assert.equal((await m.ambulances.findByPk(vehicle.id)).status,'available');
    const events=(await call('/emergencies/'+e.id+'/history',staff)).data.history;
    assert.deepEqual(events.map(x=>x.new_status),['pending','dispatched','en_route','on_scene','transporting','resolved']);
    assert.equal(await m.audit_logs.count({where:{resource_type:'emergency',resource_id:String(e.id)}}),6);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

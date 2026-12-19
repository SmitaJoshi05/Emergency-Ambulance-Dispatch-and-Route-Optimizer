const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
const bcrypt=require('bcryptjs');
after(async()=>{await pool.end();await sequelize.close();});
test('hospital management, scoped verification, concurrent resource reservation and release',async()=>{
  delete process.env.ROUTING_BASE_URL;
  const server=createApp().listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function login(email){const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:process.env.DEMO_ADMIN_PASSWORD})});assert.equal(r.status,200);return (await r.json()).token;}
  async function call(path,token,body,method='POST'){const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};}
  try{
    const [admin,staff,driver]=await Promise.all(['admin','hospital_staff','driver'].map(r=>login(r+'@demo.invalid')));
    const adminUser=await m.users.findOne({where:{email:'admin@demo.invalid'}});
    const staffUser=await m.users.findOne({where:{email:'hospital_staff@demo.invalid'}});
    const data={name:'Phase 9 synthetic hospital',latitude:0,longitude:.03,operational:true,address:'Synthetic only'};
    assert.equal((await call('/hospitals',driver,data)).status,403);
    const created=await call('/hospitals',admin,data);assert.equal(created.status,201);const h=created.data.id;
    const cap={er_available:1,icu_available:0,beds_available:0,confirmed:true};
    assert.equal((await call('/hospitals/'+h+'/capacity',staff,cap,'PUT')).status,404);
    assert.equal((await call('/hospitals/'+h+'/staff',admin,{user_id:staffUser.id},'PUT')).status,200);
    const listing=await call('/hospitals',staff,undefined,'GET');assert.deepEqual(listing.data.hospitals.map(x=>x.id),[h]);
    assert.equal((await call('/hospitals/'+h+'/capacity',staff,{...cap,confirmed:false},'PUT')).status,400);
    assert.equal((await call('/hospitals/'+h+'/capacity',staff,cap,'PUT')).status,200);
    const hash=await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD,12);
    async function fixture(n){
      const u=await m.users.create({name:'Phase 9 driver '+n,email:'phase9driver'+n+'@demo.invalid',role:'driver',password:hash});
      const a=await m.ambulances.create({vehicle_number:'PHASE9-TEST-0'+n,driver_id:u.id,status:'dispatched'});
      const e=await m.emergencies.create({created_by:adminUser.id,latitude:0,longitude:0,severity:'critical',status:'on_scene',assigned_ambulance_id:a.id});
      const d=await m.dispatch_assignments.create({emergency_id:e.id,ambulance_id:a.id,assigned_by:adminUser.id,requirements:{simulation:false}});
      await m.active_dispatches.create({assignment_id:d.id,emergency_id:e.id,ambulance_id:a.id});
      return '/emergencies/'+e.id;
    }
    const [e1,e2]=await Promise.all([fixture(1),fixture(2)]);
    assert.equal((await call(e1+'/status',admin,{status:'transporting'},'PATCH')).status,409);
    const req={resource_kind:'er'};
    const preview=await call(e1+'/hospital/preview',admin,req);assert.equal(preview.status,200,JSON.stringify(preview));assert.deepEqual(preview.data.candidates.map(x=>x.id),[h]);
    const select={...req,hospital_id:h,mode:'automatic',allow_approximate:true};
    assert.equal((await call(e1+'/hospital',driver,select)).status,403);
    assert.equal((await call(e1+'/hospital',admin,{...select,allow_approximate:false})).status,409);
    const results=await Promise.all([call(e1+'/hospital',admin,select),call(e2+'/hospital',admin,select)]);
    assert.deepEqual(results.map(x=>x.status).sort(),[201,409],JSON.stringify(results));
    const winning=results[0].status===201?e1:e2,losing=winning===e1?e2:e1;
    assert.equal(await m.hospital_reservations.count({where:{hospital_id:h}}),1);
    assert.equal((await call(losing+'/hospital/preview',admin,req)).data.candidates.length,0);
    assert.equal((await call(winning+'/status',admin,{status:'cancelled',reason:'Synthetic cancellation'},'PATCH')).status,200);
    assert.equal(await m.hospital_reservations.count({where:{hospital_id:h}}),0);
    assert.equal((await call(losing+'/hospital',admin,select)).status,201);
    assert.equal((await call(losing+'/status',admin,{status:'transporting'},'PATCH')).status,200);
    assert.equal((await call(losing+'/status',admin,{status:'resolved'},'PATCH')).status,200);
    assert.equal(await m.hospital_reservations.count({where:{hospital_id:h}}),0);
    assert.equal((await m.hospital_capacity.findOne({where:{hospital_id:h}})).verified_at,null);
    assert.equal(await m.hospital_selection_history.count({where:{hospital_id:h}}),4);
    assert.equal(await m.notifications.count({where:{recipient_id:staffUser.id,type:'hospital_incoming'}}),2);
    // Restore the seeded staff mapping for the auth regression suite.
    const demo=await m.hospitals.findOne({where:{name:'Demo Hospital'}});
    await call('/hospitals/'+demo.id+'/staff',admin,{user_id:staffUser.id},'PUT');
  }finally{await new Promise(resolve=>server.close(resolve));}
});

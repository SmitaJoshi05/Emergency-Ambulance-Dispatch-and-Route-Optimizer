const {test,after}=require('node:test');
const assert=require('node:assert/strict');
Object.assign(process.env,{DB_HOST:'127.0.0.1',DB_NAME:'test',DB_USER:'test',DB_PASSWORD:'test',JWT_SECRET:'test-key-not-for-production-0123456789'});
const {models,sequelize}=require('../models');
const db=require('../config/db');
const {validCoordinate}=require('../services/coordinates');
const {createApp}=require('../app');
const jwt=require('jsonwebtoken');
after(async()=>{await db.end();await sequelize.close();});
test('all schema models exist and active resources have unique constraints',()=>{
  assert.equal(Object.keys(models).length,14);
  for(const key of ['ambulance_id','emergency_id']) assert.equal(models.active_dispatches.rawAttributes[key].unique,true);
  assert.equal(models.active_dispatches.primaryKeyAttribute,'assignment_id');
});
test('coordinates include zero and reject out of range or non-numeric values',()=>{
  assert.equal(validCoordinate(0,90),true);
  assert.equal(validCoordinate('0',180),true);
  for(const value of [null,'', ' ',false,[],Infinity,91]) assert.equal(validCoordinate(value,90),false);
});
test('HTTP health, failure sanitization, validation and RBAC',async()=>{
  let healthy=true;
  const server=createApp({database:{query:async()=>{if(!healthy)throw Error('secret');}}}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try{
    assert.equal((await fetch(base+'/health')).status,200);
    healthy=false;
    const bad=await fetch(base+'/health');assert.equal(bad.status,503);assert.equal((await bad.json()).error,undefined);
    assert.equal((await fetch(base+'/api/emergencies')).status,401);
    const legacy=jwt.sign({id:1,role:'admin'},process.env.JWT_SECRET);
    assert.equal((await fetch(base+'/api/emergencies',{headers:{Authorization:'Bearer '+legacy}})).status,401);
    assert.equal((await fetch(base+'/api/auth/refresh',{method:'POST',headers:{Origin:'https://evil.invalid'}})).status,403);
    const malformed=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
    assert.equal(malformed.status,400);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('access tokens require issuer, audience, algorithm and access claims',()=>{
  const t=require('../services/tokenService');
  const id='a2f1b1ab-7254-4e8f-a133-2d49c43b3600';
  const signed=t.sign(42,id);
  assert.deepEqual(t.verify(signed),{id:42,sid:id});
  assert.throws(()=>t.verify(jwt.sign({sid:id,typ:'access'},process.env.JWT_SECRET,{subject:'42',issuer:'bad',audience:'ambulance-dispatch-web',expiresIn:900})));
  assert.throws(()=>t.verify(jwt.sign({sid:id,typ:'access'},process.env.JWT_SECRET,{subject:'42',issuer:'ambulance-dispatch-api',audience:'ambulance-dispatch-web',expiresIn:-1})));
  const r=t.refreshToken(id),next=t.refreshToken(id);assert.notEqual(r,next);
  assert.equal(t.tokenId(r),id);assert.equal(t.matches(t.digest(r),r),true);assert.equal(t.matches(t.digest(r),next),false);
  assert.equal(require('../services/authService').strongPassword('x'.repeat(73)),false);
});
test('emergency policy rejects invalid fields, pagination and transitions',()=>{
  const p=require('../services/emergencyPolicy');
  const input=p.createInput({latitude:0,longitude:'0',severity:'critical',patient_name:'  Test  '});
  assert.equal(input.latitude,0);assert.equal(input.patient_name,'Test');
  for(const body of [{latitude:91,longitude:0,severity:'low'},{latitude:0,longitude:0,severity:'unknown'},{latitude:0,longitude:0,severity:'low',status:'resolved'},{latitude:0,longitude:0,severity:'low',description:[]}]){
    assert.throws(()=>p.createInput(body),{status:400});
  }
  assert.throws(()=>p.queryInput({limit:'101'}),{status:400});
  assert.throws(()=>p.queryInput({sort:'e.id; drop table'}),{status:400});
  assert.throws(()=>p.transitionInput({status:'cancelled'}),{status:400});
  assert.equal(p.canTransition('pending','resolved','admin'),false);
  assert.equal(p.canTransition('dispatched','en_route','driver'),true);
  assert.equal(p.canTransition('pending','cancelled','driver'),false);
  assert.equal(p.canTransition('resolved','pending','admin'),false);
});

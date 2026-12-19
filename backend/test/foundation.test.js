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
  assert.equal(Object.keys(models).length,12);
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
    const driver=jwt.sign({id:1,role:'driver'},process.env.JWT_SECRET);
    assert.equal((await fetch(base+'/api/emergencies',{headers:{Authorization:'Bearer '+driver}})).status,403);
    const dispatcher=jwt.sign({id:1,role:'dispatcher'},process.env.JWT_SECRET);
    const invalid=await fetch(base+'/api/emergencies',{method:'POST',headers:{Authorization:'Bearer '+dispatcher,'Content-Type':'application/json'},body:JSON.stringify({latitude:91,longitude:0,severity:'critical'})});
    assert.equal(invalid.status,400);
    const malformed=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
    assert.equal(malformed.status,400);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

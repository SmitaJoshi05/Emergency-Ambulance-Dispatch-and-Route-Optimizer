const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const p=require('../services/dispatchPlanner');
const now=new Date();
const a=(id,longitude,extra={})=>({id,latitude:0,longitude,status:'available',driver_id:id,driver_role:'driver',driver_account_status:'active',driver_must_change_password:false,vehicle_type:'advanced',has_oxygen:true,capabilities_verified_at:now,gps_captured_at:now,gps_updated_at:now,location_source:'device',...extra});
const e={latitude:0,longitude:0};
test('distance and validation',()=>{
  assert.equal(p.haversine(e,e),0);
  assert.ok(p.haversine({latitude:0,longitude:179},{latitude:0,longitude:-179})<223000);
  assert.throws(()=>p.input({mode:'manual',ambulance_id:1},true),{status:400});
  assert.throws(()=>p.input({simulation:'true'}),{status:400});
});
test('filter by capability, current location, driver, simulation and availability; deterministic fallback',async()=>{
  const rows=[a(2,1),a(1,-1),a(3,0,{has_oxygen:false}),a(4,0,{active_assignment:true}),a(5,0,{gps_captured_at:new Date(Date.now()-180000)}),a(6,0,{location_source:'simulated'}),a(7,0,{driver_account_status:'disabled'})];
  const result=await p.plan(rows,e,p.input({has_oxygen:true}),async()=>{throw Error('timeout');});
  assert.equal(result.mode,'approximate');assert.deepEqual(result.candidates.map(x=>x.id),[1,2]);
  const simulation=await p.plan(rows,e,p.input({simulation:true}),async()=>assert.fail('external routing must not run'));
  assert.deepEqual(simulation.candidates.map(x=>x.id),[6]);assert.equal(simulation.mode,'simulated');
  assert.equal((await p.plan(rows,e,p.input({has_ventilator:true}))).mode,'no_candidates');
});
test('OSRM table returns ETA ranking and excludes unreachable routes',async()=>{
  const server=http.createServer((req,res)=>{
    assert.match(req.url,/\/table\/v1\/driving\//);
    const url=new URL(req.url,'http://localhost');
    assert.equal(url.searchParams.get('annotations'),'duration,distance');
    assert.equal(url.searchParams.get('destinations'),'3');
    res.end(JSON.stringify({code:'Ok',durations:[[300],[60],[null]],distances:[[2000],[3000],[null]]}));
  }).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  try{
    const result=await p.plan([a(1,0.01),a(2,0.02),a(3,0.03)],e,p.input({}), (c,e)=>p.roadTable(c,e,'http://127.0.0.1:'+server.address().port));
    assert.equal(result.mode,'road_network');assert.deepEqual(result.candidates.map(a=>a.id),[2,1]);
    assert.equal(result.candidates[0].eta_seconds,60);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

const {test}=require('node:test');
const assert=require('node:assert/strict');
const p=require('../services/trackingPolicy');
const now=Date.now(),body={latitude:0,longitude:0,source:'device',captured_at:new Date(now).toISOString(),accuracy_meters:12,speed_mps:0,heading_degrees:359};
test('tracking validation rejects stale reports, spoofed fields and invalid telemetry',()=>{
  const r=p.report(body,now);assert.equal(r.speed_mps,0);assert.equal(r.accuracy_meters,12);
  for(const invalid of [{latitude:91},{latitude:'0'},{source:'manual'},{captured_at:new Date(now-121000).toISOString()},{accuracy_meters:-1},{heading_degrees:360},{speed_mps:'1'},{driver_id:8}])assert.throws(()=>p.report({...body,...invalid},now),{status:400});
  assert.throws(()=>p.page({limit:'101'}),{status:400});
});
test('continuous report state, source, ordering and rate limits',()=>{
  const r=p.report(body,now),a={status:'available',gps_captured_at:new Date(now-6000),gps_updated_at:new Date(now-6000)};
  assert.doesNotThrow(()=>p.validateVehicle(a,r,null,now));
  assert.throws(()=>p.validateVehicle({...a,status:'offline'},r,null,now),{status:409});
  assert.throws(()=>p.validateVehicle({...a,gps_captured_at:new Date(now)},r,null,now),{status:409});
  assert.throws(()=>p.validateVehicle({...a,gps_updated_at:new Date(now-1000)},r,null,now),{status:429});
  assert.throws(()=>p.validateVehicle({...a,status:'dispatched'},r,{requirements:{simulation:true}},now),{status:409});
  assert.doesNotThrow(()=>p.validateVehicle({...a,status:'dispatched'},{...r,source:'simulated'},{requirements:{simulation:true}},now));
});

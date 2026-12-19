const {test}=require('node:test');
const assert=require('node:assert/strict');
const p=require('../services/recoveryPolicy');
test('replacement stage and original resource requirements are enforced',()=>{
  const e={status:'en_route',assigned_ambulance_id:1},a={status:'breakdown'},d={ambulance_id:1,released_at:null};
  assert.equal(p.canRecover(e,a,d),true);
  for(const status of ['on_scene','transporting','cancelled'])assert.equal(p.canRecover({...e,status},a,d),false);
  assert.equal(p.canRecover(e,{status:'available'},d),false);
  assert.throws(()=>p.requirements(null),{status:409});
  assert.throws(()=>p.requirements({vehicle_type:'advanced'}),{status:409});
  const r={vehicle_type:'advanced',has_oxygen:true,has_defibrillator:true,has_ventilator:false,simulation:false};
  assert.deepEqual(p.requirements(r),r);
  assert.throws(()=>p.input({ambulance_id:1,allow_approximate:true,reason:' '}),{status:400});
});
test('exception detection reports stale GPS, breakdown, destination and degraded estimate',()=>{
  const e={status:'transporting',assigned_ambulance_id:1,active_ambulance_id:1,active_assignment_id:2,ambulance_status:'breakdown',assigned_hospital_id:3,hospital_operational:0,reserved_resource:'er',estimate_type:'approximate'};
  assert.deepEqual(p.issues(e),['ambulance_breakdown','gps_unavailable_or_stale','hospital_unavailable','hospital_capacity_stale','degraded_route_estimate']);
  assert.deepEqual(p.issues({status:'pending'}),['awaiting_dispatch']);
});

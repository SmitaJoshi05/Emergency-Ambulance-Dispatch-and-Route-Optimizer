const {fail}=require('./errors');
const planner=require('./dispatchPlanner');
const {positiveId}=require('./emergencyPolicy');
const {freshness}=require('./ambulancePolicy');
const hospital=require('./hospitalPolicy');
const decode=v=>typeof v==='string'?JSON.parse(v):v;
function input(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['ambulance_id','reason','allow_approximate'].includes(k))||typeof b.ambulance_id!=='number'||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500||typeof b.allow_approximate!=='boolean')fail(400,'Replacement ID, operational reason and acknowledgement required');
  return {ambulance_id:positiveId(b.ambulance_id),reason:b.reason.trim(),allow_approximate:b.allow_approximate};
}
function requirements(value){
  const r=decode(value);
  if(!r||typeof r!=='object'||!['vehicle_type','has_oxygen','has_defibrillator','has_ventilator','simulation'].every(k=>Object.hasOwn(r,k)))fail(409,'Original requirements are incomplete; operator escalation required');
  return planner.input(r);
}
function canRecover(e,a,d){return ['dispatched','en_route'].includes(e.status)&&a?.status==='breakdown'&&Boolean(d&&!d.released_at&&d.ambulance_id===e.assigned_ambulance_id);}
function issues(e){
  if(e.status==='pending')return ['awaiting_dispatch'];
  const out=[];
  if(!e.active_assignment_id||e.active_ambulance_id!==e.assigned_ambulance_id||e.released_at)out.push('inconsistent_assignment');
  if(e.ambulance_status==='breakdown')out.push('ambulance_breakdown');
  else if(e.ambulance_status!=='dispatched')out.push('ambulance_unavailable');
  if(freshness(e)!=='fresh')out.push('gps_unavailable_or_stale');
  if(!e.assigned_hospital_id&&['on_scene','transporting'].includes(e.status))out.push('hospital_not_assigned');
  if(e.assigned_hospital_id&&!e.hospital_operational)out.push('hospital_unavailable');
  if(e.assigned_hospital_id&&e.reserved_resource&&!hospital.fresh(e))out.push('hospital_capacity_stale');
  if(e.estimate_type==='approximate')out.push('degraded_route_estimate');
  return out;
}
module.exports={input,requirements,canRecover,issues};

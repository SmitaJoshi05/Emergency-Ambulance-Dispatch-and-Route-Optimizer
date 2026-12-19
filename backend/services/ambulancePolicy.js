const {fail}=require('./errors');
const {validCoordinate}=require('./coordinates');
const {statuses,vehicleTypes}=require('../models/schema-v4');
const {positiveId}=require('./emergencyPolicy');
const GPS_TTL_SECONDS=120;
function fields(body,allowed){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail(400,'Invalid or unsupported request fields');
}
function numberPlate(value){
  if(typeof value!=='string'||! /^[A-Z0-9][A-Z0-9 -]{1,62}[A-Z0-9]$/.test(value.trim().toUpperCase()))fail(400,'Vehicle number must contain 3–64 letters, digits, spaces or hyphens');
  return value.trim().toUpperCase().replace(/ +/g,' ');
}
function equipment(body){
  if(!vehicleTypes.includes(body.vehicle_type))fail(400,'Invalid vehicle type');
  for(const k of ['has_oxygen','has_defibrillator','has_ventilator','capabilities_confirmed'])if(typeof body[k]!=='boolean')fail(400,k+' must be boolean');
  if(body.capabilities_confirmed&&body.vehicle_type==='unknown')fail(400,'Select a known vehicle type before confirming capabilities');
  return {vehicle_type:body.vehicle_type,has_oxygen:body.has_oxygen,has_defibrillator:body.has_defibrillator,has_ventilator:body.has_ventilator,capabilities_confirmed:body.capabilities_confirmed};
}
function details(body){fields(body,['vehicle_number','vehicle_type','has_oxygen','has_defibrillator','has_ventilator','capabilities_confirmed']);return {vehicle_number:numberPlate(body.vehicle_number),...equipment(body)};}
function driver(body){fields(body,['driver_id']);if(body.driver_id===null)return null;if(typeof body.driver_id!=='number')fail(400,'driver_id must be a number or null');return positiveId(body.driver_id);}
function statusInput(body){
  fields(body,['status','reason']);
  if(!statuses.includes(body.status))fail(400,'Invalid ambulance status');
  if(body.status==='dispatched')fail(409,'Dispatch status must be set by the dispatch assignment workflow');
  if(body.reason!==undefined&&body.reason!==null&&(typeof body.reason!=='string'||body.reason.length>500))fail(400,'Invalid operational reason');
  const reason=body.reason?.trim()||null;
  if(['breakdown','maintenance','offline'].includes(body.status)&&!reason)fail(400,'Operational reason is required');
  return {status:body.status,reason};
}
function location(body,now=Date.now()){
  fields(body,['latitude','longitude','source','captured_at']);
  if(!validCoordinate(body.latitude,90)||!validCoordinate(body.longitude,180))fail(400,'Valid latitude and longitude are required');
  const source=body.source??'manual';
  if(!['manual','device','simulated'].includes(source))fail(400,'Invalid location source');
  if(source!=='manual'&&body.captured_at===undefined)fail(400,'captured_at required for device or simulated locations');
  if(body.captured_at!==undefined&&(typeof body.captured_at!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(body.captured_at)))fail(400,'captured_at must be an ISO UTC timestamp');
  const captured=new Date(body.captured_at??now);
  if(!Number.isFinite(captured.valueOf())||captured.valueOf()>now+5000||captured.valueOf()<now-86400000)fail(400,'Invalid location timestamp');
  return {latitude:Number(body.latitude),longitude:Number(body.longitude),source,captured_at:captured};
}
function query(q){
  const status=q.status??'all',type=q.type??'all',eligibility=q.eligibility??'all';
  if(!['all',...statuses].includes(status)||!['all',...vehicleTypes].includes(type)||!['all','eligible','ineligible'].includes(eligibility))fail(400,'Invalid fleet filter');
  const simulation=q.include_simulated??'false';
  if(!['true','false'].includes(simulation))fail(400,'Invalid simulation flag');
  if(q.q!==undefined&&(typeof q.q!=='string'||q.q.length>100))fail(400,'Invalid search');
  const integer=(v,d,max)=>{if(v===undefined)return d;if(typeof v!=='string'||!/^\d+$/.test(v)||Number(v)<1||Number(v)>max)fail(400,'Invalid pagination');return Number(v);};
  return {status,type,eligibility,include_simulated:simulation==='true',search:q.q?.trim()||null,page:integer(q.page,1,100000),limit:integer(q.limit,20,100)};
}
function freshness(a,now=Date.now()){
  if(!a.gps_captured_at||!a.gps_updated_at||a.latitude==null||a.longitude==null)return 'missing';
  const capture=new Date(a.gps_captured_at).valueOf(),receive=new Date(a.gps_updated_at).valueOf();
  if(!Number.isFinite(capture)||!Number.isFinite(receive)||capture>now+5000||receive>now+5000||now-capture>GPS_TTL_SECONDS*1000||now-receive>GPS_TTL_SECONDS*1000)return 'stale';
  return 'fresh';
}
function eligibility(a,includeSimulated=false,now=Date.now()){
  const reasons=[];
  if(a.status!=='available')reasons.push('not_available');
  if(!a.driver_id||a.driver_role!=='driver'||a.driver_account_status!=='active'||a.driver_must_change_password)reasons.push('driver_not_ready');
  if(a.active_assignment)reasons.push('active_assignment');
  if(a.vehicle_type==='unknown'||!a.capabilities_verified_at)reasons.push('capabilities_unverified');
  if(freshness(a,now)!=='fresh')reasons.push('location_not_fresh');
  if(a.location_source!=='device'&&!(includeSimulated&&a.location_source==='simulated'))reasons.push('location_source_not_eligible');
  return {eligible:reasons.length===0,reasons};
}
module.exports={GPS_TTL_SECONDS,details,driver,statusInput,location,query,freshness,eligibility,positiveId};

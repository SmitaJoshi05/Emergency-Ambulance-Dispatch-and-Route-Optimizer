const {fail}=require('./errors');
const policy=require('./ambulancePolicy');
const MIN_REPORT_INTERVAL_MS=5000;
const reportFields=['latitude','longitude','source','captured_at','accuracy_meters','speed_mps','heading_degrees'];
function metric(value,max,name,exclusive=false){
  if(value===undefined||value===null)return null;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||(exclusive?value>=max:value>max))fail(400,'Invalid '+name);
  return value;
}
function report(body,now=Date.now()){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!reportFields.includes(k)))fail(400,'Invalid tracking fields');
  const {latitude,longitude,source,captured_at,accuracy_meters,speed_mps,heading_degrees}=body;
  if(typeof latitude!=='number'||typeof longitude!=='number'||!['device','simulated'].includes(source))fail(400,'Tracking requires numeric coordinates and a device or simulated source');
  const data=policy.location({latitude,longitude,source,captured_at},now);
  if(now-data.captured_at.valueOf()>policy.GPS_TTL_SECONDS*1000)fail(400,'Tracking report is stale');
  return {...data,accuracy_meters:metric(accuracy_meters,100000,'accuracy_meters'),speed_mps:metric(speed_mps,150,'speed_mps'),heading_degrees:metric(heading_degrees,360,'heading_degrees',true)};
}
function validateVehicle(a,data,assignment,now=Date.now()){
  if(!['available','dispatched'].includes(a.status))fail(409,'Continuous tracking requires an available or dispatched vehicle');
  if(a.status==='dispatched'&&!assignment)fail(409,'Dispatched vehicle has no valid active assignment');
  if(assignment){
    if(a.status!=='dispatched')fail(409,'Active assignment is inconsistent');
    const requirements=typeof assignment.requirements==='string'?JSON.parse(assignment.requirements):assignment.requirements;
    if(data.source!==(requirements?.simulation===true?'simulated':'device'))fail(409,'Tracking source does not match assignment mode');
  }
  if(a.gps_captured_at&&new Date(a.gps_captured_at)>=data.captured_at)fail(409,'Location is older than or equal to the current report');
  if(a.gps_updated_at&&now-new Date(a.gps_updated_at).valueOf()<MIN_REPORT_INTERVAL_MS)fail(429,'Wait five seconds between tracking reports');
}
function page(q){
  if(Object.keys(q).some(k=>!['page','limit'].includes(k)))fail(400,'Invalid tracking filter');
  const integer=(v,d,max)=>{if(v===undefined)return d;if(typeof v!=='string'||!/^\d+$/.test(v)||Number(v)<1||Number(v)>max)fail(400,'Invalid pagination');return Number(v);};
  return {page:integer(q.page,1,100000),limit:integer(q.limit,100,100)};
}
module.exports={report,validateVehicle,page,MIN_REPORT_INTERVAL_MS};

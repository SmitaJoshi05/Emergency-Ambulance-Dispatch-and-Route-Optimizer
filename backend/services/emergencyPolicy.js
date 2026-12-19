const {fail}=require('./errors');
const {validCoordinate}=require('./coordinates');
const statusValues=['pending','dispatched','en_route','on_scene','transporting','resolved','cancelled'];
const severities=['low','medium','critical'];
const transitions={
  pending:['dispatched','cancelled'],
  dispatched:['en_route','cancelled'],
  en_route:['on_scene','cancelled'],
  on_scene:['transporting','cancelled'],
  transporting:['resolved','cancelled'],
  resolved:[],cancelled:[]
};
const driverTransitions=['en_route','on_scene','transporting','resolved'];
function optionalText(value,max,name){
  if(value===undefined||value===null)return null;
  if(typeof value!=='string'||value.length>max)fail(400,name+' must be a string up to '+max+' characters');
  return value.trim()||null;
}
function positiveId(value){
  if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)<1||Number(value)>4294967295)fail(400,'Invalid emergency ID');
  return Number(value);
}
function createInput(body){
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Emergency body required');
  const allowed=['patient_name','location_address','latitude','longitude','severity','description'];
  if(Object.keys(body).some(k=>!allowed.includes(k)))fail(400,'Unsupported emergency field');
  const {latitude,longitude,severity}=body;
  if(!validCoordinate(latitude,90)||!validCoordinate(longitude,180))fail(400,'Valid latitude and longitude are required');
  if(!severities.includes(severity))fail(400,'severity must be low, medium, or critical');
  return {latitude:Number(latitude),longitude:Number(longitude),severity,patient_name:optionalText(body.patient_name,255,'patient_name'),location_address:optionalText(body.location_address,500,'location_address'),description:optionalText(body.description,2000,'description')};
}
function queryInput(q){
  const status=q.status??'active', severity=q.severity??'all',sort=q.sort??'priority';
  if(!['all','active',...statusValues].includes(status)||!['all',...severities].includes(severity)||!['priority','newest','oldest'].includes(sort))fail(400,'Invalid status, severity or sort filter');
  function n(value,fallback,max){if(value===undefined)return fallback;if(typeof value!=='string'||!/^\d+$/.test(value)||Number(value)<1||Number(value)>max)fail(400,'Invalid pagination');return Number(value);}
  const page=n(q.page,1,100000),limit=n(q.limit,20,100);
  const search=optionalText(q.q,100,'q');
  return {status,severity,sort,page,limit,search};
}
function transitionInput(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['status','reason'].includes(k)))fail(400,'Invalid status update');
  if(!statusValues.includes(body.status))fail(400,'Invalid status');
  const reason=optionalText(body.reason,500,'reason');
  if(body.status==='cancelled'&&!reason)fail(400,'Cancellation reason is required');
  return {status:body.status,reason};
}
function canTransition(from,to,role){
  return (transitions[from]||[]).includes(to)&&(['admin','dispatcher'].includes(role)||(role==='driver'&&driverTransitions.includes(to)));
}
module.exports={statusValues,severities,transitions,createInput,queryInput,transitionInput,canTransition,positiveId};

const {fail}=require('./errors');
const {validCoordinate}=require('./coordinates');
const {haversine}=require('./dispatchPlanner');
const {positiveId}=require('./emergencyPolicy');
const TTL_SECONDS=900;
const kinds={er:'er_available',icu:'icu_available',bed:'beds_available'};
function fields(b,allowed){if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!allowed.includes(k)))fail(400,'Invalid hospital fields');}
function text(v,max,name,required=false){if(v==null&&!required)return null;if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail(400,'Invalid '+name);return v.trim()||null;}
function detail(b){
  fields(b,['name','address','latitude','longitude','operational']);
  if(typeof b.latitude!=='number'||typeof b.longitude!=='number'||!validCoordinate(b.latitude,90)||!validCoordinate(b.longitude,180)||typeof b.operational!=='boolean')fail(400,'Valid numeric coordinates and operational status required');
  return {name:text(b.name,255,'name',true),address:text(b.address,500,'address'),latitude:b.latitude,longitude:b.longitude,operational:b.operational};
}
function capacity(b){
  fields(b,[...Object.values(kinds),'confirmed']);
  if(b.confirmed!==true)fail(400,'Explicit capacity verification required');
  for(const k of Object.values(kinds))if(!Number.isInteger(b[k])||b[k]<0||b[k]>100000)fail(400,'Invalid '+k);
  return Object.fromEntries(Object.values(kinds).map(k=>[k,b[k]]));
}
function selection(b,commit=false){
  fields(b,['resource_kind',...(commit?['hospital_id','mode','override_reason','allow_approximate']:[])]);
  if(typeof b.resource_kind!=='string'||!Object.hasOwn(kinds,b.resource_kind))fail(400,'Select required hospital resource');
  const r={resource_kind:b.resource_kind};
  if(commit){
    if(typeof b.hospital_id!=='number'||!['automatic','manual'].includes(b.mode)||typeof b.allow_approximate!=='boolean')fail(400,'Confirmed hospital, mode and estimate acknowledgement required');
    r.hospital_id=positiveId(b.hospital_id);r.mode=b.mode;r.allow_approximate=b.allow_approximate;
    r.override_reason=text(b.override_reason,500,'override reason',b.mode==='manual');
  }
  return r;
}
function fresh(h,now=Date.now()){const t=new Date(h.verified_at).valueOf();return Boolean(h.verified_at&&h.verified_by&&Number.isFinite(t)&&t<=now+5000&&now-t<=TTL_SECONDS*1000);}
function remaining(h,kind){return Math.max(0,Number(h[kinds[kind]]||0)-Number(h[kind+'_reserved']||0));}
function eligible(h,kind,now=Date.now()){return Boolean(h.operational&&validCoordinate(h.latitude,90)&&validCoordinate(h.longitude,180)&&fresh(h,now)&&remaining(h,kind)>0);}
async function table(origin,candidates,base=process.env.ROUTING_BASE_URL){
  if(!base)throw Error('not_configured');
  const url=new URL(base);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('invalid_config');
  url.pathname=url.pathname.replace(/\/$/,'')+'/table/v1/driving/'+[origin,...candidates].map(h=>Number(h.longitude)+','+Number(h.latitude)).join(';');
  url.searchParams.set('sources','0');url.searchParams.set('destinations',candidates.map((_,i)=>i+1).join(';'));url.searchParams.set('annotations','duration,distance');
  const response=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'});
  if(!response.ok)throw Error('provider_error');
  const data=await response.json();
  if(data.code!=='Ok'||data.durations?.[0]?.length!==candidates.length||data.distances?.[0]?.length!==candidates.length)throw Error('invalid_matrix');
  return candidates.flatMap((h,i)=>{
    const eta=data.durations[0][i],distance=data.distances[0][i];
    if(eta===null||distance===null)return [];
    if(![eta,distance].every(n=>Number.isFinite(n)&&n>=0&&n<=4294967295))throw Error('invalid_estimate');
    return [{...h,eta_seconds:Math.ceil(eta),distance_meters:Math.ceil(distance),estimate_type:'road_network'}];
  });
}
async function rank(rows,origin,kind,simulation,provider=table){
  const eligibleRows=rows.filter(h=>eligible(h,kind)).map(h=>({...h,straight_line_meters:Math.round(haversine(origin,h))})).sort((a,b)=>a.straight_line_meters-b.straight_line_meters||a.id-b.id);
  const shortlist=eligibleRows.slice(0,10);
  const approx=h=>({...h,eta_seconds:Math.ceil(h.straight_line_meters*1.3/(30/3.6)),distance_meters:Math.ceil(h.straight_line_meters*1.3),estimate_type:simulation?'simulated':'approximate'});
  let mode='no_candidates',candidates=[];
  if(shortlist.length){
    if(simulation){mode='simulated';candidates=shortlist.map(approx);}
    else try{candidates=await provider(origin,shortlist);mode='road_network';}catch{mode='approximate';candidates=shortlist.map(approx);}
  }
  candidates.sort((a,b)=>a.eta_seconds-b.eta_seconds||a.distance_meters-b.distance_meters||remaining(b,kind)-remaining(a,kind)||a.id-b.id);
  return {mode,eligible_count:eligibleRows.length,shortlisted_count:shortlist.length,candidates};
}
module.exports={detail,capacity,selection,fresh,remaining,eligible,rank,table,kinds,TTL_SECONDS};

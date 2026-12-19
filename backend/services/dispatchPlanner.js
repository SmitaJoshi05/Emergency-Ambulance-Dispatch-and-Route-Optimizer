const {fail}=require('./errors');
const {positiveId}=require('./emergencyPolicy');
const {eligibility}=require('./ambulancePolicy');
const {validCoordinate}=require('./coordinates');
const TYPES=['any','basic','advanced','critical_care'];
const EQUIPMENT=['has_oxygen','has_defibrillator','has_ventilator'];
const SHORTLIST=10;
function input(body,commit=false){
  const keys=['vehicle_type',...EQUIPMENT,'simulation',...(commit?['mode','ambulance_id','override_reason','allow_approximate']:[])];
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k)))fail(400,'Invalid dispatch fields');
  const result={vehicle_type:body.vehicle_type??'any'};
  if(!TYPES.includes(result.vehicle_type))fail(400,'Invalid requested vehicle type');
  for(const k of [...EQUIPMENT,'simulation',...(commit?['allow_approximate']:[])]){if(body[k]!==undefined&&typeof body[k]!=='boolean')fail(400,k+' must be boolean');result[k]=body[k]??false;}
  if(commit){
    if(!['automatic','manual'].includes(body.mode)||typeof body.ambulance_id!=='number')fail(400,'Dispatch mode and confirmed ambulance ID required');
    result.mode=body.mode;result.ambulance_id=positiveId(body.ambulance_id);
    if(body.mode==='manual'){
      if(typeof body.override_reason!=='string'||!body.override_reason.trim()||body.override_reason.length>500)fail(400,'Manual selection requires an operational reason (max 500 characters)');
      result.override_reason=body.override_reason.trim();
    }else if(body.override_reason!==undefined)fail(400,'Override reason only applies to manual dispatch');
  }
  return result;
}
function haversine(a,b){
  const rad=x=>Number(x)*Math.PI/180;
  const p=rad(a.latitude),q=rad(b.latitude),dp=q-p,dl=rad(b.longitude)-rad(a.longitude);
  const h=Math.sin(dp/2)**2+Math.cos(p)*Math.cos(q)*Math.sin(dl/2)**2;
  return 6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
function matches(a,r,now=Date.now()){
  return eligibility(a,r.simulation,now).eligible&&a.location_source===(r.simulation?'simulated':'device')&&validCoordinate(a.latitude,90)&&validCoordinate(a.longitude,180)&&(r.vehicle_type==='any'||r.vehicle_type===a.vehicle_type)&&EQUIPMENT.every(k=>!r[k]||Boolean(a[k]));
}
const compare=(a,b)=>a.eta_seconds-b.eta_seconds||a.distance_meters-b.distance_meters||a.id-b.id;
const approx=(a,simulation)=>({...a,distance_meters:Math.ceil(a.straight_line_meters*1.3),eta_seconds:Math.ceil(a.straight_line_meters*1.3/ (30/3.6)),estimate_type:simulation?'simulated':'approximate',provider:'haversine'});
async function roadTable(candidates,e,base=process.env.ROUTING_BASE_URL){
  if(!base)throw Error('not_configured');
  const url=new URL(base);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('invalid_config');
  const coordinates=[...candidates,e].map(a=>Number(a.longitude)+','+Number(a.latitude)).join(';');
  url.pathname=url.pathname.replace(/\/$/,'')+'/table/v1/driving/'+coordinates;
  url.searchParams.set('sources',candidates.map((_,i)=>i).join(';'));
  url.searchParams.set('destinations',String(candidates.length));
  url.searchParams.set('annotations','duration,distance');
  const response=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'});
  if(!response.ok)throw Error('provider_error');
  const data=await response.json();
  if(data.code!=='Ok'||data.durations?.length!==candidates.length||data.distances?.length!==candidates.length)throw Error('invalid_matrix');
  return candidates.flatMap((a,i)=>{
    const duration=data.durations[i]?.[0],distance=data.distances[i]?.[0];
    if(duration===null||distance===null)return [];
    if(!Number.isFinite(duration)||!Number.isFinite(distance)||duration<0||distance<0||duration>4294967295||distance>4294967295)throw Error('invalid_estimate');
    return [{...a,eta_seconds:Math.ceil(duration),distance_meters:Math.ceil(distance),estimate_type:'road_network',provider:'osrm'}];
  });
}
async function plan(rows,e,r,route=roadTable){
  const eligible=rows.filter(a=>matches(a,r)).map(a=>({...a,straight_line_meters:Math.round(haversine(a,e))})).sort((a,b)=>a.straight_line_meters-b.straight_line_meters||a.id-b.id);
  const shortlist=eligible.slice(0,SHORTLIST);
  let candidates=[],mode='no_candidates';
  if(shortlist.length){
    if(r.simulation){mode='simulated';candidates=shortlist.map(a=>approx(a,true));}
    else{try{candidates=await route(shortlist,e);mode='road_network';}catch{mode='approximate';candidates=shortlist.map(a=>approx(a,false));}}
  }
  return {mode,eligible_count:eligible.length,shortlisted_count:shortlist.length,candidates:candidates.sort(compare)};
}
function present(p){return {...p,candidates:p.candidates.map(({id,vehicle_number,vehicle_type,straight_line_meters,eta_seconds,distance_meters,estimate_type,provider})=>({id,vehicle_number,vehicle_type,straight_line_meters,eta_seconds,distance_meters,estimate_type,provider}))};}
module.exports={input,haversine,matches,plan,present,roadTable};

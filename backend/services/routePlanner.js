const {haversine}=require('./dispatchPlanner');
const {validCoordinate}=require('./coordinates');
const {fail}=require('./errors');
const uint=n=>Number.isFinite(n)&&n>=0&&n<=4294967295;
const coordinate=p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number')&&validCoordinate(p[0],180)&&validCoordinate(p[1],90);
function point(row){return [Number(row.longitude),Number(row.latitude)];}
function normalizeRoute(route){
  if(!uint(route?.duration)||!uint(route.distance)||route.geometry?.type!=='LineString'||!Array.isArray(route.geometry.coordinates)||route.geometry.coordinates.length<2||route.geometry.coordinates.length>20000||!route.geometry.coordinates.every(coordinate)||!Array.isArray(route.legs)||route.legs.length!==1||!Array.isArray(route.legs[0].steps)||route.legs[0].steps.length>1000)throw Error('invalid_route');
  const steps=route.legs[0].steps.map(s=>{
    if(!uint(s.distance)||!uint(s.duration)||!coordinate(s.maneuver?.location)||typeof s.maneuver.type!=='string')throw Error('invalid_step');
    return {type:s.maneuver.type.slice(0,64),modifier:typeof s.maneuver.modifier==='string'?s.maneuver.modifier.slice(0,64):null,name:typeof s.name==='string'?s.name.slice(0,200):'',exit:Number.isInteger(s.maneuver.exit)&&s.maneuver.exit>0?s.maneuver.exit:null,location:s.maneuver.location,distance_meters:Math.ceil(s.distance),eta_seconds:Math.ceil(s.duration)};
  });
  return {eta_seconds:Math.ceil(route.duration),distance_meters:Math.ceil(route.distance),geometry:{type:'LineString',coordinates:route.geometry.coordinates},steps};
}
async function boundedJson(response){
  if(!response.body)throw Error('empty_response');
  const reader=response.body.getReader();let size=0;const chunks=[];
  try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024){await reader.cancel();throw Error('response_too_large');}chunks.push(Buffer.from(value));}}
  finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function roadRoute(origin,destination,base=process.env.ROUTING_BASE_URL){
  if(!base)throw Error('not_configured');
  const url=new URL(base);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('invalid_config');
  url.pathname=url.pathname.replace(/\/$/,'')+'/route/v1/driving/'+[point(origin),point(destination)].map(p=>p.join(',')).join(';');
  for(const [key,value] of Object.entries({alternatives:'2',steps:'true',geometries:'geojson',overview:'full'}))url.searchParams.set(key,value);
  const response=await fetch(url,{signal:AbortSignal.timeout(5000),redirect:'error'});
  const data=await boundedJson(response);
  if(data.code==='NoRoute'||data.code==='NoSegment')fail(422,'Routing provider found no road route for these locations');
  if(!response.ok||data.code!=='Ok'||!Array.isArray(data.routes)||!data.routes.length||data.routes.length>3)throw Error('provider_error');
  const choices=data.routes.map(normalizeRoute).sort((a,b)=>a.eta_seconds-b.eta_seconds||a.distance_meters-b.distance_meters);
  return {...choices[0],provider:'osrm',estimate_type:'road_network',alternatives:choices.slice(1).map(({eta_seconds,distance_meters})=>({eta_seconds,distance_meters}))};
}
async function calculate(origin,destination,simulation,provider=roadRoute){
  if(!simulation){try{return await provider(origin,destination);}catch(err){if(err.status===422)throw err;}}
  const distance=haversine(origin,destination)*1.3;
  return {provider:'haversine',estimate_type:simulation?'simulated':'approximate',eta_seconds:Math.ceil(distance/(30/3.6)),distance_meters:Math.ceil(distance),geometry:null,steps:[],alternatives:[]};
}
module.exports={normalizeRoute,roadRoute,calculate,point};

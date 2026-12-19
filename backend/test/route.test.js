const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const p=require('../services/routePlanner');
const a={longitude:0,latitude:0},b={longitude:.01,latitude:0};
const route=(duration,distance)=>({duration,distance,geometry:{type:'LineString',coordinates:[[0,0],[.01,0]]},legs:[{steps:[{duration,distance,name:'Synthetic Road',maneuver:{type:'depart',location:[0,0]}}]}]});
test('OSRM full route, fastest alternative selection, normalized steps',async()=>{
  const server=http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    assert.equal(url.pathname,'/route/v1/driving/0,0;0.01,0');
    assert.equal(url.searchParams.get('steps'),'true');
    assert.equal(url.searchParams.get('geometries'),'geojson');
    assert.equal(url.searchParams.get('alternatives'),'2');
    res.end(JSON.stringify({code:'Ok',routes:[route(200,1200),route(100,1500),route(100,1300)]}));
  }).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  try{
    const result=await p.roadRoute(a,b,'http://127.0.0.1:'+server.address().port);
    assert.equal(result.eta_seconds,100);assert.equal(result.distance_meters,1300);assert.equal(result.steps[0].name,'Synthetic Road');
    assert.equal(result.alternatives.length,2);assert.equal(result.geometry.type,'LineString');
  }finally{await new Promise(resolve=>server.close(resolve));}
});
test('malformed route and no-route handling; simulated and degraded estimates have no geometry or steps',async()=>{
  assert.throws(()=>p.normalizeRoute({...route(1,1),geometry:{type:'LineString',coordinates:[[181,0],[0,0]]}}));
  assert.throws(()=>p.normalizeRoute(route(-1,0)));
  const fallback=await p.calculate(a,b,false,async()=>{throw Error('bad provider');});
  assert.equal(fallback.estimate_type,'approximate');assert.equal(fallback.geometry,null);assert.deepEqual(fallback.steps,[]);
  const sim=await p.calculate(a,b,true,async()=>assert.fail('simulation must not use external routing'));
  assert.equal(sim.estimate_type,'simulated');assert.equal(sim.geometry,null);
  await assert.rejects(p.calculate(a,b,false,async()=>{const e=Error('No route');e.status=422;throw e;}),{status:422});
});

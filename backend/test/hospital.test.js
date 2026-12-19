const {test}=require('node:test');
const assert=require('node:assert/strict');
const p=require('../services/hospitalPolicy');
const now=new Date();
const h=(id,longitude,extra={})=>({id,longitude,latitude:0,name:'Synthetic '+id,operational:1,verified_at:now,verified_by:1,er_available:2,er_reserved:0,icu_available:0,beds_available:0,...extra});
test('hospital eligibility requires operational coordinates, fresh confirmed reports and unreserved capacity',async()=>{
  const rows=[h(1,.01),h(2,.02),h(3,.001,{er_reserved:2}),h(4,.001,{verified_at:new Date(Date.now()-901000)}),h(5,.001,{operational:0}),h(6,.001,{verified_by:null})];
  const result=await p.rank(rows,{latitude:0,longitude:0},'er',false,async()=>{throw Error('unavailable');});
  assert.equal(result.mode,'approximate');assert.deepEqual(result.candidates.map(x=>x.id),[1,2]);
  const simulated=await p.rank(rows,{latitude:0,longitude:0},'er',true,async()=>assert.fail('simulation may not contact provider'));
  assert.equal(simulated.mode,'simulated');
  const road=await p.rank(rows,{latitude:0,longitude:0},'er',false,async(_,c)=>c.map(x=>({...x,eta_seconds:x.id===2?10:20,distance_meters:2000,estimate_type:'road_network'})));
  assert.deepEqual(road.candidates.map(x=>x.id),[2,1]);
});
test('strict capacity and selection inputs',()=>{
  assert.throws(()=>p.capacity({er_available:0,icu_available:0,beds_available:0,confirmed:false}),{status:400});
  assert.throws(()=>p.capacity({er_available:-1,icu_available:0,beds_available:0,confirmed:true}),{status:400});
  assert.throws(()=>p.selection({resource_kind:'icu',mode:'manual',hospital_id:1,allow_approximate:true},true),{status:400});
  assert.throws(()=>p.selection({resource_kind:'__proto__'}),{status:400});
});

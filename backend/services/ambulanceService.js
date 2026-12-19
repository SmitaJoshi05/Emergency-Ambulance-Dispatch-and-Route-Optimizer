const repo=require('../repositories/ambulanceRepository');
const {fail}=require('./errors');
const p=require('./ambulancePolicy');
async function all(user,query={}){return repo.list(user,p.query(query));}
async function available(user,query={}){return repo.list(user,{...p.query(query),status:'available',eligibility:'eligible'});}
async function byId(id,user){const item=await repo.byId(p.positiveId(id),user);if(!item)fail(404,'Ambulance not found');return item;}
async function duplicate(fn){try{return await fn();}catch(e){if(e.code==='ER_DUP_ENTRY')fail(409,'Vehicle number or driver already assigned');throw e;}}
async function register(body,user){return {message:'Ambulance registered',ambulance:await duplicate(()=>repo.register(p.details(body),user))};}
async function edit(id,body,user){return {message:'Ambulance updated',ambulance:await duplicate(()=>repo.edit(p.positiveId(id),p.details(body),user))};}
async function assignDriver(id,body,user){return {message:'Driver assignment updated',ambulance:await duplicate(()=>repo.assignDriver(p.positiveId(id),p.driver(body),user))};}
async function updateStatus(id,body,user){return {message:'Ambulance status updated',ambulance:await repo.status(p.positiveId(id),p.statusInput(body),user)};}
async function updateLocation(id,body,user){return {message:'Location updated',ambulance:await repo.location(p.positiveId(id),p.location(body),user)};}
async function history(id,user){return repo.history(p.positiveId(id),user);}
async function drivers(){return {drivers:await repo.drivers()};}
module.exports={all,available,byId,register,edit,assignDriver,updateStatus,updateLocation,history,drivers};

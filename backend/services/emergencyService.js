const repo=require('../repositories/emergencyRepository');
const {fail}=require('./errors');
const {validCoordinate}=require('./coordinates');
async function create(body,user){
  const {patient_name,location_address,latitude,longitude,severity}=body;
  if(!validCoordinate(latitude,90)||!validCoordinate(longitude,180)) fail(400,'Valid latitude and longitude are required');
  if(!['low','medium','critical'].includes(severity)) fail(400,'severity must be low, medium, or critical');
  const emergency=await repo.create([user.id,patient_name||null,location_address||null,latitude,longitude,severity]);
  return {message:'Emergency created successfully',emergency};
}
async function active(user){const emergencies=await repo.active(user);return {count:emergencies.length,emergencies};}
async function byId(id,user){const item=await repo.byId(id,user);if(!item)fail(404,'Emergency not found');return item;}
async function updateStatus(id,status,user){if(!['pending','dispatched','resolved'].includes(status))fail(400,'status must be pending, dispatched, or resolved'); await byId(id,user); await repo.updateStatus(id,status);return {message:"Emergency status updated to '"+status+"'"};}
module.exports={create,active,byId,updateStatus};

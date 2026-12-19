const repo=require('../repositories/ambulanceRepository');
const {fail}=require('./errors');
const {validCoordinate}=require('./coordinates');
async function all(user){const ambulances=await repo.all(user);return {count:ambulances.length,ambulances};}
async function available(){const ambulances=await repo.available();return {count:ambulances.length,ambulances};}
async function byId(id,user){const item=await repo.byId(id);if(!item)fail(404,'Ambulance not found');if(user?.role==='driver'&&item.driver_id!==user.id)fail(403,'Drivers can only access their own ambulance');return item;}
async function updateStatus(id,status,user){if(!['available','dispatched','maintenance'].includes(status))fail(400,'status must be available, dispatched, or maintenance');await byId(id,user);if(!await repo.status(id,status,user))fail(404,'Ambulance not found');return {message:"Ambulance status updated to '"+status+"'"};}
async function updateLocation(id,body,user){const {latitude,longitude}=body;if(!validCoordinate(latitude,90)||!validCoordinate(longitude,180))fail(400,'Valid latitude and longitude are required');await byId(id,user);if(!await repo.location(id,latitude,longitude,user))fail(404,'Ambulance not found');return {message:'Location updated'};}
module.exports={all,available,byId,updateStatus,updateLocation};

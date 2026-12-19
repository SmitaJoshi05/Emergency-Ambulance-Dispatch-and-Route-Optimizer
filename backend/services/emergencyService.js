const repo=require('../repositories/emergencyRepository');
const {fail}=require('./errors');
const policy=require('./emergencyPolicy');
async function create(body,user){const emergency=await repo.create(policy.createInput(body),user);return {message:'Emergency created successfully',emergency};}
async function active(user,query={}){return repo.list(user,policy.queryInput(query));}
async function byId(id,user){const item=await repo.byId(policy.positiveId(id),user);if(!item)fail(404,'Emergency not found');return item;}
async function history(id,user){return {history:await repo.history(policy.positiveId(id),user)};}
async function updateStatus(id,body,user){const emergency=await repo.updateStatus(policy.positiveId(id),policy.transitionInput(body),user);return {message:'Emergency status updated',emergency};}
module.exports={create,active,byId,history,updateStatus};

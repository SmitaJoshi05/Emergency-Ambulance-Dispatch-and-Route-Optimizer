const tokens=require('../services/tokenService');
const repo=require('../repositories/authRepository');
const {fail}=require('../services/errors');
async function authenticate(req,res,next){
  const header=req.headers.authorization;
  if(typeof header!=='string'||!/^Bearer \S+$/.test(header))fail(401,'Authorization required');
  let claims;
  try{claims=tokens.verify(header.slice(7));}catch{fail(401,'Token is invalid or expired');}
  const user=await repo.authenticate(claims.id,claims.sid);
  if(!user)fail(401,'Session expired');
  req.user=user;req.sessionId=claims.sid;next();
}
function requirePasswordChanged(req,res,next){
  if(req.user.must_change_password)fail(403,'Password change required');
  next();
}
const protect=[authenticate,requirePasswordChanged];
const authorize=(...roles)=>(req,res,next)=>{
  if(!roles.includes(req.user.role))fail(403,'Access denied');
  next();
};
module.exports={protect,authenticate,requirePasswordChanged,authorize};

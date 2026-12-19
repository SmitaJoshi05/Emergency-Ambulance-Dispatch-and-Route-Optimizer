const {config}=require('../config/env');
const {fail}=require('../services/errors');
function trustedOrigin(req,res,next){
  // Non-browser API callers may omit Origin; cross-origin browser writes cannot.
  if(req.headers.origin&&req.headers.origin!==config().origin)fail(403,'Origin not allowed');
  if(req.headers['sec-fetch-site']==='cross-site')fail(403,'Cross-site authentication request denied');
  next();
}
function rateLimit(max,windowMs){
  const clients=new Map();
  let cleanupAt=0;
  return (req,res,next)=>{
    const now=Date.now();
    if(now>=cleanupAt){for(const [key,v] of clients)if(v.until<=now)clients.delete(key);cleanupAt=now+windowMs;}
    const key=req.ip;
    let entry=clients.get(key);
    if(!entry||entry.until<=now){
      if(!entry&&clients.size>=10000){res.set('Retry-After','60');return res.status(429).json({message:'Too many requests'});}
      entry={count:0,until:now+windowMs};clients.set(key,entry);
    }
    if(++entry.count>max){res.set('Retry-After',String(Math.ceil((entry.until-now)/1000)));return res.status(429).json({message:'Too many requests. Try again later.'});}
    next();
  };
}
module.exports={trustedOrigin,rateLimit};

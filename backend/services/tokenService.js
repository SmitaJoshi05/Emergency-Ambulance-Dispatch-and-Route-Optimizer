const crypto=require('node:crypto');
const jwt=require('jsonwebtoken');
const issuer='ambulance-dispatch-api';
const audience='ambulance-dispatch-web';
const ACCESS_SECONDS=900;
const SESSION_MS=7*24*60*60*1000;
function refreshToken(id){return id+'.'+crypto.randomBytes(32).toString('base64url');}
function digest(token){return crypto.createHash('sha256').update(token).digest('hex');}
function tokenId(token){if(typeof token!=='string'||!/^[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(token))return null;return token.split('.')[0];}
function matches(hash,token){return typeof hash==='string'&&hash.length===64&&crypto.timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(digest(token),'hex'));}
function sign(id,sid){return jwt.sign({sid,typ:'access'},process.env.JWT_SECRET,{subject:String(id),issuer,audience,algorithm:'HS256',expiresIn:ACCESS_SECONDS,jwtid:crypto.randomUUID()});}
function verify(token){
  const payload=jwt.verify(token,process.env.JWT_SECRET,{issuer,audience,algorithms:['HS256'],maxAge:ACCESS_SECONDS});
  if(payload.typ!=='access'||!/^\d+$/.test(payload.sub)||typeof payload.sid!=='string'||!/^([a-f0-9-]{36})$/.test(payload.sid)||!Number.isInteger(payload.exp)||!Number.isInteger(payload.iat))throw Error('Invalid claims');
  return {id:Number(payload.sub),sid:payload.sid};
}
module.exports={refreshToken,digest,tokenId,matches,sign,verify,SESSION_MS,ACCESS_SECONDS};

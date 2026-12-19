const service=require('../services/authService');
const cookieName='ambulance_refresh';
function options(){return {httpOnly:true,secure:process.env.NODE_ENV==='production'||process.env.AUTH_COOKIE_SECURE==='true',sameSite:'strict',path:'/api/auth'};}
function read(req){
  const parts=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));
  return parts.length===1?parts[0].slice(cookieName.length+1):null;
}
function issue(res,result){
  const {refresh,expires, ...body}=result;
  res.cookie(cookieName,refresh,{...options(),expires});
  return res.json(body);
}
exports.login=async(req,res)=>issue(res,await service.login(req.body||{}));
exports.refresh=async(req,res)=>issue(res,await service.refresh(read(req)));
exports.logout=async(req,res)=>{await service.logout(read(req));res.clearCookie(cookieName,options());res.status(204).end();};
exports.register=async(req,res)=>res.status(201).json(await service.register(req.body||{},req.user));
exports.getMe=async(req,res)=>res.json(service.publicUser(req.user));
exports.changePassword=async(req,res)=>{await service.changePassword(req.body||{},req.user);res.clearCookie(cookieName,options());res.status(204).end();};
exports.resetPassword=async(req,res)=>{await service.resetPassword(req.params.id,req.body||{},req.user);res.status(204).end();};

const express=require('express');
const c=require('../controllers/authController');
const {protect,authenticate,authorize}=require('../middleware/authMiddleware');
const {trustedOrigin,rateLimit}=require('../middleware/authSecurity');
module.exports=function authRoutes(){
  const router=express.Router();
  router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
  const loginLimit=rateLimit(20,15*60*1000);
  const refreshLimit=rateLimit(120,15*60*1000);
  const changeLimit=rateLimit(20,15*60*1000);
  router.post('/login',trustedOrigin,loginLimit,c.login);
  router.post('/refresh',trustedOrigin,refreshLimit,c.refresh);
  router.post('/logout',trustedOrigin,refreshLimit,c.logout);
  router.post('/register',protect,authorize('admin'),changeLimit,c.register);
  router.get('/me',authenticate,c.getMe);
  router.post('/password/change',authenticate,changeLimit,c.changePassword);
  router.post('/users/:id/password-reset',protect,authorize('admin'),changeLimit,c.resetPassword);
  return router;
};

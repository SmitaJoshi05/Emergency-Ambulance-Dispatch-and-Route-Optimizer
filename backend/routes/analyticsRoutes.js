const router=require('express').Router();
const {protect,authorize}=require('../middleware/authMiddleware');
const repo=require('../repositories/analyticsRepository');
const noStore=(req,res,next)=>{res.set('Cache-Control','no-store');next();};
router.get('/dashboard',protect,noStore,authorize('admin','dispatcher','driver','hospital_staff'),async(req,res)=>res.json(await repo.dashboard(req.user)));
router.get('/analytics',protect,noStore,authorize('admin','dispatcher'),async(req,res)=>res.json(await repo.analytics(req.query)));
module.exports=router;

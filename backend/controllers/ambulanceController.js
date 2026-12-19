const service=require('../services/ambulanceService');
exports.getAllAmbulances=async(req,res)=>res.json(await service.all(req.user));
exports.getAvailableAmbulances=async(req,res)=>res.json(await service.available());
exports.getAmbulanceById=async(req,res)=>res.json(await service.byId(req.params.id,req.user));
exports.updateAmbulanceStatus=async(req,res)=>res.json(await service.updateStatus(req.params.id,req.body?.status,req.user));
exports.updateAmbulanceLocation=async(req,res)=>res.json(await service.updateLocation(req.params.id,req.body||{},req.user));

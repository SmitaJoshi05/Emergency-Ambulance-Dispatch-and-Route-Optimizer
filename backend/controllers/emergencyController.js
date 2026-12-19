const service=require('../services/emergencyService');
exports.createEmergency=async(req,res)=>res.status(201).json(await service.create(req.body||{},req.user));
exports.getActiveEmergencies=async(req,res)=>res.json(await service.active(req.user));
exports.getEmergencyById=async(req,res)=>res.json(await service.byId(req.params.id,req.user));
exports.updateEmergencyStatus=async(req,res)=>res.json(await service.updateStatus(req.params.id,req.body?.status,req.user));

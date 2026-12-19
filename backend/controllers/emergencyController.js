const service=require('../services/emergencyService');
exports.createEmergency=async(req,res)=>res.status(201).json(await service.create(req.body||{},req.user));
exports.getActiveEmergencies=async(req,res)=>res.json(await service.active(req.user,req.query));
exports.getEmergencyById=async(req,res)=>res.json(await service.byId(req.params.id,req.user));
exports.getHistory=async(req,res)=>res.json(await service.history(req.params.id,req.user));
exports.updateEmergencyStatus=async(req,res)=>res.json(await service.updateStatus(req.params.id,req.body||{},req.user));

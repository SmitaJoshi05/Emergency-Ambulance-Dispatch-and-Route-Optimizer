// Frozen migration v1 schema. Add future revisions in separate migration files.
const { DataTypes: D, Sequelize } = require('sequelize');
const id = () => ({ type: D.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true });
const ref = (table, nullable = false) => ({ type: D.INTEGER.UNSIGNED, allowNull: nullable, references: { model: table, key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
const str = (length = 255, allowNull = false) => ({ type: D.STRING(length), allowNull });
const en = (values, defaultValue) => ({ type: D.ENUM(...values), allowNull: false, ...(defaultValue === undefined ? {} : { defaultValue }) });
const stamp = () => ({ type: D.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') });
const coord = (nullable = false) => ({ type: D.DECIMAL(10, 7), allowNull: nullable });
const uint = (defaultValue = 0) => ({ type: D.INTEGER.UNSIGNED, allowNull: false, defaultValue });
const optionalDate = () => ({ type: D.DATE, allowNull: true });
const roles = ['admin','dispatcher','driver','hospital_staff'];
const statuses = ['pending','dispatched','resolved'];
const tables = {
  users: { id: id(), name: str(), email: { ...str(), unique: true }, password: str(), role: en(roles), created_at: stamp(), account_status: en(['active','disabled'],'active'), failed_login_attempts: uint(), locked_until: optionalDate() },
  hospitals: { id: id(), name: str(), address: str(500,true), latitude: coord(true), longitude: coord(true), operational: { type:D.BOOLEAN, allowNull:false, defaultValue:true } },
  ambulances: { id: id(), vehicle_number: { ...str(64), unique:true }, driver_id: ref('users',true), status: en(['available','dispatched','maintenance'],'available'), latitude: coord(true), longitude: coord(true), last_updated: stamp(), gps_updated_at: optionalDate(), location_source: en(['unknown','device','simulated'],'unknown') },
  emergencies: { id: id(), created_by: ref('users'), patient_name: str(255,true), location_address: str(500,true), latitude: coord(), longitude: coord(), severity: en(['low','medium','critical']), status: en(statuses,'pending'), assigned_ambulance_id: ref('ambulances',true), assigned_hospital_id: ref('hospitals',true), description: {type:D.TEXT,allowNull:true}, created_at: stamp(), resolved_at: optionalDate() },
  dispatch_assignments: { id:id(), emergency_id:ref('emergencies'), ambulance_id:ref('ambulances'), assigned_by:ref('users'), assigned_at:stamp(), released_at:optionalDate(), release_reason:str(255,true), eta_seconds:{type:D.INTEGER.UNSIGNED,allowNull:true}, distance_meters:{type:D.INTEGER.UNSIGNED,allowNull:true}, assignment_type:en(['manual','automatic'],'manual') },
  active_dispatches: { assignment_id:{...ref('dispatch_assignments'),primaryKey:true}, emergency_id:{...ref('emergencies'),unique:true}, ambulance_id:{...ref('ambulances'),unique:true} },
  hospital_capacity: { id:id(), hospital_id:{...ref('hospitals'),unique:true}, er_available:uint(), icu_available:uint(), beds_available:uint(), verified_at:optionalDate() },
  ambulance_location_history: { id:id(), ambulance_id:ref('ambulances'), latitude:coord(), longitude:coord(), source:en(['device','simulated']), captured_at:stamp() },
  emergency_status_history: { id:id(), emergency_id:ref('emergencies'), previous_status:{type:D.ENUM(...statuses),allowNull:true}, new_status:en(statuses), actor_id:ref('users'), created_at:stamp() },
  route_history: { id:id(), assignment_id:ref('dispatch_assignments'), provider:str(64), estimate_type:en(['road_network','traffic_aware','approximate','simulated']), geometry:{type:D.JSON,allowNull:true}, eta_seconds:uint(), distance_meters:uint(), calculated_at:stamp() },
  notifications: { id:id(), recipient_id:ref('users'), type:str(64), message:str(500), created_at:stamp(), read_at:optionalDate() },
  audit_logs: { id:id(), actor_id:ref('users',true), action:str(100), resource_type:str(100), resource_id:str(100,true), outcome:en(['success','failure']), created_at:stamp() },
};
const indexes = {
  ambulances: [['status'],['driver_id']],
  emergencies: [['status','severity','created_at']],
  dispatch_assignments: [['emergency_id','assigned_at'],['ambulance_id','assigned_at']],
  ambulance_location_history: [['ambulance_id','captured_at']],
  emergency_status_history: [['emergency_id','created_at']],
  route_history: [['assignment_id','calculated_at']],
  notifications: [['recipient_id','read_at']],
  audit_logs: [['actor_id','created_at']],
};
module.exports = { tables, indexes };

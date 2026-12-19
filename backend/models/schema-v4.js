const {DataTypes:D,Sequelize}=require('sequelize');
const statuses=['available','dispatched','maintenance','breakdown','offline'];
const vehicleTypes=['unknown','basic','advanced','critical_care'];
const sources=['unknown','device','simulated','manual'];
const date=()=>({type:D.DATE(3),allowNull:true});
const bool=()=>({type:D.BOOLEAN,allowNull:false,defaultValue:false});
const status={type:D.ENUM(...statuses),allowNull:false,defaultValue:'offline'};
const locationSource={type:D.ENUM(...sources),allowNull:false,defaultValue:'unknown'};
const historySource={type:D.ENUM('device','simulated','manual'),allowNull:false};
const ref=(table,nullable=false)=>({type:D.INTEGER.UNSIGNED,allowNull:nullable,references:{model:table,key:'id'},onDelete:'RESTRICT',onUpdate:'RESTRICT'});
const columns={
  vehicle_type:{type:D.ENUM(...vehicleTypes),allowNull:false,defaultValue:'unknown'},
  has_oxygen:bool(),has_defibrillator:bool(),has_ventilator:bool(),
  capabilities_verified_at:date(),gps_captured_at:date(),
  status_reason:{type:D.STRING(500),allowNull:true}
};
const historyColumns={received_at:date(),actor_id:ref('users',true)};
const tables={
  ambulance_status_history:{
    id:{type:D.INTEGER.UNSIGNED,primaryKey:true,autoIncrement:true},
    ambulance_id:ref('ambulances'),
    previous_status:{type:D.ENUM(...statuses),allowNull:true},
    new_status:{type:D.ENUM(...statuses),allowNull:false},
    reason:{type:D.STRING(500),allowNull:true},
    actor_id:ref('users'),
    created_at:{type:D.DATE,allowNull:false,defaultValue:Sequelize.literal('CURRENT_TIMESTAMP')}
  }
};
module.exports={statuses,vehicleTypes,sources,status,locationSource,historySource,columns,historyColumns,tables};

const {DataTypes:D,Sequelize}=require('sequelize');
const ref=(table)=>({type:D.INTEGER.UNSIGNED,allowNull:false,references:{model:table,key:'id'},onDelete:'RESTRICT',onUpdate:'RESTRICT'});
const kind=()=>({type:D.ENUM('er','icu','bed'),allowNull:false});
const stamp=()=>({type:D.DATE,allowNull:false,defaultValue:Sequelize.literal('CURRENT_TIMESTAMP')});
const uint=()=>({type:D.INTEGER.UNSIGNED,allowNull:true});
module.exports={
  capacityColumns:{verified_by:{...ref('users'),allowNull:true}},
  tables:{
    hospital_reservations:{emergency_id:{...ref('emergencies'),primaryKey:true},hospital_id:ref('hospitals'),resource_kind:kind(),reserved_by:ref('users'),reserved_at:stamp()},
    hospital_selection_history:{id:{type:D.INTEGER.UNSIGNED,primaryKey:true,autoIncrement:true},emergency_id:ref('emergencies'),hospital_id:ref('hospitals'),resource_kind:kind(),actor_id:ref('users'),event:{type:D.ENUM('selected','released'),allowNull:false},reason:{type:D.STRING(500),allowNull:true},estimate_type:{type:D.ENUM('road_network','approximate','simulated'),allowNull:true},eta_seconds:uint(),distance_meters:uint(),created_at:stamp()}
  }
};

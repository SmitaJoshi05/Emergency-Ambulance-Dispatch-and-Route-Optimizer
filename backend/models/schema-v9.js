const {DataTypes:D}=require('sequelize');
module.exports={emergency_id:{type:D.INTEGER.UNSIGNED,allowNull:true,references:{model:'emergencies',key:'id'},onDelete:'RESTRICT',onUpdate:'RESTRICT'},priority:{type:D.ENUM('info','warning','urgent'),allowNull:false,defaultValue:'info'}};

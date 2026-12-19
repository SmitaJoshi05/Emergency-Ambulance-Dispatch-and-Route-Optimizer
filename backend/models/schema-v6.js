const {DataTypes:D}=require('sequelize');
module.exports={leg:{type:D.ENUM('to_scene','to_hospital'),allowNull:true},context:{type:D.JSON,allowNull:true},steps:{type:D.JSON,allowNull:true},alternatives:{type:D.JSON,allowNull:true}};

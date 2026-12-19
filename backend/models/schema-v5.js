const {DataTypes:D}=require('sequelize');
module.exports={requirements:{type:D.JSON,allowNull:true},override_reason:{type:D.STRING(500),allowNull:true}};

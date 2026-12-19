const { DataTypes:D, Sequelize }=require('sequelize');
const ref=table=>({type:D.INTEGER.UNSIGNED,allowNull:false,references:{model:table,key:'id'},onDelete:'RESTRICT',onUpdate:'RESTRICT'});
const stamp=()=>({type:D.DATE,allowNull:false,defaultValue:Sequelize.literal('CURRENT_TIMESTAMP')});
const tables={
  auth_sessions:{
    id:{type:D.STRING(36),primaryKey:true},
    user_id:ref('users'),
    refresh_hash:{type:D.STRING(64),allowNull:false,unique:true},
    created_at:stamp(),
    expires_at:{type:D.DATE,allowNull:false},
    revoked_at:{type:D.DATE,allowNull:true}
  },
  hospital_staff_assignments:{
    user_id:{...ref('users'),primaryKey:true},
    hospital_id:ref('hospitals'),
    created_at:stamp()
  }
};
const mustChange={type:D.BOOLEAN,allowNull:false,defaultValue:false};
module.exports={tables,mustChange};

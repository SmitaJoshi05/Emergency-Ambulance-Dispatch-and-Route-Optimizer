const db=require('../config/db');
async function all(user){
  const scoped=user.role==='hospital_staff';
  const where=scoped?" WHERE EXISTS (SELECT 1 FROM emergencies e JOIN hospital_staff_assignments hs ON hs.hospital_id=e.assigned_hospital_id WHERE hs.user_id=? AND e.assigned_ambulance_id=a.id AND e.status IN ('dispatched','en_route','on_scene','transporting'))":"";
  const fields=scoped?'a.id,a.vehicle_number,a.status,a.latitude,a.longitude,a.last_updated,u.name AS driver_name':'a.id,a.vehicle_number,a.status,a.latitude,a.longitude,a.last_updated,u.name AS driver_name,u.email AS driver_email';
  const [rows]=await db.execute('SELECT '+fields+' FROM ambulances a LEFT JOIN users u ON a.driver_id=u.id'+where+' ORDER BY a.status ASC,a.id ASC',scoped?[user.id]:[]);return rows;
}
async function available(){const [rows]=await db.query("SELECT a.id,a.vehicle_number,a.latitude,a.longitude,a.last_updated,u.name AS driver_name FROM ambulances a LEFT JOIN users u ON a.driver_id=u.id WHERE a.status='available' ORDER BY a.id ASC");return rows;}
async function byId(id){const [rows]=await db.execute('SELECT a.*,u.name AS driver_name,u.email AS driver_email FROM ambulances a LEFT JOIN users u ON a.driver_id=u.id WHERE a.id=?',[id]);return rows[0];}
async function status(id,status,user){const driver=user.role==='driver';const [r]=await db.execute('UPDATE ambulances SET status=?,last_updated=CURRENT_TIMESTAMP WHERE id=?'+(driver?' AND driver_id=?':''),driver?[status,id,user.id]:[status,id]);return r.affectedRows;}
async function location(id,latitude,longitude,user){const driver=user.role==='driver';const [r]=await db.execute("UPDATE ambulances SET latitude=?,longitude=?,last_updated=CURRENT_TIMESTAMP,gps_updated_at=CURRENT_TIMESTAMP,location_source='unknown' WHERE id=?"+(driver?' AND driver_id=?':''),driver?[latitude,longitude,id,user.id]:[latitude,longitude,id]);return r.affectedRows;}
module.exports={all,available,byId,status,location};

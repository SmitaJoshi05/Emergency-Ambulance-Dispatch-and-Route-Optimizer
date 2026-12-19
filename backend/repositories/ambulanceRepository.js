const db=require('../config/db');
async function all(){const [rows]=await db.query('SELECT a.id,a.vehicle_number,a.status,a.latitude,a.longitude,a.last_updated,u.name AS driver_name,u.email AS driver_email FROM ambulances a LEFT JOIN users u ON a.driver_id=u.id ORDER BY a.status ASC,a.id ASC');return rows;}
async function available(){const [rows]=await db.query("SELECT a.id,a.vehicle_number,a.latitude,a.longitude,a.last_updated,u.name AS driver_name FROM ambulances a LEFT JOIN users u ON a.driver_id=u.id WHERE a.status='available' ORDER BY a.id ASC");return rows;}
async function byId(id){const [rows]=await db.execute('SELECT a.*,u.name AS driver_name,u.email AS driver_email FROM ambulances a LEFT JOIN users u ON a.driver_id=u.id WHERE a.id=?',[id]);return rows[0];}
async function status(id,status){await db.execute('UPDATE ambulances SET status=?,last_updated=CURRENT_TIMESTAMP WHERE id=?',[status,id]);}
async function location(id,latitude,longitude){await db.execute("UPDATE ambulances SET latitude=?,longitude=?,last_updated=CURRENT_TIMESTAMP,gps_updated_at=CURRENT_TIMESTAMP,location_source='unknown' WHERE id=?",[latitude,longitude,id]);}
module.exports={all,available,byId,status,location};

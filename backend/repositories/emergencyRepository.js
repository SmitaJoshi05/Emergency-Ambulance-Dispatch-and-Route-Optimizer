const db = require('../config/db');
const joined = 'SELECT e.*, u.name AS created_by_name, a.vehicle_number AS ambulance_number, h.name AS hospital_name FROM emergencies e LEFT JOIN users u ON e.created_by=u.id LEFT JOIN ambulances a ON e.assigned_ambulance_id=a.id LEFT JOIN hospitals h ON e.assigned_hospital_id=h.id';
async function create(data){
  const [result]=await db.execute("INSERT INTO emergencies (created_by,patient_name,location_address,latitude,longitude,severity,status) VALUES (?,?,?,?,?,?,'pending')",data);
  const [rows]=await db.execute('SELECT * FROM emergencies WHERE id=?',[result.insertId]); return rows[0];
}
async function active(){const [rows]=await db.query(joined+" WHERE e.status != 'resolved' ORDER BY FIELD(e.severity,'critical','medium','low'),e.created_at DESC"); return rows;}
async function byId(id){const [rows]=await db.execute(joined+' WHERE e.id=?',[id]); return rows[0];}
async function updateStatus(id,status){const [result]=await db.execute('UPDATE emergencies SET status=? WHERE id=?',[status,id]); return result.affectedRows;}
module.exports={create,active,byId,updateStatus};

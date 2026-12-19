const db = require('../config/db');
async function byEmail(email) { const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [email]); return rows[0]; }
async function byId(id) { const [rows] = await db.execute('SELECT id, name, email, role, created_at FROM users WHERE id = ?', [id]); return rows[0]; }
async function create({name,email,password,role}) { await db.execute('INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)',[name,email,password,role]); }
module.exports = {byEmail,byId,create};

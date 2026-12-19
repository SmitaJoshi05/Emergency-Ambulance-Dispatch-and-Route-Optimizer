const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const repo = require('../repositories/authRepository');
const {fail} = require('./errors');
async function login({email,password}) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) fail(400,'Email and password are required');
  const user = await repo.byEmail(email);
  if (!user || !(await bcrypt.compare(password,user.password))) fail(401,'Invalid credentials');
  const token = jwt.sign({id:user.id,role:user.role},process.env.JWT_SECRET,{expiresIn:'8h'});
  return {token,user:{id:user.id,name:user.name,email:user.email,role:user.role}};
}
async function register({name,email,password,role}) {
  if (![name,email,password,role].every(v=>typeof v==='string' && v.length)) fail(400,'All fields are required');
  if (!['dispatcher','driver','hospital_staff','admin'].includes(role)) fail(400,'Invalid role');
  if (await repo.byEmail(email)) fail(409,'Email already registered');
  try { await repo.create({name,email,password:await bcrypt.hash(password,10),role}); }
  catch(e) { if(e.code==='ER_DUP_ENTRY') fail(409,'Email already registered'); throw e; }
  return {message:'User registered successfully'};
}
async function getMe(id) { const user=await repo.byId(id); if(!user) fail(404,'User not found'); return user; }
module.exports={login,register,getMe};

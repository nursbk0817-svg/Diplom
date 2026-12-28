import './env.js';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const name=(process.env.ADMIN_BOOTSTRAP_NAME??'').trim();
const email=(process.env.ADMIN_BOOTSTRAP_EMAIL??'').trim().toLowerCase();
const password=process.env.ADMIN_BOOTSTRAP_PASSWORD??'';

try{
  if(!name||!email||!password){
    throw new Error('Render Environment ішінде ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_EMAIL және ADMIN_BOOTSTRAP_PASSWORD толтырыңыз.');
  }
  if(name.length<3||!email.includes('@')||password.length<12){
    throw new Error('Әкімші аты-жөні, email немесе құпиясөзі талапқа сай емес (құпиясөз кемі 12 таңба).');
  }
  const existing=await pool.query('SELECT id,role FROM users WHERE email=$1',[email]);
  if(existing.rows[0]){
    if(existing.rows[0].role!=='admin')throw new Error('ADMIN_BOOTSTRAP_EMAIL бұл email-ді басқа рөл қолданады.');
    const hash=await bcrypt.hash(password,12);
    await pool.query('UPDATE users SET full_name=$1,password_hash=$2,is_active=1 WHERE id=$3',[name,hash,existing.rows[0].id]);
    console.log('Әкімші Render Environment мәндерімен жаңартылды.');
  }else{
    const hash=await bcrypt.hash(password,12);
    await pool.query("INSERT INTO users(role,full_name,email,password_hash) VALUES('admin',$1,$2,$3)",[name,email,hash]);
    console.log('Алғашқы әкімші дайын.');
  }
}catch(error){
  console.error(error instanceof Error?error.message:'Алғашқы әкімшіні жасау қатесі.');
  process.exitCode=1;
}finally{await pool.end()}

import './env.js';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const rl = createInterface({ input: stdin, output: stdout });
try {
  const fullName = (await rl.question('Әкімшінің аты-жөні: ')).trim();
  const email = (await rl.question('Әкімшінің email-і: ')).trim().toLowerCase();
  const password = await rl.question('Уақытша құпиясөз (кемі 12 таңба): ');
  if (fullName.length < 3 || !email.includes('@') || password.length < 12) throw new Error('Аты-жөні, email немесе құпиясөз талапқа сай емес.');
  const hash = await bcrypt.hash(password, 12);
  const { rows } = await pool.query("INSERT INTO users(role,full_name,email,password_hash) VALUES('admin',$1,$2,$3) RETURNING id,email", [fullName, email, hash]);
  console.log(`Әкімші дайын: ${rows[0].email} (${rows[0].id})`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Әкімші жасау қатесі.');
  process.exitCode = 1;
} finally { rl.close(); await pool.end(); }

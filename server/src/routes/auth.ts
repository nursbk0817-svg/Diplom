import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { decryptDescriptor, euclideanDistance, validateDescriptor } from '../services/biometrics.js';

export const authRouter = Router();
const loginSchema = z.object({ identifier: z.string().trim().min(1), password: z.string().min(1) });

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Email/ИИН мен құпиясөзді тексеріңіз.' });
    const { identifier, password } = parsed.data;
    const isIin = /^\d{12}$/.test(identifier);
    const { rows } = isIin
      ? await pool.query("SELECT id,role,full_name,email,password_hash,is_active,iin FROM users WHERE iin=$1 AND role='student'", [identifier])
      : identifier.includes('@')
        ? await pool.query("SELECT id,role,full_name,email,password_hash,is_active,iin FROM users WHERE lower(email)=lower($1) AND role IN ('admin','teacher')", [identifier])
        : { rows: [] };
    const user = rows[0];
    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Email/ИИН немесе құпиясөз қате.' });
    }
    const payload = { id: user.id, role: user.role, fullName: user.full_name, email: user.email, iin: user.iin ?? undefined };
    const token = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: '8h' });
    res.json({ token, user: payload });
  } catch (error) { next(error); }
});

authRouter.get('/me', authenticate, (req, res) => res.json({ user: req.user }));
authRouter.post('/logout', authenticate, (_req, res) => res.status(204).end());

authRouter.post('/face', async (req, res, next) => {
  try {
    const parsed = z.object({ identifier: z.string().trim().regex(/^\d{12}$/), password: z.string().min(1), descriptor: z.array(z.number()).length(128) }).safeParse(req.body);
    if (!parsed.success || !validateDescriptor(parsed.success ? parsed.data.descriptor : null)) return res.status(400).json({ error: 'Кіру мәліметі немесе Face ID дерегі дұрыс емес.' });
    const { identifier, password, descriptor } = parsed.data;
    const { rows } = await pool.query(`SELECT u.id,u.role,u.full_name,u.email,u.iin,u.password_hash,u.is_active,fp.descriptor_ciphertext FROM users u JOIN face_profiles fp ON fp.user_id=u.id WHERE u.iin=$1 AND u.role='student'`, [identifier]);
    const user = rows[0];
    if (!user || user.role !== 'student' || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Кіру деректері дұрыс емес.' });
    const distance = euclideanDistance(descriptor, decryptDescriptor(user.descriptor_ciphertext));
    if (distance > 0.52) return res.status(401).json({ error: 'Бет сәйкестігі расталмады. Жарықты түзеп, қайта көріңіз.' });
    await pool.query(`UPDATE attendance_records SET status='present',checked_at=now() WHERE student_id=$1 AND session_id IN (SELECT id FROM attendance_sessions WHERE status='open' AND session_date=CURRENT_DATE)`, [user.id]);
    const payload = { id: user.id, role: user.role, fullName: user.full_name, email: user.email, iin: user.iin, faceVerified: true };
    const token = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: '8h' });
    res.json({ token, user: payload, faceMatch: true });
  } catch (error) { next(error); }
});

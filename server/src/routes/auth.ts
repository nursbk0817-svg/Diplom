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
      ? await pool.query("SELECT id,role,full_name,email,password_hash,is_active,iin,can_manage_tests,avatar_data_url FROM users WHERE iin=$1 AND role='student'", [identifier])
      : identifier.includes('@')
        ? await pool.query("SELECT id,role,full_name,email,password_hash,is_active,iin,can_manage_tests,avatar_data_url FROM users WHERE lower(email)=lower($1) AND role IN ('admin','teacher')", [identifier])
        : { rows: [] };
    const user = rows[0];
    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Email/ИИН немесе құпиясөз қате.' });
    }
    const payload = { id: user.id, role: user.role, fullName: user.full_name, email: user.email, iin: user.iin ?? undefined, canManageTests: user.can_manage_tests === true };
    const token = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: '8h' });
    res.json({ token, user: { ...payload, avatarDataUrl: user.avatar_data_url ?? undefined } });
  } catch (error) { next(error); }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id,role,full_name AS "fullName",email,iin,can_manage_tests AS "canManageTests",avatar_data_url AS "avatarDataUrl" FROM users WHERE id=$1 AND is_active=1', [req.user!.id]);
    if (!rows[0]) return res.status(401).json({ error: 'Белсенді қолданушы табылмады. Қайта кіріңіз.' });
    res.json({ user: rows[0] });
  } catch (error) { next(error); }
});
authRouter.post('/logout', authenticate, (_req, res) => res.status(204).end());

authRouter.patch('/profile', authenticate, async (req, res, next) => {
  try {
    const parsed=z.object({fullName:z.string().trim().min(3).max(160),avatarDataUrl:z.string().max(800_000).nullable().optional()}).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Аты-жөні немесе фото өлшемі жарамсыз.'});
    if(parsed.data.avatarDataUrl!==undefined&&parsed.data.avatarDataUrl!==null&&!parsed.data.avatarDataUrl.startsWith('data:image/'))return res.status(400).json({error:'Фото сурет пішімінде болуы керек.'});
    const {rows}=parsed.data.avatarDataUrl===undefined
      ? await pool.query('UPDATE users SET full_name=$1,updated_at=now() WHERE id=$2 AND is_active=1 RETURNING id,role,full_name AS "fullName",email,iin,can_manage_tests AS "canManageTests",avatar_data_url AS "avatarDataUrl"',[parsed.data.fullName,req.user!.id])
      : await pool.query('UPDATE users SET full_name=$1,avatar_data_url=$2,updated_at=now() WHERE id=$3 AND is_active=1 RETURNING id,role,full_name AS "fullName",email,iin,can_manage_tests AS "canManageTests",avatar_data_url AS "avatarDataUrl"',[parsed.data.fullName,parsed.data.avatarDataUrl,req.user!.id]);
    if(!rows[0])return res.status(404).json({error:'Белсенді қолданушы табылмады.'});
    res.json({user:rows[0]});
  }catch(error){next(error)}
});

authRouter.patch('/password', authenticate, async (req, res, next) => {
  try {
    const parsed=z.object({currentPassword:z.string().min(1),newPassword:z.string().min(12).max(200)}).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Жаңа құпиясөз кемінде 12 таңба болуы керек.'});
    const {rows}=await pool.query('SELECT password_hash FROM users WHERE id=$1 AND is_active=1',[req.user!.id]);
    if(!rows[0]||!(await bcrypt.compare(parsed.data.currentPassword,rows[0].password_hash)))return res.status(401).json({error:'Қазіргі құпиясөз дұрыс емес.'});
    const hash=await bcrypt.hash(parsed.data.newPassword,12);
    await pool.query('UPDATE users SET password_hash=$1,updated_at=now() WHERE id=$2',[hash,req.user!.id]);
    res.json({ok:true});
  }catch(error){next(error)}
});

authRouter.post('/face', async (req, res, next) => {
  try {
    const parsed = z.object({ identifier: z.string().trim().regex(/^\d{12}$/), password: z.string().min(1), descriptor: z.array(z.number()).length(128) }).safeParse(req.body);
    if (!parsed.success || !validateDescriptor(parsed.success ? parsed.data.descriptor : null)) return res.status(400).json({ error: 'Кіру мәліметі немесе Face ID дерегі дұрыс емес.' });
    const { identifier, password, descriptor } = parsed.data;
    const { rows } = await pool.query(`SELECT u.id,u.role,u.full_name,u.email,u.iin,u.password_hash,u.is_active,u.avatar_data_url,fp.descriptor_ciphertext FROM users u JOIN face_profiles fp ON fp.user_id=u.id WHERE u.iin=$1 AND u.role='student'`, [identifier]);
    const user = rows[0];
    if (!user || user.role !== 'student' || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Кіру деректері дұрыс емес.' });
    const distance = euclideanDistance(descriptor, decryptDescriptor(user.descriptor_ciphertext));
    if (distance > 0.52) return res.status(401).json({ error: 'Бет сәйкестігі расталмады. Жарықты түзеп, қайта көріңіз.' });
    await pool.query(`UPDATE attendance_records SET status='present',checked_at=now() WHERE student_id=$1 AND session_id IN (SELECT id FROM attendance_sessions WHERE status='open' AND session_date=CURRENT_DATE)`, [user.id]);
    const payload = { id: user.id, role: user.role, fullName: user.full_name, email: user.email, iin: user.iin, canManageTests: false, faceVerified: true };
    const token = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: '8h' });
    res.json({ token, user: { ...payload, avatarDataUrl: user.avatar_data_url ?? undefined }, faceMatch: true });
  } catch (error) { next(error); }
});

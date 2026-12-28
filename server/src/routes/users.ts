import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../db.js';
import { allowRoles, authenticate } from '../middleware/auth.js';

export const usersRouter = Router();
usersRouter.use(authenticate);

const createUserSchema = z.object({ fullName: z.string().trim().min(3).max(160), email: z.string().email().optional(), iin: z.string().regex(/^\d{12}$/, 'ИИН 12 цифр болуы керек.').optional(), password: z.string().min(8).optional(), role: z.enum(['teacher', 'student']), studentNumber: z.string().trim().max(40).optional() }).superRefine((value, ctx) => {
  if (value.role === 'student' && !value.iin) ctx.addIssue({code:'custom',path:['iin'],message:'Студенттің 12 таңбалы ИИН-ін енгізіңіз.'});
  if (value.role === 'teacher' && (!value.email || !value.password)) ctx.addIssue({code:'custom',path:['email'],message:'Мұғалімге email мен құпиясөз енгізіңіз.'});
});

usersRouter.get('/', allowRoles('admin', 'teacher'), async (req, res, next) => {
  try {
    const role = req.query.role;
    if (req.user!.role === 'teacher' && role !== 'student') return res.status(403).json({ error: 'Мұғалім тек өз студенттерін көре алады.' });
    const params: unknown[] = [];
    let sql = 'SELECT id, role, full_name AS "fullName", email, iin, student_number AS "studentNumber", is_active AS "isActive", can_manage_tests AS "canManageTests", avatar_data_url AS "avatarDataUrl", created_at AS "createdAt" FROM users';
    if (role === 'teacher' || role === 'student') { sql += ' WHERE role=$1'; params.push(role); }
    if (req.user!.role === 'teacher') {
      sql = `SELECT DISTINCT u.id, u.role, u.full_name AS "fullName", u.email, u.iin, u.student_number AS "studentNumber", u.is_active AS "isActive", u.can_manage_tests AS "canManageTests", u.avatar_data_url AS "avatarDataUrl", u.created_at AS "createdAt" FROM users u JOIN group_members gm ON gm.student_id=u.id JOIN group_subjects gs ON gs.group_id=gm.group_id WHERE u.role='student' AND gs.teacher_id=$1`;
      params.splice(0, params.length, req.user!.id);
    }
    sql += ' ORDER BY "fullName"';
    const { rows } = await pool.query(sql, params);
    res.json({ users: rows });
  } catch (error) { next(error); }
});

usersRouter.post('/', allowRoles('admin'), async (req, res, next) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Мәлімет дұрыс емес.' });
    const data = parsed.data;
    const studentIin = data.role === 'student' ? data.iin! : undefined;
    const iin = studentIin ?? null;
    const password = studentIin ? `${studentIin.slice(0,5)}cba` : data.password!;
    const email = studentIin ? `student.${studentIin}@qamqor.local` : data.email!.toLowerCase();
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query('INSERT INTO users(role,full_name,email,iin,password_hash,student_number) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,role,full_name AS "fullName",email,iin,student_number AS "studentNumber",is_active AS "isActive"', [data.role, data.fullName, email, iin, hash, data.studentNumber ?? null]);
    res.status(201).json({ user: rows[0] });
  } catch (error) { next(error); }
});

usersRouter.patch('/:id/access', allowRoles('admin'), async (req, res, next) => {
  try {
    const parsed = z.object({ isActive: z.boolean().optional(), canManageTests: z.boolean().optional() }).refine(value=>value.isActive!==undefined||value.canManageTests!==undefined).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Өзгертілетін қолжетімділікті таңдаңыз.' });
    const current=await pool.query('SELECT role,is_active AS "isActive",can_manage_tests AS "canManageTests" FROM users WHERE id=$1',[req.params.id]);
    if(!current.rows[0])return res.status(404).json({error:'Қолданушы табылмады.'});
    if(parsed.data.canManageTests!==undefined&&current.rows[0].role!=='teacher')return res.status(400).json({error:'Тест құқығын тек мұғалімге беруге болады.'});
    const isActive=parsed.data.isActive??current.rows[0].isActive;
    const canManageTests=parsed.data.canManageTests??current.rows[0].canManageTests;
    const { rows } = await pool.query('UPDATE users SET is_active=$1,can_manage_tests=$2,updated_at=now() WHERE id=$3 RETURNING id,role,full_name AS "fullName",email,is_active AS "isActive",can_manage_tests AS "canManageTests"', [isActive,canManageTests,req.params.id]);
    res.json({ user: rows[0] });
  } catch (error) { next(error); }
});

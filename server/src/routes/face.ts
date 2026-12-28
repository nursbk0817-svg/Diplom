import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { allowRoles, authenticate } from '../middleware/auth.js';
import { encryptDescriptor, validateDescriptor } from '../services/biometrics.js';

export const faceRouter = Router();
faceRouter.use(authenticate);

faceRouter.get('/', allowRoles('admin', 'teacher'), async (req, res, next) => {
  try {
    const params = req.user!.role==='teacher'?[req.user!.id]:[];
    const { rows } = await pool.query(`SELECT DISTINCT u.id AS "studentId",u.full_name AS "fullName",u.student_number AS "studentNumber",fp.enrolled_at AS "enrolledAt" FROM users u LEFT JOIN face_profiles fp ON fp.user_id=u.id LEFT JOIN group_members gm ON gm.student_id=u.id ${req.user!.role==='teacher'?'JOIN group_subjects owned ON owned.group_id=gm.group_id AND owned.teacher_id=$1':''} WHERE u.role='student' ORDER BY u.full_name`, params);
    const students = await Promise.all(rows.map(async r => {
      const [groups, subjects] = await Promise.all([
        pool.query('SELECT DISTINCT g.name FROM group_members gm JOIN groups g ON g.id=gm.group_id LEFT JOIN group_subjects gs ON gs.group_id=gm.group_id WHERE gm.student_id=$1 AND ($2 IS NULL OR gs.teacher_id=$2)', [r.studentId, req.user!.role==='teacher'?req.user!.id:null]),
        pool.query('SELECT DISTINCT s.name FROM group_members gm JOIN group_subjects gs ON gs.group_id=gm.group_id JOIN subjects s ON s.id=gs.subject_id WHERE gm.student_id=$1 AND ($2 IS NULL OR gs.teacher_id=$2)', [r.studentId, req.user!.role==='teacher'?req.user!.id:null]),
      ]);
      return { ...r, groups: groups.rows.map(x=>x.name), subjects: subjects.rows.map(x=>x.name), enrolled: Boolean(r.enrolledAt) };
    }));
    res.json({ students });
  } catch (error) { next(error); }
});

faceRouter.put('/:studentId', allowRoles('admin', 'teacher'), async (req, res, next) => {
  try {
    const parsed = z.object({ descriptor: z.array(z.number()).length(128), consent: z.literal(true) }).safeParse(req.body);
    if (!parsed.success || !validateDescriptor(parsed.success ? parsed.data.descriptor : null)) return res.status(400).json({ error: 'Келісім мен Face ID дерегін тексеріңіз.' });
    if (req.user!.role==='teacher') {
      const permitted = await pool.query(`SELECT 1 FROM group_members gm JOIN group_subjects gs ON gs.group_id=gm.group_id WHERE gm.student_id=$1 AND gs.teacher_id=$2 LIMIT 1`, [req.params.studentId,req.user!.id]);
      if (!permitted.rowCount) return res.status(403).json({ error: 'Бұл студент сіздің тобыңызда жоқ.' });
    }
    const student = await pool.query("SELECT id FROM users WHERE id=$1 AND role='student' AND is_active", [req.params.studentId]);
    if (!student.rowCount) return res.status(404).json({ error: 'Белсенді студент табылмады.' });
    await pool.query(`INSERT INTO face_profiles(user_id,descriptor_ciphertext,consent_at,enrolled_by) VALUES($1,$2,now(),$3) ON CONFLICT(user_id) DO UPDATE SET descriptor_ciphertext=EXCLUDED.descriptor_ciphertext,consent_at=now(),enrolled_by=EXCLUDED.enrolled_by,enrolled_at=now(),updated_at=now()`, [req.params.studentId,encryptDescriptor(parsed.data.descriptor),req.user!.id]);
    res.json({ ok: true, message: 'Face ID шифрланып тіркелді.' });
  } catch (error) { next(error); }
});

faceRouter.delete('/:studentId', allowRoles('admin', 'teacher'), async (req, res, next) => {
  try {
    if (req.user!.role==='teacher') {
      const permitted = await pool.query(`SELECT 1 FROM group_members gm JOIN group_subjects gs ON gs.group_id=gm.group_id WHERE gm.student_id=$1 AND gs.teacher_id=$2 LIMIT 1`, [req.params.studentId,req.user!.id]);
      if (!permitted.rowCount) return res.status(403).json({ error: 'Бұл студент сіздің тобыңызда жоқ.' });
    }
    await pool.query('DELETE FROM face_profiles WHERE user_id=$1', [req.params.studentId]);
    res.status(204).end();
  } catch (error) { next(error); }
});

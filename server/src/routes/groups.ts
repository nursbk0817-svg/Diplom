import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { allowRoles, authenticate } from '../middleware/auth.js';

export const groupsRouter = Router();
groupsRouter.use(authenticate);

groupsRouter.get('/', allowRoles('admin', 'teacher', 'student'), async (req, res, next) => {
  try {
    let sql = `SELECT g.id,g.name,g.description,COUNT(DISTINCT gm.student_id)::int AS "studentCount" FROM groups g LEFT JOIN group_members gm ON gm.group_id=g.id`;
    const params: string[] = [];
    if (req.user!.role === 'teacher') { sql += ' JOIN group_subjects gs ON gs.group_id=g.id AND gs.teacher_id=$1'; params.push(req.user!.id); }
    if (req.user!.role === 'student') { sql += ' JOIN group_members mine ON mine.group_id=g.id AND mine.student_id=$1'; params.push(req.user!.id); }
    sql += ' GROUP BY g.id ORDER BY g.name';
    const { rows } = await pool.query(sql, params);
    res.json({ groups: rows });
  } catch (error) { next(error); }
});

groupsRouter.post('/', allowRoles('admin'), async (req, res, next) => {
  try {
    const parsed = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(500).default('') }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Топ атауын тексеріңіз.' });
    const { rows } = await pool.query('INSERT INTO groups(name,description) VALUES($1,$2) RETURNING id,name,description', [parsed.data.name, parsed.data.description]);
    res.status(201).json({ group: { ...rows[0], studentCount: 0 } });
  } catch (error) { next(error); }
});

groupsRouter.put('/:id', allowRoles('admin'), async (req, res, next) => {
  try {
    const parsed = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(500).default('') }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Топ мәліметін тексеріңіз.' });
    const { rows } = await pool.query('UPDATE groups SET name=$1,description=$2 WHERE id=$3 RETURNING id,name,description', [parsed.data.name, parsed.data.description, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Топ табылмады.' });
    res.json({ group: rows[0] });
  } catch (error) { next(error); }
});

groupsRouter.post('/:id/students', allowRoles('admin'), async (req, res, next) => {
  const parsed = z.object({ studentId: z.string().uuid() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Студент ID дұрыс емес.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const student = await client.query("SELECT id FROM users WHERE id=$1 AND role='student' AND is_active", [parsed.data.studentId]);
    const group = await client.query('SELECT id FROM groups WHERE id=$1', [req.params.id]);
    if (!student.rowCount || !group.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Топ немесе белсенді студент табылмады.' }); }
    await client.query('INSERT INTO group_members(group_id,student_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.params.id, parsed.data.studentId]);
    await client.query('COMMIT');
    res.status(201).json({ ok: true });
  } catch (error) { await client.query('ROLLBACK'); next(error); }
  finally { client.release(); }
});

groupsRouter.get('/:id/students', allowRoles('admin', 'teacher'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT u.id,u.full_name AS "fullName",u.email,u.iin,u.student_number AS "studentNumber" FROM group_members gm JOIN users u ON u.id=gm.student_id ${req.user!.role==='teacher'?'JOIN group_subjects gs ON gs.group_id=gm.group_id AND gs.teacher_id=$2':''} WHERE gm.group_id=$1 ORDER BY u.full_name`, req.user!.role==='teacher'?[req.params.id,req.user!.id]:[req.params.id]);
    res.json({ students: rows });
  } catch (error) { next(error); }
});

groupsRouter.delete('/:id/students/:studentId', allowRoles('admin'), async (req, res, next) => {
  try {
    const result = await pool.query('DELETE FROM group_members WHERE group_id=$1 AND student_id=$2', [req.params.id,req.params.studentId]);
    if (!result.rowCount) return res.status(404).json({ error: 'Топта бұл студент жоқ.' });
    res.status(204).end();
  } catch (error) { next(error); }
});

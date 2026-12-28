import './env.js';
import { createServer } from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pool } from './db.js';
import { authenticate } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { groupsRouter } from './routes/groups.js';
import { usersRouter } from './routes/users.js';
import { faceRouter } from './routes/face.js';
import { subjectsRouter } from './routes/subjects.js';
import { examsRouter } from './routes/exams.js';
import { proctorRouter } from './routes/proctor.js';
import { monitorRouter } from './routes/monitor.js';
import { attendanceRouter } from './routes/attendance.js';
import { gradesRouter } from './routes/grades.js';
import { attachRealtime } from './realtime.js';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const biometricKey=Buffer.from(process.env.BIOMETRIC_KEY??'','base64');
if(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32||biometricKey.length!==32){
  console.error('Startup halted: JWT_SECRET (32+ chars) and BIOMETRIC_KEY (32-byte Base64) are required.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173' }));
app.use(express.json({ limit: '5mb' }));
app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, database: 'sqlite' }); }
  catch { res.status(503).json({ ok: false, database: 'unavailable' }); }
});
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/face', faceRouter);
app.use('/api/subjects', subjectsRouter);
app.use('/api/exams', examsRouter);
app.use('/api/proctor', proctorRouter);
app.use('/api/monitor', monitorRouter);
app.use('/api/attendance', attendanceRouter);
app.use('/api/grades', gradesRouter);
app.get('/api/dashboard', authenticate, async (req, res, next) => {
  try {
    if (req.user!.role === 'admin') {
      const { rows } = await pool.query(`SELECT (SELECT count(*)::int FROM users WHERE role='student' AND is_active) AS students,(SELECT count(*)::int FROM users WHERE role='teacher' AND is_active) AS teachers,(SELECT count(*)::int FROM groups) AS groups,(SELECT count(*)::int FROM face_profiles) AS "faceProfiles",(SELECT count(DISTINCT ar.student_id)::int FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.session_date=CURRENT_DATE AND ar.status='present') AS "todayPresent",(SELECT count(DISTINCT ar.student_id)::int FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.session_date=CURRENT_DATE AND ar.status='absent') AS "todayAbsent"`);
      return res.json({ role: 'admin', stats: rows[0] });
    }
    if (req.user!.role === 'teacher') {
      const { rows } = await pool.query(`SELECT count(DISTINCT gm.student_id)::int AS students,count(DISTINCT fp.user_id)::int AS "faceProfiles",(SELECT count(DISTINCT ar.student_id)::int FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.teacher_id=$1 AND s.session_date=CURRENT_DATE AND ar.status='present') AS "todayPresent",(SELECT count(DISTINCT ar.student_id)::int FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.teacher_id=$1 AND s.session_date=CURRENT_DATE AND ar.status='absent') AS "todayAbsent" FROM group_subjects gs LEFT JOIN group_members gm ON gm.group_id=gs.group_id LEFT JOIN face_profiles fp ON fp.user_id=gm.student_id WHERE gs.teacher_id=$1`, [req.user!.id]);
      return res.json({ role: 'teacher', stats: rows[0] });
    }
    return res.json({ role: 'student', stats: {} });
  } catch (error) { next(error); }
});
const clientDist = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/dist');
app.use(express.static(clientDist, { index: false }));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(resolve(clientDist, 'index.html'), error => { if (error) next(error); });
});
app.use((_req, res) => res.status(404).json({ error: 'API жолы табылмады.' }));
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const dbError = error as { code?: string; errcode?: number; message?: string; status?: number };
  if (dbError.code === '23505' || dbError.errcode === 2067 || dbError.errcode === 1555) return res.status(409).json({ error: 'Мұндай мәлімет бұрыннан бар.' });
  if (dbError.status && dbError.status >= 400 && dbError.status < 600) return res.status(dbError.status).json({ error: dbError.message ?? 'Сұрауды өңдеу мүмкін болмады.' });
  console.error('API error:', error);
  res.status(500).json({ error: 'Сервер қатесі.' });
});

const port = Number(process.env.PORT ?? 4000);
const server=createServer(app);
attachRealtime(server);
server.listen(port, () => console.log(`API http://localhost:${port}`));

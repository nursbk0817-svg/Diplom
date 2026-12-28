PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  role TEXT NOT NULL CHECK (role IN ('admin','teacher','student')), full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE, iin TEXT UNIQUE, password_hash TEXT NOT NULL, student_number TEXT UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1, can_manage_tests INTEGER NOT NULL DEFAULT 0, avatar_data_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))), name TEXT NOT NULL UNIQUE, code TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS group_members (group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(group_id,student_id));
CREATE TABLE IF NOT EXISTS group_subjects (group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT, PRIMARY KEY(group_id,subject_id,teacher_id));
CREATE TABLE IF NOT EXISTS face_profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, descriptor_ciphertext BLOB NOT NULL, consent_at TEXT NOT NULL, enrolled_by TEXT NOT NULL REFERENCES users(id), enrolled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS exams (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  teacher_id TEXT NOT NULL REFERENCES users(id), subject_id TEXT NOT NULL REFERENCES subjects(id), title TEXT NOT NULL, topic TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK(difficulty IN ('easy','medium','hard')), duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 1 AND 300),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','review','published','archived')), published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS exam_groups (exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, PRIMARY KEY(exam_id,group_id));
CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))), exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE, position INTEGER NOT NULL CHECK(position>0), prompt TEXT NOT NULL, points REAL NOT NULL DEFAULT 1 CHECK(points>=0), UNIQUE(exam_id,position));
CREATE TABLE IF NOT EXISTS answer_options (id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))), question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE, position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 4), body TEXT NOT NULL, is_correct INTEGER NOT NULL DEFAULT 0, UNIQUE(question_id,position));
CREATE UNIQUE INDEX IF NOT EXISTS one_correct_option_per_question ON answer_options(question_id) WHERE is_correct=1;
CREATE TABLE IF NOT EXISTS exam_assignments (exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE, student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(exam_id,student_id));
CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))), exam_id TEXT NOT NULL REFERENCES exams(id), student_id TEXT NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','submitted','terminated','review_required')), started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, submitted_at TEXT, score REAL, max_score REAL, termination_reason TEXT, teacher_review_required INTEGER NOT NULL DEFAULT 0, retry_allowed INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS one_live_attempt_per_exam_student ON attempts(exam_id,student_id) WHERE status='in_progress';
CREATE TABLE IF NOT EXISTS answers (attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE, question_id TEXT NOT NULL REFERENCES questions(id), option_id TEXT REFERENCES answer_options(id), is_correct INTEGER NOT NULL DEFAULT 0, awarded_points REAL NOT NULL DEFAULT 0, answered_at TEXT, PRIMARY KEY(attempt_id,question_id));
CREATE TABLE IF NOT EXISTS proctor_events (id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))), attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE, event_type TEXT NOT NULL CHECK(event_type IN ('tab_switch','fullscreen_exit','phone_detected','cheating_material','gaze_away','camera_lost','manual_note')), occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, evidence_uri TEXT, details TEXT NOT NULL DEFAULT '{}', reviewed_by TEXT REFERENCES users(id), review_note TEXT, is_false_positive INTEGER);
CREATE TABLE IF NOT EXISTS gradebook (id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))), group_id TEXT NOT NULL REFERENCES groups(id), subject_id TEXT NOT NULL REFERENCES subjects(id), student_id TEXT NOT NULL REFERENCES users(id), exam_id TEXT REFERENCES exams(id), score REAL NOT NULL, max_score REAL NOT NULL, graded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(exam_id,student_id));
CREATE TABLE IF NOT EXISTS attendance_sessions (id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-a'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))), group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT, session_date TEXT NOT NULL DEFAULT (date('now')), status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(group_id,subject_id,session_date));
CREATE TABLE IF NOT EXISTS attendance_records (session_id TEXT NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE, student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'absent' CHECK(status IN ('present','absent')), checked_at TEXT, PRIMARY KEY(session_id,student_id));
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT REFERENCES users(id) ON DELETE SET NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT, details TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS attempts_exam_idx ON attempts(exam_id,status);
CREATE INDEX IF NOT EXISTS proctor_events_attempt_idx ON proctor_events(attempt_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS gradebook_group_student_idx ON gradebook(group_id,student_id,graded_at DESC);
CREATE INDEX IF NOT EXISTS attendance_date_idx ON attendance_sessions(session_date,teacher_id);

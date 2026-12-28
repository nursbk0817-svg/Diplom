import './env.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface QueryResult<T = any> { rows: T[]; rowCount: number; }
type Params = readonly unknown[];
type SQLInputValue = null | number | bigint | string | Uint8Array;
const root = fileURLToPath(new URL('../../', import.meta.url));
const dbPath = resolve(root, process.env.SQLITE_FILE || 'data/faceid.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
const schemaPath = fileURLToPath(new URL('../../database/schema.sql', import.meta.url));
db.exec(readFileSync(schemaPath, 'utf8'));
const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{name:string}>;
if (!userColumns.some(column => column.name === 'iin')) db.exec('ALTER TABLE users ADD COLUMN iin TEXT');
if (!userColumns.some(column => column.name === 'can_manage_tests')) db.exec('ALTER TABLE users ADD COLUMN can_manage_tests INTEGER NOT NULL DEFAULT 0');
if (!userColumns.some(column => column.name === 'avatar_data_url')) db.exec('ALTER TABLE users ADD COLUMN avatar_data_url TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_iin_unique ON users(iin) WHERE iin IS NOT NULL');

function normalize(value: unknown): SQLInputValue {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value && typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Uint8Array)) return JSON.stringify(value);
  return value as SQLInputValue;
}
function prepare(sql: string, params: Params) {
  let index: number[] = [];
  let text = sql
    .replace(/::(?:int|integer|numeric|text|uuid|boolean|jsonb)\b/g, '')
    .replace(/\s+FOR\s+UPDATE\b/gi, '')
    .replace(/\bnow\(\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/CURRENT_DATE\s*-\s*30\b/gi, "date('now','-30 days')")
    .replace(/\$(\d+)/g, (_match, number: string) => { index.push(Number(number) - 1); return '?'; });
  const bindings = index.map(i => normalize(params[i]));
  return { text, bindings };
}
function execute<T = any>(sql: string, params: Params = []): QueryResult<T> {
  const { text, bindings } = prepare(sql, params);
  const statement = db.prepare(text);
  const hasReturning = /\bRETURNING\b/i.test(text);
  if (hasReturning) {
    const rows = statement.all(...bindings) as T[];
    return { rows: rows.map(row => normalizeRow(row) as T), rowCount: rows.length };
  }
  const isRead = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(text) && !/^\s*WITH[\s\S]*\b(INSERT|UPDATE|DELETE)\b/i.test(text);
  if (isRead) {
    const rows = statement.all(...bindings) as T[];
    return { rows: rows.map(row => normalizeRow(row) as T), rowCount: rows.length };
  }
  const result = statement.run(...bindings);
  return { rows: [], rowCount: Number(result.changes) };
}
function normalizeRow<T>(row: T): T {
  if (!row || typeof row !== 'object') return row;
  const booleanColumns = new Set(['is_active','can_manage_tests','is_correct','teacher_review_required','retry_allowed','is_false_positive','isActive','canManageTests','isCorrect','reviewRequired','retryAllowed','isFalsePositive']);
  const normalized = { ...(row as Record<string, unknown>) };
  for (const key of booleanColumns) if (key in normalized && typeof normalized[key] === 'number') normalized[key] = normalized[key] === 1;
  for (const key of ['details']) if (typeof normalized[key] === 'string') { try { normalized[key] = JSON.parse(normalized[key] as string); } catch {} }
  return normalized as T;
}

let locked = false;
const waiting: Array<() => void> = [];
async function acquire() {
  if (!locked) { locked = true; return; }
  await new Promise<void>(resolveWait => waiting.push(resolveWait));
}
function release() { const next = waiting.shift(); if (next) next(); else locked = false; }
async function query<T = any>(sql: string, params: Params = []) {
  await acquire(); try { return execute<T>(sql, params); } finally { release(); }
}
export const pool = {
  query,
  async connect() {
    let ownsLock = false;
    return {
      async query<T = any>(sql: string, params: Params = []) {
        const isBegin = /^\s*BEGIN\b/i.test(sql);
        if (isBegin && !ownsLock) { await acquire(); ownsLock = true; }
        if (!ownsLock) return query<T>(sql, params);
        try { const result = execute<T>(sql, params); if (/^\s*(COMMIT|ROLLBACK)\b/i.test(sql)) { ownsLock = false; release(); } return result; }
        catch (error) { if (/^\s*(COMMIT|ROLLBACK)\b/i.test(sql)) { ownsLock = false; release(); } throw error; }
      },
      release() { if (ownsLock) { ownsLock = false; release(); } },
    };
  },
  async close() { db.close(); },
  async end() { db.close(); },
};

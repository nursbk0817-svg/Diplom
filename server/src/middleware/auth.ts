import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export type Role = 'admin' | 'teacher' | 'student';
export interface AuthUser { id: string; role: Role; fullName: string; email: string; canManageTests?: boolean; faceVerified?: boolean }
declare global { namespace Express { interface Request { user?: AuthUser } } }

export function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Жүйеге кіріңіз.' });
  try {
    const data = jwt.verify(token, process.env.JWT_SECRET!) as AuthUser;
    req.user = { id: data.id, role: data.role, fullName: data.fullName, email: data.email, canManageTests: data.canManageTests === true, faceVerified: data.faceVerified === true };
    next();
  } catch { return res.status(401).json({ error: 'Сессия мерзімі аяқталды.' }); }
}

export function allowRoles(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'Бұл бөлімге рұқсатыңыз жоқ.' });
    next();
  };
}

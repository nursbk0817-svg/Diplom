import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function key() {
  const raw = Buffer.from(process.env.BIOMETRIC_KEY ?? '', 'base64');
  if (raw.length !== 32) throw new Error('BIOMETRIC_KEY 32 байт Base64 түрінде болуы керек.');
  return raw;
}
export function validateDescriptor(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== 128 || !value.every(x => typeof x === 'number' && Number.isFinite(x))) return null;
  return value as number[];
}
export function encryptDescriptor(descriptor: number[]) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(descriptor), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
export function decryptDescriptor(data: Buffer): number[] {
  if (data.length < 29) throw new Error('Face ID дерегі бүлінген.');
  const iv = data.subarray(0, 12), tag = data.subarray(12, 28), body = data.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')) as number[];
}
export function euclideanDistance(a: number[], b: number[]) {
  return Math.sqrt(a.reduce((sum, value, index) => sum + (value - b[index]) ** 2, 0));
}

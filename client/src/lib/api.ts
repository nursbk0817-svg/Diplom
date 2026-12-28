const API = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000/api' : '/api');
export function token() { return localStorage.getItem('qamqor_token'); }
export function saveSession(value: string) { localStorage.setItem('qamqor_token', value); }
export function clearSession() { localStorage.removeItem('qamqor_token'); }
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...init.headers } });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Сервер қатесі.');
  return data as T;
}

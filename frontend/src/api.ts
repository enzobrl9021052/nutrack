import { tokenStore } from './tokenStore';

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;

let cachedToken: string | null = null;

export function setInMemoryToken(token: string | null) {
  cachedToken = token;
}

async function authHeader(): Promise<Record<string, string>> {
  const token = cachedToken || (await tokenStore.get());
  if (token && !cachedToken) cachedToken = token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req(path: string, options: RequestInit = {}, auth = true) {
  const url = `${BASE}/api${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as any || {}),
  };
  if (auth) Object.assign(headers, await authHeader());
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const t = await res.text();
    throw new ApiError(res.status, `API ${res.status}: ${t}`);
  }
  return res.json();
}

export type Targets = {
  bmr: number; tdee: number;
  target_kcal: number; target_protein: number; target_carbs: number; target_fat: number;
};
export type Meal = {
  id: string; name: string; kcal: number; protein: number; carbs: number; fat: number;
  date: string; source: string; created_at: string;
};
export type Profile = {
  user_id: string;
  sex: 'male' | 'female';
  age: number; height_cm: number; weight_kg: number;
  activity_level: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  goal: 'lose' | 'maintain' | 'gain';
};

export const api = {
  exchangeSession: (session_id: string) =>
    req('/auth/session', { method: 'POST', body: JSON.stringify({ session_id }) }, false),
  appleAuth: (data: { identity_token: string; email?: string | null; full_name?: string | null }) =>
    req('/auth/apple', { method: 'POST', body: JSON.stringify(data) }, false),
  getMe: () => req('/auth/me'),
  logout: () => req('/auth/logout', { method: 'POST' }),
  deleteAccount: () => req('/account', { method: 'DELETE' }),
  getProfile: () => req('/profile'),
  updateProfile: (data: Partial<Profile>) =>
    req('/profile', { method: 'PUT', body: JSON.stringify(data) }),
  getSummary: (date?: string) => req(`/summary${date ? `?date=${date}` : ''}`),
  listMeals: (date?: string) => req(`/meals${date ? `?date=${date}` : ''}`),
  addMeal: (data: any) => req('/meals', { method: 'POST', body: JSON.stringify(data) }),
  deleteMeal: (id: string) => req(`/meals/${id}`, { method: 'DELETE' }),
  getCalendar: (start: string, end: string) => req(`/calendar?start=${start}&end=${end}`),
  analyzePhoto: (image_base64: string) =>
    req('/photo/analyze', { method: 'POST', body: JSON.stringify({ image_base64 }) }),
};

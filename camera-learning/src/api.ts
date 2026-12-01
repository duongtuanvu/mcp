import type { Difficulty, GameMode, ParentUser, Profile, ProfileFields, Progress } from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  init: RequestInit = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/' + path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...init,
    });
  } catch {
    // status 0 = the request never reached the server (offline, DNS, aborted).
    throw new ApiError('Không có kết nối mạng, hãy thử lại.', 0);
  }
  let result: Record<string, unknown> = {};
  try {
    result = await response.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!response.ok)
    throw new ApiError(
      typeof result.error === 'string' ? result.error : 'Kết nối thất bại (' + response.status + ')',
      response.status
    );
  return result as T;
}

/** Minutes east of UTC, so the server can bucket results by the family's local day. */
export const tzOffsetMinutes = () => -new Date().getTimezoneOffset();

type RawProfile = Omit<Partial<Profile>, 'autoLevel'> & { id: string; autoLevel?: boolean | number };

function normalizeProfile(p: RawProfile): Profile {
  return {
    id: p.id,
    name: p.name || '',
    grade: Number(p.grade) || 3,
    difficulty: p.difficulty || 'medium',
    subject: Number(p.subject) || 0,
    gender: p.gender === 'girl' ? 'girl' : 'boy',
    avatar: Number.isInteger(p.avatar) ? (p.avatar as number) : -1,
    dailyLimitMin: Number(p.dailyLimitMin) || 0,
    breakEveryMin: p.breakEveryMin === undefined ? 15 : Number(p.breakEveryMin) || 0,
    autoLevel: p.autoLevel === undefined ? true : Boolean(p.autoLevel),
    created_at: p.created_at,
  };
}

export interface ResultPayload {
  profileId: string;
  playId: string;
  mode: GameMode;
  subject: number;
  difficulty?: Difficulty;
  correct: number;
  asked: number;
  mistakes: number;
  coins: number;
  moves: number;
  durationMs: number;
}

export const account = {
  me: () => api<{ user: ParentUser }>('me'),
  login: (email: string, password: string) =>
    api<{ user: ParentUser }>('auth/login', 'POST', { email, password }),
  register: (email: string, password: string) =>
    api<{ user: ParentUser; recoveryCode: string }>('auth/register', 'POST', { email, password }),
  recover: (email: string, recoveryCode: string, newPassword: string) =>
    api<{ ok: boolean; recoveryCode: string }>('auth/recover', 'POST', {
      email,
      recoveryCode,
      newPassword,
    }),
  logout: () => api<{ ok: boolean }>('auth/logout', 'POST', {}),
  changePassword: (currentPassword: string, newPassword: string) =>
    api<{ ok: boolean }>('auth/change-password', 'POST', { currentPassword, newPassword }),
  deleteAccount: (password: string) =>
    api<{ ok: boolean }>('auth/delete-account', 'POST', { password }),
  profiles: async () => {
    const d = await api<{ profiles: RawProfile[] }>('profiles');
    return { profiles: d.profiles.map(normalizeProfile) };
  },
  addProfile: async (fields: ProfileFields) => {
    const d = await api<{ profile: RawProfile }>('profiles', 'POST', fields);
    return { profile: normalizeProfile(d.profile) };
  },
  updateProfile: (id: string, fields: ProfileFields) =>
    api<{ profile: Profile }>('profiles/' + id, 'PUT', fields),
  removeProfile: (id: string) => api<{ ok: boolean }>('profiles/' + id, 'DELETE', {}),
  progress: (profileId: string) =>
    api<Progress>(
      'progress?profileId=' + encodeURIComponent(profileId) + '&tz=' + tzOffsetMinutes()
    ),
  saveResult: (d: ResultPayload) => api<{ ok: boolean }>('results', 'POST', d),
  loadState: (profileId: string) =>
    api<{ data: Record<string, unknown> | null; updatedAt: number; playedTodayMs: number }>(
      'state?profileId=' + encodeURIComponent(profileId) + '&tz=' + tzOffsetMinutes()
    ),
  saveState: (profileId: string, data: unknown, keepalive = false) =>
    api<{ ok: boolean; updatedAt: number }>('state', 'PUT', { profileId, data }, { keepalive }),
};

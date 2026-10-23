// База Supabase через REST (PostgREST) с секретным ключом. Только на сервере.

export interface UserRow {
  tg_id: number;
  username: string | null;
  first_name: string | null;
  created_at: string;
  last_seen: string;
  can_write: boolean;
  digest: boolean;
  demo_alerts: boolean;
  xp: number;
  lessons: number;
  equity: number | null;
  academy: boolean | null;
  uid: string | null;
  uid_status: 'none' | 'pending' | 'approved' | 'rejected';
  bonus_at: string | null;
}

export interface UidRequestRow {
  id: number;
  tg_id: number;
  uid: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  decided_at: string | null;
}

export interface ReminderRow {
  id: number;
  tg_id: number;
  event_id: string;
  title: string;
  at: string;
  sent: boolean;
}

interface Opts {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  prefer?: string;
}

// db('users?tg_id=eq.1') → строки; ошибки базы превращаются в исключение.
export async function db<T = unknown>(path: string, { method = 'GET', body, prefer }: Opts = {}): Promise<T> {
  const key = process.env.SUPABASE_SECRET_KEY!;
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`db ${method} ${path.split('?')[0]}: ${r.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

// Создаёт пользователя или обновляет переданные поля, остальное не трогает.
export async function upsertUser(fields: Partial<UserRow> & { tg_id: number }): Promise<UserRow> {
  const rows = await db<UserRow[]>('users?on_conflict=tg_id', {
    method: 'POST',
    body: fields,
    prefer: 'resolution=merge-duplicates,return=representation',
  });
  return rows[0];
}

export const inList = (ids: (number | string)[]) => `in.(${ids.join(',')})`;

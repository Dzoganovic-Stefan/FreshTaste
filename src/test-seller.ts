import type { SupabaseClient } from '@supabase/supabase-js';

type Res = { data?: unknown; error?: { message: string; code?: string } | null; status?: number };

export type Call = {
  table: string;
  op: string;
  payload?: unknown;
  filters: [string, unknown][];
  single?: boolean;
};

/**
 * Fake Supabase client for the seller code: records every table call and storage call, and
 * answers from `results['<table>.<op>']` (op = select | insert | update | delete).
 */
export function sellerClient(
  results: Record<string, Res | ((call: Call) => Res | Promise<Res>)> = {},
  storage: {
    uploadError?: { message: string };
    listSize?: number | null; // size the "stored" file reports; null = list fails
    removeError?: boolean;
  } = {},
) {
  const calls: Call[] = [];
  const uploads: { path: string; body: ArrayBuffer; options: Record<string, unknown> }[] = [];
  const removed: string[][] = [];

  const from = (table: string) => {
    const call: Call = { table, op: 'select', filters: [] };
    const b = {
      select: () => b,
      insert: (p: unknown) => ((call.op = 'insert'), (call.payload = p), b),
      update: (p: unknown) => ((call.op = 'update'), (call.payload = p), b),
      delete: () => ((call.op = 'delete'), b),
      eq: (k: string, v: unknown) => (call.filters.push([k, v]), b),
      order: () => b,
      returns: () => b,
      single: () => ((call.single = true), b),
      maybeSingle: () => ((call.single = true), b),
      then: (ok: (v: Res) => unknown, fail?: (e: unknown) => unknown) => {
        calls.push(call);
        const r = results[`${table}.${call.op}`];
        const res = typeof r === 'function' ? r(call) : r;
        // a list query with no answer set up reads as an empty list, a single-row one as "nothing"
        const empty = call.op === 'select' && !call.single ? [] : null;
        // an answer may be a promise: a test can hold a request open to see what the screen does meanwhile
        return Promise.resolve(res)
          .then((r) => ({ data: empty, error: null, ...r }))
          .then(ok, fail);
      },
    };
    return b;
  };

  const bucket = {
    upload: jest.fn(async (path: string, body: ArrayBuffer, options: Record<string, unknown>) => {
      if (storage.uploadError) return { data: null, error: storage.uploadError };
      uploads.push({ path, body, options });
      return { data: { path }, error: null };
    }),
    list: jest.fn(async (_dir: string, opts: { search: string }) => {
      if (storage.listSize === null) throw new Error('list failed');
      const up = uploads.find((u) => u.path.endsWith(opts.search));
      const size = storage.listSize ?? up?.body.byteLength;
      return { data: up ? [{ name: opts.search, metadata: { size } }] : [], error: null };
    }),
    remove: jest.fn(async (paths: string[]) => {
      removed.push(paths);
      return { data: null, error: storage.removeError ? { message: 'nope' } : null };
    }),
    getPublicUrl: (path: string) => ({
      data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/farm-images/${path}` },
    }),
  };
  const client = { from, storage: { from: jest.fn(() => bucket) } } as unknown as SupabaseClient;
  return { client, calls, uploads, removed, bucket };
}

export const publicUrl = (path: string) =>
  `https://x.supabase.co/storage/v1/object/public/farm-images/${path}`;

/** The server answered "no" (HTTP 4xx): it did not do the write. */
export const refused = (code = '42501', status = 403): Res => ({
  error: { message: 'refused', code },
  status,
});
/** No answer at all: the connection dropped (supabase-js reports status 0 and an empty code). */
export const lost: Res = { error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
/** The server answered with an error of its own (5xx): it may or may not have done the write. */
export const serverError = (status = 503): Res => ({ error: { message: 'unavailable' }, status });

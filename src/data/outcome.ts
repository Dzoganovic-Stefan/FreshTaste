/**
 * What a write to the database tells us, as far as we can know.
 *
 * - `ok`: the server answered and did it.
 * - `rejected`: the server answered with a client error (4xx, except 408 "timeout"): it did NOT do it,
 *   so anything we prepared for it (a freshly uploaded picture) can be thrown away.
 * - `unknown`: no answer (network down, status 0), a gateway or server error (5xx), a timeout, or a
 *   thrown error. The write may have gone through anyway: read the row again before deciding.
 *
 * supabase-js reports a lost connection as `{ error, status: 0 }`, and a real refusal with the HTTP
 * status of the answer.
 */
export type WriteOutcome = 'ok' | 'rejected' | 'unknown';

type Result = { error: unknown; status?: number };

export function writeOutcome(res: Result): WriteOutcome {
  if (!res.error) return 'ok';
  const s = res.status;
  return typeof s === 'number' && s >= 400 && s < 500 && s !== 408 ? 'rejected' : 'unknown';
}

/** Runs a request; a thrown error becomes the same "no answer" result a lost connection gives. */
export async function send<T extends Result>(run: () => PromiseLike<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    return {
      data: null,
      error: { message: e instanceof Error ? e.message : 'request failed' },
      status: 0,
    } as unknown as T;
  }
}

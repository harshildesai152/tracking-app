export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

export interface ProviderContext {
  fetch: FetchLike;
  /** Identifies the app to services that ask for it (OpenFreeMap, Nominatim, Overpass). */
  userAgent: string;
  signal?: AbortSignal;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly provider?: string,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export async function getJson<T>(ctx: ProviderContext, provider: string, url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<T> {
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await ctx.fetch(url, { ...init, headers: { 'User-Agent': ctx.userAgent, ...init.headers }, signal: ctx.signal });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    throw new ProviderError(`${provider} could not be reached. Check your connection.`, undefined, provider);
  }
  if (!res.ok) {
    let detail = '';
    try {
      const body = (await res.json()) as { error?: { message?: string } | string; message?: string };
      detail = typeof body.error === 'string' ? body.error : (body.error?.message ?? body.message ?? '');
    } catch {
      // Body was not JSON.
    }
    const hint = res.status === 401 || res.status === 403 ? ' Check the API key in Settings.' : res.status === 429 ? ' Too many requests; try again in a minute.' : '';
    throw new ProviderError(`${provider} returned an error (${res.status}).${detail ? ` ${detail}` : ''}${hint}`, res.status, provider);
  }
  return (await res.json()) as T;
}

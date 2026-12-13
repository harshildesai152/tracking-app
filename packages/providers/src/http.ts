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
    /** 'not-json' when the service answered with something other than data, such as a web page. */
    readonly kind?: 'not-json',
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
    // A busy free service is not the person's fault and the code means nothing to them.
    if (res.status === 429) throw new ProviderError(`${provider} is busy right now. Try again in a minute.`, 429, provider);
    const hint = res.status === 401 || res.status === 403 ? ' Check the API key in Settings.' : '';
    throw new ProviderError(`${provider} returned an error (${res.status}).${detail ? ` ${detail}` : ''}${hint}`, res.status, provider);
  }
  try {
    return (await res.json()) as T;
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    // A busy or blocking server sometimes answers with a web page instead of data. The raw parser
    // message ("Unexpected character: <") means nothing to the person, so say what happened.
    throw new ProviderError(`${provider} sent back a web page instead of data. Try again in a minute.`, res.status, provider, 'not-json');
  }
}

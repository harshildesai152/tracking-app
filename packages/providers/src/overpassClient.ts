import { getJson, ProviderError, type ProviderContext } from './http';

/**
 * Public Overpass servers, tried in this order. The main overpass-api.de server asks apps to keep
 * use low and allows only a few requests at a time per address (it answers 429 when they are all
 * busy), so the app asks private.coffee's public server first, which lists no rate limit, and
 * falls back to the main server only when that one cannot answer.
 * See https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
 */
export const OVERPASS_ENDPOINTS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'] as const;

/** How long an answer is reused for the same query. OpenStreetMap places change slowly. */
const CACHE_MS = 60 * 60_000;
const CACHE_MAX = 80;
/** After a "busy" answer, a server is left alone for this long. */
const BUSY_MS = 30_000;
/** The Overpass manual says a dropped request may be sent again after about 15 seconds. */
const RETRY_WAIT_MS = 15_000;

const cache = new Map<string, { at: number; data: unknown }>();
const inFlight = new Map<string, Promise<unknown>>();
const busyUntil = new Map<string, number>();
let queue: Promise<unknown> = Promise.resolve();
let sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let now = () => Date.now();

export const BUSY_MESSAGE = 'The free OpenStreetMap server is busy right now. Try again in a minute.';

export const NO_ANSWER_MESSAGE = "The free OpenStreetMap servers couldn't answer just now. Try again in a minute.";

/**
 * A server that answered with a web page instead of data, or with a server-side error, could not
 * run the query just now. The main server also answers 406 with a web page when it turns an app away.
 * The other server may still answer, so these are treated like "busy" rather than as the final answer.
 */
const isBadAnswer = (e: unknown) => e instanceof ProviderError && (e.kind === 'not-json' || e.status === 406 || e.status === 500 || e.status === 502);
const isBusy = (e: unknown) => e instanceof ProviderError && (e.status === 429 || e.status === 503 || e.status === 504);
const isUnreachable = (e: unknown) => e instanceof ProviderError && e.status === undefined;

async function ask<T>(ctx: ProviderContext, provider: string, query: string): Promise<T> {
  let lastError: unknown = null;
  let badAnswer = false;
  // First every server that is not resting after a "busy" answer; if none could answer because they
  // were busy, wait as the Overpass manual asks (about 15 seconds) and try each server once more.
  for (let round = 0; round < 2; round++) {
    const ready = round === 0 ? OVERPASS_ENDPOINTS.filter((u) => (busyUntil.get(u) ?? 0) <= now()) : [...OVERPASS_ENDPOINTS];
    for (const url of ready) {
      try {
        return await getJson<T>(ctx, provider, url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(query)}`,
        });
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') throw e;
        lastError = e;
        if (isBusy(e)) busyUntil.set(url, now() + BUSY_MS);
        else if (isBadAnswer(e)) {
          badAnswer = true;
          busyUntil.set(url, now() + BUSY_MS);
        } else if (!isUnreachable(e)) throw e;
      }
    }
    if (round === 0) {
      if (lastError && !isBusy(lastError)) break;
      await sleep(RETRY_WAIT_MS);
    }
  }
  if (isBusy(lastError) || !lastError) throw new ProviderError(BUSY_MESSAGE, 429, provider);
  if (badAnswer || isBadAnswer(lastError)) throw new ProviderError(NO_ANSWER_MESSAGE, undefined, provider);
  throw lastError;
}

/**
 * Runs an Overpass query politely: one request at a time from the whole app, the same query is
 * answered from memory for an hour, two screens asking the same thing share one request, and a
 * busy server is retried once after a wait or swapped for the other public server.
 */
export function overpassQuery<T>(ctx: ProviderContext, provider: string, query: string): Promise<T> {
  const hit = cache.get(query);
  if (hit && now() - hit.at < CACHE_MS) return Promise.resolve(hit.data as T);
  const running = inFlight.get(query);
  if (running) return running as Promise<T>;
  const p = queue
    .catch(() => {})
    .then(() => ask<T>(ctx, provider, query))
    .then((data) => {
      cache.set(query, { at: now(), data });
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
      return data;
    })
    .finally(() => inFlight.delete(query));
  queue = p;
  inFlight.set(query, p);
  return p;
}

/** For tests: clears the cache and server state and swaps the clock and the wait. */
export function resetOverpassClient(options: { sleep?: (ms: number) => Promise<void>; now?: () => number } = {}) {
  cache.clear();
  inFlight.clear();
  busyUntil.clear();
  queue = Promise.resolve();
  if (options.sleep) sleep = options.sleep;
  if (options.now) now = options.now;
}

/** The sign-in moves to encrypted storage without signing anyone out. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const plain = new Map<string, string>();
const secure = new Map<string, string>();
let secureBroken = false;
vi.mock('expo-sqlite/kv-store', () => ({
  default: {
    getItem: async (k: string) => plain.get(k) ?? null,
    setItem: async (k: string, v: string) => void plain.set(k, v),
    removeItem: async (k: string) => void plain.delete(k),
  },
}));
vi.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => {
    if (secureBroken) throw new Error('keystore');
    if (!/^[\w.-]+$/.test(k)) throw new Error('bad key');
    return secure.get(k) ?? null;
  },
  setItemAsync: async (k: string, v: string) => {
    if (secureBroken) throw new Error('keystore');
    if (!/^[\w.-]+$/.test(k)) throw new Error('bad key');
    secure.set(k, v);
  },
  deleteItemAsync: async (k: string) => void secure.delete(k),
}));

const KEY = 'firebase:authUser:AIzaKey:[DEFAULT]';

beforeEach(() => {
  plain.clear();
  secure.clear();
  secureBroken = false;
  vi.resetModules();
});

describe('sign-in storage', () => {
  it('moves a sign-in saved by an older build into encrypted storage', async () => {
    plain.set(KEY, '{"uid":"u1"}');
    const { authStorage } = await import('../authStorage');
    expect(await authStorage.getItem(KEY)).toBe('{"uid":"u1"}');
    expect(plain.has(KEY)).toBe(false);
    expect([...secure.values()]).toEqual(['{"uid":"u1"}']);
    expect(await authStorage.getItem(KEY)).toBe('{"uid":"u1"}');
  });

  it('saves new sign-ins encrypted and signs out cleanly', async () => {
    const { authStorage } = await import('../authStorage');
    await authStorage.setItem(KEY, 'v');
    expect(plain.has(KEY)).toBe(false);
    expect(await authStorage.getItem(KEY)).toBe('v');
    await authStorage.removeItem(KEY);
    expect(await authStorage.getItem(KEY)).toBeNull();
  });

  it('falls back to the old storage on a phone where encrypted storage fails', async () => {
    secureBroken = true;
    plain.set(KEY, 'old');
    const { authStorage } = await import('../authStorage');
    expect(await authStorage.getItem(KEY)).toBe('old');
    await authStorage.setItem(KEY, 'new');
    expect(await authStorage.getItem(KEY)).toBe('new');
  });
});

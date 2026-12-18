import { describe, expect, it } from 'vitest';
import {
  SEND_RULES,
  SIGNIN_MAX_WAIT_MS,
  cleanEmail,
  emailKey,
  emptyAuthLimits,
  parseAuthLimits,
  passwordProblem,
  recordSend,
  recordSignInFail,
  recordSignInOk,
  sendWait,
  signInWait,
  waitWords,
} from '../src/authLimits';

const T0 = 1_800_000_000_000;

describe('sign-in tries', () => {
  it('lets four wrong passwords through, then makes the person wait after the fifth', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 4; i++) l = recordSignInFail(l, 'a@b.co', T0 + i);
    expect(signInWait(l, 'a@b.co', T0 + 5)).toBe(0);
    l = recordSignInFail(l, 'a@b.co', T0 + 10);
    expect(signInWait(l, 'A@B.co ', T0 + 10)).toBe(30_000);
    expect(signInWait(l, 'a@b.co', T0 + 30_010)).toBe(0);
  });

  it('doubles the wait for every further wrong try, up to 15 minutes', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 6; i++) l = recordSignInFail(l, 'a@b.co', T0 + i);
    expect(signInWait(l, 'a@b.co', T0 + 5)).toBe(60_000);
    for (let i = 6; i < 20; i++) l = recordSignInFail(l, 'a@b.co', T0 + i);
    expect(signInWait(l, 'a@b.co', T0 + 19)).toBe(SIGNIN_MAX_WAIT_MS);
  });

  it('stops guessing across many emails on one phone', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 10; i++) l = recordSignInFail(l, `p${i}@b.co`, T0 + i);
    expect(signInWait(l, 'someone-new@b.co', T0 + 10)).toBeGreaterThan(0);
  });

  it('clears the tries after the right password', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 5; i++) l = recordSignInFail(l, 'a@b.co', T0 + i);
    l = recordSignInOk(l, 'a@b.co');
    expect(signInWait(l, 'a@b.co', T0 + 6)).toBe(0);
  });

  it('forgets old wrong tries after an hour', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 4; i++) l = recordSignInFail(l, 'a@b.co', T0 + i);
    l = recordSignInFail(l, 'a@b.co', T0 + 2 * 3_600_000);
    expect(signInWait(l, 'a@b.co', T0 + 2 * 3_600_000)).toBe(0);
  });

  it('keeps no email address in the saved state', () => {
    const l = recordSignInFail(emptyAuthLimits(), 'secret.person@mail.com', T0);
    expect(JSON.stringify(l)).not.toContain('secret');
    expect(Object.keys(l.emails)).toEqual([emailKey('secret.person@mail.com')]);
  });

  it('survives being saved and read back, and ignores junk', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 5; i++) l = recordSignInFail(l, 'a@b.co', T0 + i);
    const back = parseAuthLimits(JSON.parse(JSON.stringify(l)));
    expect(signInWait(back, 'a@b.co', T0 + 5)).toBeGreaterThan(0);
    expect(parseAuthLimits('nonsense')).toEqual(emptyAuthLimits());
    expect(parseAuthLimits({ emails: { 'bad key!': { n: 3, at: 1, until: 2 } }, phone: { n: -1 } })).toEqual(emptyAuthLimits());
  });
});

describe('emailed links and new accounts', () => {
  it('sends a confirmation link at most once a minute', () => {
    let l = recordSend(emptyAuthLimits(), 'verify', SEND_RULES.verify, T0);
    expect(sendWait(l, 'verify', SEND_RULES.verify, T0 + 10_000)).toBe(50_000);
    expect(sendWait(l, 'verify', SEND_RULES.verify, T0 + 60_000)).toBe(0);
    l = recordSend(l, 'verify', SEND_RULES.verify, T0 + 60_000);
    expect(sendWait(l, 'verify', SEND_RULES.verify, T0 + 61_000)).toBe(59_000);
  });

  it('allows five links an hour', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 5; i++) l = recordSend(l, 'reset', SEND_RULES.reset, T0 + i * 61_000);
    const at = T0 + 5 * 61_000;
    expect(sendWait(l, 'reset', SEND_RULES.reset, at)).toBe(T0 + 3_600_000 - at);
  });

  it('allows three new accounts an hour on one phone', () => {
    let l = emptyAuthLimits();
    for (let i = 0; i < 3; i++) l = recordSend(l, 'signup', SEND_RULES.signup, T0 + i);
    expect(sendWait(l, 'signup', SEND_RULES.signup, T0 + 3)).toBeGreaterThan(0);
    expect(sendWait(l, 'signup', SEND_RULES.signup, T0 + 3_600_001)).toBe(0);
  });
});

describe('input checks', () => {
  it('cleans emails and rejects odd ones', () => {
    expect(cleanEmail('  Rider@Mail.COM ')).toBe('rider@mail.com');
    expect(cleanEmail('no-at-sign')).toBeNull();
    expect(cleanEmail('two@@mail.com')).toBeNull();
    expect(cleanEmail('a b@mail.com')).toBeNull();
    expect(cleanEmail(`${'x'.repeat(115)}@m.com`)).toBeNull();
    expect(cleanEmail('a@b.co\u0000')).toBeNull();
  });

  it('asks for 8 characters with a letter and a number', () => {
    expect(passwordProblem('abc12')).toMatch(/8 characters/);
    expect(passwordProblem('abcdefgh')).toMatch(/letter and one number/);
    expect(passwordProblem('12345678')).toMatch(/letter and one number/);
    expect(passwordProblem('ride2work')).toBeNull();
    expect(passwordProblem('a1'.repeat(70))).toMatch(/at most/);
  });

  it('says waits in plain words', () => {
    expect(waitWords(30_000)).toBe('30 seconds');
    expect(waitWords(61_000)).toBe('2 minutes');
    expect(waitWords(60_000)).toBe('1 minute');
  });
});

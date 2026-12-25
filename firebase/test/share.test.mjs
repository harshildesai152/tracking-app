// Timeline sharing (build 82): email invites, friends, and locked timelines in a short-lived box.
// Run with the emulator like rules.test.mjs.
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';

const TS = firebase.database.ServerValue.TIMESTAMP;
const DAY = 86_400_000;
const PUB = 'A'.repeat(43) + '=';
const N = 'B'.repeat(32);
let env;

const person = (uid, { verified = true, provider = 'password' } = {}) =>
  env.authenticatedContext(uid, { email: `${uid}.x@example.com`, email_verified: verified, firebase: { sign_in_provider: provider } }).database();
const anon = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).database();
const key = (uid) => `${uid},x@example,com`;
const seed = (data) => env.withSecurityRulesDisabled((c) => c.database().ref().update(data));
const invite = (d, from, to) => d.ref(`shareInvites/${key(to)}/${from}`).set({ name: from, email: `${from}.x@example.com`, pub: PUB, at: TS });
const accept = (d, me, from) =>
  d.ref().update({
    [`shareFriends/${me}/${from}`]: { name: from, email: `${from}.x@example.com`, pub: PUB, at: TS },
    [`shareFriends/${from}/${me}`]: { name: me, email: `${me}.x@example.com`, pub: PUB, at: TS },
    [`shareInvites/${key(me)}/${from}`]: null,
  });
const send = (d, from, to, id = 'abcdefghijklmnopqrst') => d.ref(`shareBox/${to}/${id}`).set({ from, at: TS, expiresAt: Date.now() + 6 * DAY, n: N, c: 'locked' });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tracking',
    database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 },
  });
});
beforeEach(async () => {
  await env.clearDatabase();
});
after(async () => {
  await env.cleanup();
});

describe('invites', () => {
  it('lets a confirmed email account invite, and only the invited email read it', async () => {
    await assertSucceeds(invite(person('alice'), 'alice', 'bob'));
    await assertSucceeds(person('bob').ref(`shareInvites/${key('bob')}`).get());
    await assertFails(person('carol').ref(`shareInvites/${key('bob')}`).get());
    await assertFails(person('carol').ref('shareInvites').get());
  });

  it('refuses guests, unconfirmed emails, invites in someone else\x27s name and to yourself', async () => {
    await assertFails(anon('ghost').ref(`shareInvites/${key('bob')}/ghost`).set({ name: 'g', email: 'g@x.com', pub: PUB, at: TS }));
    await assertFails(invite(person('alice', { verified: false }), 'alice', 'bob'));
    await assertFails(person('alice').ref(`shareInvites/${key('bob')}/carol`).set({ name: 'c', email: 'carol.x@example.com', pub: PUB, at: TS }));
    await assertFails(person('alice').ref(`shareInvites/${key('bob')}/alice`).set({ name: 'a', email: 'someone@else.com', pub: PUB, at: TS }));
    await assertFails(invite(person('alice'), 'alice', 'alice'));
  });

  it('refuses invites when login is required and the account is not approved', async () => {
    await seed({ 'config/loginRequired': true, 'users/alice': { email: 'alice.x@example.com', status: 'pending', verified: true, createdAt: 1 } });
    await assertFails(invite(person('alice'), 'alice', 'bob'));
    await seed({ 'users/alice/status': 'approved' });
    await assertSucceeds(invite(person('alice'), 'alice', 'bob'));
  });
});

describe('friends', () => {
  it('becomes friends only by accepting an invite', async () => {
    await assertFails(accept(person('bob'), 'bob', 'alice'));
    await invite(person('alice'), 'alice', 'bob');
    await assertFails(accept(person('carol'), 'carol', 'alice'));
    await assertSucceeds(accept(person('bob'), 'bob', 'alice'));
    await assertSucceeds(person('alice').ref('shareFriends/alice').get());
    await assertFails(person('carol').ref('shareFriends/alice').get());
  });

  it('cannot add yourself to someone\x27s friends without their invite', async () => {
    await assertFails(person('mallory').ref('shareFriends/alice/mallory').set({ name: 'm', email: 'mallory.x@example.com', pub: PUB, at: TS }));
  });

  it('lets either friend end the friendship', async () => {
    await invite(person('alice'), 'alice', 'bob');
    await accept(person('bob'), 'bob', 'alice');
    await assertSucceeds(person('alice').ref('shareFriends/alice/bob').remove());
    await assertSucceeds(person('alice').ref('shareFriends/bob/alice').remove());
  });
});

describe('shared timelines', () => {
  it('only friends both ways can send, and only the friend can read', async () => {
    await assertFails(send(person('alice'), 'alice', 'bob'));
    await invite(person('alice'), 'alice', 'bob');
    await accept(person('bob'), 'bob', 'alice');
    await assertSucceeds(send(person('alice'), 'alice', 'bob'));
    await assertSucceeds(person('bob').ref('shareBox/bob').get());
    await assertFails(person('alice').ref('shareBox/bob').get());
    await assertFails(person('carol').ref('shareBox/bob').get());
    await assertFails(send(person('carol'), 'carol', 'bob', 'zzzzzzzzzzzzzzzzzzzz'));
  });

  it('refuses a timeline in someone else\x27s name, one that lives longer than 7 days, or a changed one', async () => {
    await invite(person('alice'), 'alice', 'bob');
    await accept(person('bob'), 'bob', 'alice');
    await assertFails(person('alice').ref('shareBox/bob/abcdefghijklmnopqrst').set({ from: 'carol', at: TS, expiresAt: Date.now() + DAY, n: N, c: 'x' }));
    await assertFails(person('alice').ref('shareBox/bob/abcdefghijklmnopqrst').set({ from: 'alice', at: TS, expiresAt: Date.now() + 8 * DAY, n: N, c: 'x' }));
    await send(person('alice'), 'alice', 'bob');
    await assertFails(person('alice').ref('shareBox/bob/abcdefghijklmnopqrst/c').set('swapped'));
  });

  it('lets the friend or the sender delete it, and no one else', async () => {
    await invite(person('alice'), 'alice', 'bob');
    await accept(person('bob'), 'bob', 'alice');
    await send(person('alice'), 'alice', 'bob', 'aaaaaaaaaaaaaaaaaaaa');
    await send(person('alice'), 'alice', 'bob', 'bbbbbbbbbbbbbbbbbbbb');
    await assertFails(person('carol').ref('shareBox/bob/aaaaaaaaaaaaaaaaaaaa').remove());
    await assertSucceeds(person('bob').ref('shareBox/bob/aaaaaaaaaaaaaaaaaaaa').remove());
    await assertSucceeds(person('alice').ref('shareBox/bob/bbbbbbbbbbbbbbbbbbbb').remove());
  });
});

describe('group ride invites', () => {
  const gi = (d, from, to, extra = {}) => d.ref(`groupInvites/${to}/${from}`).set({ code: 'K7QM4TZP', name: from, at: TS, expiresAt: Date.now() + DAY - 60_000, ...extra });

  it('only friends both ways can invite, and only the friend can read', async () => {
    await assertFails(gi(person('alice'), 'alice', 'bob'));
    await invite(person('alice'), 'alice', 'bob');
    await accept(person('bob'), 'bob', 'alice');
    await assertSucceeds(gi(person('alice'), 'alice', 'bob'));
    await assertSucceeds(person('bob').ref('groupInvites/bob').get());
    await assertFails(person('carol').ref('groupInvites/bob').get());
    await assertFails(gi(person('carol'), 'carol', 'bob'));
    await assertFails(gi(anon('ghost'), 'ghost', 'bob'));
  });

  it('refuses a bad code, a wrong sender, a long life or extra fields', async () => {
    await invite(person('alice'), 'alice', 'bob');
    await accept(person('bob'), 'bob', 'alice');
    await assertFails(gi(person('alice'), 'alice', 'bob', { code: 'http://x' }));
    await assertFails(person('alice').ref('groupInvites/bob/carol').set({ code: 'K7QM4TZP', name: 'c', at: TS, expiresAt: Date.now() + DAY / 2 }));
    await assertFails(gi(person('alice'), 'alice', 'bob', { expiresAt: Date.now() + 2 * DAY }));
    await assertFails(gi(person('alice'), 'alice', 'bob', { link: 'x' }));
  });

  it('lets the friend or the sender delete it, and no one else', async () => {
    await invite(person('alice'), 'alice', 'bob');
    await accept(person('bob'), 'bob', 'alice');
    await gi(person('alice'), 'alice', 'bob');
    await assertFails(person('carol').ref('groupInvites/bob/alice').remove());
    await assertSucceeds(person('bob').ref('groupInvites/bob/alice').remove());
    await gi(person('alice'), 'alice', 'bob');
    await assertSucceeds(person('alice').ref('groupInvites/bob/alice').remove());
  });
});

describe('notification tokens', () => {
  it('only you can save your token, and nobody can read it', async () => {
    await assertSucceeds(person('alice').ref('pushTokens/alice').set({ t: 'tok', at: TS }));
    await assertFails(person('bob').ref('pushTokens/alice').set({ t: 'tok', at: TS }));
    await assertFails(person('alice').ref('pushTokens/alice').get());
    await assertFails(person('bob').ref('pushTokens').get());
    await assertFails(person('alice').ref('pushTokens/alice').set({ t: 'tok', at: TS, x: 1 }));
    await assertFails(person('alice').ref('pushLog/alice').set({ at: 1 }));
  });
});

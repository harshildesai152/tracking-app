// Login and approval: who may use group rides once the leader turns on "login required".
// Run with the emulator like rules.test.mjs.
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';

const TS = firebase.database.ServerValue.TIMESTAMP;
const CODE = 'K7QM4TZP';
const HOUR = 3600_000;
let env;

const person = (uid, { verified = true, provider = 'password' } = {}) =>
  env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: verified, firebase: { sign_in_provider: provider } }).database();
const anon = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).database();
// The way build 67 and newer start a group: the group plus a record that it is yours.
const makeGroup = (d, uid, code = CODE) =>
  d.ref().update({
    [`groups/${code}/meta`]: { owner: uid, createdAt: TS, expiresAt: Date.now() + 23 * HOUR, locked: false },
    [`groups/${code}/slots/0`]: uid,
    [`groups/${code}/members/${uid}`]: { name: 'Owner', slot: '0', role: 'rider', joinedAt: TS },
    [`owners/${uid}`]: { code, expiresAt: Date.now() + 23 * HOUR },
  });
// The way build 66 and older start a group, with no record.
const makeOldGroup = (d, uid) =>
  d.ref(`groups/${CODE}`).update({
    meta: { owner: uid, createdAt: TS, expiresAt: Date.now() + 23 * HOUR, locked: false },
    'slots/0': uid,
    [`members/${uid}`]: { name: 'Owner', slot: '0', role: 'rider', joinedAt: TS },
  });
const signUp = (d, uid, extra = {}) => d.ref(`users/${uid}`).set({ email: `${uid}@example.com`, name: 'Pat', status: 'pending', verified: true, createdAt: TS, lastSeen: TS, build: 66, ...extra });
const seed = (data) => env.withSecurityRulesDisabled((c) => c.database().ref().update(data));

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tracking',
    database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 },
  });
});
beforeEach(async () => {
  await env.clearDatabase();
  await seed({ 'admins/boss': true });
});
after(async () => env.cleanup());

describe('before login is required', () => {
  it('anyone signed in can still make a group, as today', async () => {
    await assertSucceeds(makeOldGroup(anon('stranger'), 'stranger'));
  });
  it('new builds can make a group too', async () => {
    await assertSucceeds(makeGroup(anon('stranger'), 'stranger'));
  });
  it('everyone can read the login switch, signed in or not', async () => {
    await assertSucceeds(env.unauthenticatedContext().database().ref('config/loginRequired').get());
  });
});

describe('signing up', () => {
  it('creates your own record as pending', async () => {
    await assertSucceeds(signUp(person('pat'), 'pat'));
  });
  it('cannot sign yourself up as approved', async () => {
    await assertFails(signUp(person('pat'), 'pat', { status: 'approved' }));
  });
  it('cannot use another email than your account', async () => {
    await assertFails(signUp(person('pat'), 'pat', { email: 'boss@example.com' }));
  });
  it('cannot claim a confirmed email you have not confirmed', async () => {
    await assertFails(signUp(person('pat', { verified: false }), 'pat', { verified: true }));
    await assertSucceeds(signUp(person('pat', { verified: false }), 'pat', { verified: false }));
  });
  it('an anonymous account cannot make a user record', async () => {
    await assertFails(anon('ghost').ref('users/ghost').set({ email: 'x@example.com', status: 'pending', verified: false, createdAt: TS }));
  });
  it('cannot write someone else', async () => {
    await assertFails(signUp(person('pat'), 'sam'));
  });
  it('cannot approve yourself later', async () => {
    await signUp(person('pat'), 'pat');
    await assertFails(person('pat').ref('users/pat/status').set('approved'));
  });
  it('can update your own last seen and build', async () => {
    await signUp(person('pat'), 'pat');
    await assertSucceeds(person('pat').ref('users/pat').update({ lastSeen: TS, build: 67 }));
  });
  it('can read your own record but not the list', async () => {
    await signUp(person('pat'), 'pat');
    await assertSucceeds(person('pat').ref('users/pat').get());
    await assertFails(person('pat').ref('users').get());
  });
});

describe('the admin', () => {
  it('can read the list and approve or block', async () => {
    await signUp(person('pat'), 'pat');
    await assertSucceeds(person('boss').ref('users').get());
    await assertSucceeds(person('boss').ref('users/pat').update({ status: 'approved', decidedAt: Date.now() }));
    await assertSucceeds(person('boss').ref('users/pat').update({ status: 'blocked', decidedAt: Date.now() }));
  });
  it('is the only one who can turn on login required', async () => {
    await assertFails(person('pat').ref('config/loginRequired').set(true));
    await assertSucceeds(person('boss').ref('config/loginRequired').set(true));
  });
  it('cannot be added from the app', async () => {
    await assertFails(person('pat').ref('admins/pat').set(true));
  });
});

describe('once login is required', () => {
  beforeEach(async () => seed({ 'config/loginRequired': true }));
  it('a stranger with the app is refused', async () => {
    await assertFails(makeGroup(anon('stranger'), 'stranger'));
  });
  it('a pending user is refused', async () => {
    await signUp(person('pat'), 'pat');
    await assertFails(makeGroup(person('pat'), 'pat'));
  });
  it('an approved user with a confirmed email can ride', async () => {
    await seed({ 'users/pat': { email: 'pat@example.com', status: 'approved', verified: true, createdAt: 1 } });
    await assertSucceeds(makeGroup(person('pat'), 'pat'));
  });
  it('an approved user whose email is not confirmed is refused', async () => {
    await seed({ 'users/pat': { email: 'pat@example.com', status: 'approved', verified: false, createdAt: 1 } });
    await assertFails(makeGroup(person('pat', { verified: false }), 'pat'));
  });
  it('a blocked user is cut off from a group they were in', async () => {
    await seed({ 'users/pat': { email: 'pat@example.com', status: 'approved', verified: true, createdAt: 1 } });
    await makeGroup(person('pat'), 'pat');
    await assertSucceeds(person('pat').ref(`groups/${CODE}/live/pat`).set({ s: 1, la: 23, lo: 72, t: Date.now(), by: 'pat', at: TS }));
    await seed({ 'users/pat/status': 'blocked' });
    await assertFails(person('pat').ref(`groups/${CODE}/live/pat`).set({ s: 2, la: 23, lo: 72, t: Date.now(), by: 'pat', at: TS }));
    await assertFails(person('pat').ref(`groups/${CODE}/meta`).get());
  });
  it('the admin can ride without a user record', async () => {
    await assertSucceeds(makeGroup(person('boss'), 'boss'));
  });
});

describe('limits', () => {
  const CODE2 = 'M3N8PQRS';
  beforeEach(async () => seed({ 'config/loginRequired': true, 'users/pat': { email: 'pat@example.com', status: 'approved', verified: true, createdAt: 1 } }));

  it('once login is required, a new group must be recorded as yours', async () => {
    await assertFails(makeOldGroup(person('pat'), 'pat'));
    await assertSucceeds(makeGroup(person('pat'), 'pat', CODE));
  });
  it('you cannot start a second group while your first is still open', async () => {
    await makeGroup(person('pat'), 'pat', CODE);
    await assertFails(makeGroup(person('pat'), 'pat', CODE2));
  });
  it('after ending your group you can start a new one', async () => {
    await makeGroup(person('pat'), 'pat', CODE);
    await assertSucceeds(person('pat').ref().update({ [`groups/${CODE}`]: null, [`owners/pat`]: null }));
    await assertSucceeds(makeGroup(person('pat'), 'pat', CODE2));
  });
  it('an expired group does not count', async () => {
    await seed({ 'owners/pat': { code: CODE, expiresAt: Date.now() - 1000 }, [`groups/${CODE}/meta`]: { owner: 'pat', createdAt: 1, expiresAt: Date.now() - 1000, locked: false } });
    await assertSucceeds(makeGroup(person('pat'), 'pat', CODE2));
  });
  it('you cannot clear the record while your group is open', async () => {
    await makeGroup(person('pat'), 'pat', CODE);
    await assertFails(person('pat').ref('owners/pat').remove());
  });
  it('nobody else can touch your record', async () => {
    await seed({ 'users/sam': { email: 'sam@example.com', status: 'approved', verified: true, createdAt: 1 } });
    await assertFails(person('sam').ref('owners/pat').set({ code: CODE, expiresAt: Date.now() + HOUR }));
    await assertFails(person('sam').ref('owners/pat').get());
  });
  it('positions from one rider are at least a second apart', async () => {
    await makeGroup(person('pat'), 'pat', CODE);
    const live = (s) => person('pat').ref(`groups/${CODE}/live/pat`).set({ s, la: 23, lo: 72, t: Date.now(), by: 'pat', at: TS });
    await assertSucceeds(live(1));
    await assertFails(live(2));
    await seed({ [`groups/${CODE}/live/pat/at`]: Date.now() - 1500 });
    await assertSucceeds(live(3));
  });
});

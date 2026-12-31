// Run with: cd firebase && npm install && npm test   (needs Java for the emulator)
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';

const TS = firebase.database.ServerValue.TIMESTAMP;
const CODE = 'K7QM4TZP';
const HOUR = 3600_000;
let env;

const db = (uid) => (uid ? env.authenticatedContext(uid).database() : env.unauthenticatedContext().database());
const g = (uid, path = '') => db(uid).ref(`groups/${CODE}${path ? '/' + path : ''}`);

function create(uid, extra = {}) {
  return g(uid).update({
    meta: { owner: uid, createdAt: TS, expiresAt: Date.now() + 23 * HOUR, locked: false, ...extra },
    'slots/0': uid,
    [`members/${uid}`]: { name: 'Owner', slot: '0', role: 'rider', joinedAt: TS },
  });
}
function join(uid, slot, role = 'rider') {
  return g(uid).update({
    [`slots/${slot}`]: uid,
    [`members/${uid}`]: { name: 'Rider ' + slot, slot: String(slot), role, joinedAt: TS },
  });
}
const live = (by, s, extra = {}) => ({ s, la: 23.02, lo: 72.57, t: Date.now(), by, at: TS, ...extra });
// Positions for one rider are at least a second apart, so tests move the last one back in time.
const backdate = (uid) => env.withSecurityRulesDisabled((c) => c.database().ref(`groups/${CODE}/live/${uid}/at`).set(Date.now() - 2000));

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tracking',
    database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 },
  });
});
beforeEach(async () => env.clearDatabase());
after(async () => env.cleanup());

describe('making a group', () => {
  it('lets a signed-in rider make a group', async () => {
    await assertSucceeds(create('alice'));
  });
  it('needs sign-in', async () => {
    await assertFails(g(null).update({ meta: { owner: 'x', createdAt: TS, expiresAt: Date.now() + HOUR, locked: false } }));
  });
  it('refuses a code already in use', async () => {
    await create('alice');
    await assertFails(create('mallory'));
  });
  it('allows a lasting group (build 103) but not one past 10 years', async () => {
    await assertFails(create('alice', { expiresAt: Date.now() + 3651 * 24 * HOUR }));
  });
  it('allows a group that lasts longer than a day', async () => {
    await assertSucceeds(create('alice', { expiresAt: Date.now() + 30 * 24 * HOUR }));
  });
  it('refuses a badly formed code', async () => {
    await assertFails(db('alice').ref('groups/abc').update({
      meta: { owner: 'alice', createdAt: TS, expiresAt: Date.now() + HOUR, locked: false },
      'slots/0': 'alice',
      'members/alice': { name: 'A', slot: '0', role: 'rider', joinedAt: TS },
    }));
  });
  it('does not allow listing groups', async () => {
    await create('alice');
    await assertFails(db('alice').ref('groups').get());
    await assertFails(db('alice').ref().get());
  });
});

describe('joining', () => {
  beforeEach(async () => create('alice'));
  it('anyone with the code can see if it is open, but not who is in it', async () => {
    await assertSucceeds(g('bob', 'meta').get());
    await assertSucceeds(g('bob', 'slots').get());
    await assertFails(g('bob', 'members').get());
    await assertFails(g('bob', 'live').get());
    await assertFails(g('bob', 'trail').get());
  });
  it('lets a rider join a free place', async () => {
    await assertSucceeds(join('bob', 1));
    await assertSucceeds(g('bob', 'members').get());
  });
  it('refuses a place someone has', async () => {
    await assertFails(join('bob', 0));
  });
  it('refuses taking two places', async () => {
    await assertFails(g('bob').update({
      'slots/1': 'bob',
      'slots/2': 'bob',
      'members/bob': { name: 'B', slot: '1', role: 'rider', joinedAt: TS },
    }));
  });
  it('refuses writing another person as a member', async () => {
    await assertFails(g('bob').update({
      'slots/1': 'carol',
      'members/carol': { name: 'C', slot: '1', role: 'rider', joinedAt: TS },
    }));
  });
  it('stops at 8 members', async () => {
    for (let i = 1; i < 8; i++) await assertSucceeds(join('r' + i, i));
    await assertFails(join('r8', 8));
    await assertFails(join('r8', 7));
  });
  it('refuses joining a locked group', async () => {
    await assertSucceeds(g('alice', 'meta/locked').set(true));
    await assertFails(join('bob', 1));
  });
  it('only the leader can lock it', async () => {
    await join('bob', 1);
    await assertFails(g('bob', 'meta/locked').set(true));
  });
  it('refuses joining an expired group', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.database().ref(`groups/${CODE}/meta/expiresAt`).set(Date.now() - 1000);
    });
    await assertFails(join('bob', 1));
  });
});

describe('positions', () => {
  beforeEach(async () => {
    await create('alice');
    await join('bob', 1);
    await join('vera', 2, 'viewer');
  });
  it('a rider writes their own position, and it only moves forward', async () => {
    await assertSucceeds(g('bob', 'live/bob').set(live('bob', 10)));
    await backdate('bob');
    await assertSucceeds(g('bob', 'live/bob').set(live('bob', 11)));
    await backdate('bob');
    await assertFails(g('bob', 'live/bob').set(live('bob', 11)));
    await assertFails(g('bob', 'live/bob').set(live('bob', 5)));
  });
  it('a rider can mark their position paused, and nothing else goes in that field', async () => {
    await assertSucceeds(g('bob', 'live/bob').set({ ...live('bob', 10), pa: 1 }));
    await backdate('bob');
    await assertFails(g('bob', 'live/bob').set({ ...live('bob', 11), pa: 'yes' }));
  });
  it('members can read positions', async () => {
    await g('bob', 'live/bob').set(live('bob', 10));
    await assertSucceeds(g('alice', 'live').get());
    await assertSucceeds(g('vera', 'live').get());
  });
  it('a rider can pass on another member position heard nearby', async () => {
    await g('bob', 'live/bob').set(live('bob', 10));
    await backdate('bob');
    await assertSucceeds(g('alice', 'live/bob').set(live('alice', 12)));
    await backdate('bob');
    await assertFails(g('alice', 'live/bob').set(live('bob', 13))); // must say who sent it
  });
  it('a viewer cannot send positions', async () => {
    await assertFails(g('vera', 'live/vera').set(live('vera', 1)));
  });
  it('an outsider cannot send positions', async () => {
    await assertFails(g('mallory', 'live/mallory').set(live('mallory', 1)));
    await assertFails(g('mallory', 'live/bob').set(live('mallory', 99)));
  });
  it('refuses odd values and extra fields', async () => {
    await assertFails(g('bob', 'live/bob').set(live('bob', 1, { la: 95 })));
    await assertFails(g('bob', 'live/bob').set(live('bob', 1, { name: 'x' })));
    await assertFails(g('bob', 'live/bob').set({ ...live('bob', 1), at: 5 }));
  });
  it('trail points are added once and never changed', async () => {
    await assertSucceeds(g('bob', 'trail/bob/100').set({ la: 1, lo: 2, t: 3 }));
    await assertFails(g('bob', 'trail/bob/100').set({ la: 1, lo: 2, t: 4 }));
    await assertFails(g('bob', 'trail/bob/abc').set({ la: 1, lo: 2, t: 4 }));
    await assertFails(g('mallory', 'trail/bob/101').set({ la: 1, lo: 2, t: 4 }));
  });
  it('presence is your own', async () => {
    await assertSucceeds(g('bob', 'presence/bob').set({ online: true, at: TS }));
    await assertFails(g('bob', 'presence/alice').set({ online: true, at: TS }));
    await assertFails(g('mallory', 'presence/mallory').set({ online: true, at: TS }));
  });
  it('refuses positions after the group expired', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.database().ref(`groups/${CODE}/meta/expiresAt`).set(Date.now() - 1000);
    });
    await assertFails(g('bob', 'live/bob').set(live('bob', 50)));
  });
});

describe('leaving and ending', () => {
  beforeEach(async () => {
    await create('alice');
    await join('bob', 1);
    await g('bob', 'live/bob').set(live('bob', 10));
    await g('bob', 'trail/bob/10').set({ la: 1, lo: 2, t: 3 });
    await g('bob', 'presence/bob').set({ online: true, at: TS });
  });
  it('a rider deletes their own data and leaves', async () => {
    await assertSucceeds(g('bob').update({ 'live/bob': null, 'trail/bob': null, 'presence/bob': null }));
    await assertSucceeds(g('bob').update({ 'members/bob': null, 'slots/1': null }));
  });
  it('a viewer who never sent anything can leave in the same way', async () => {
    await join('vera', 2, 'viewer');
    await assertSucceeds(g('vera').update({ 'live/vera': null, 'trail/vera': null, 'presence/vera': null }));
    await assertSucceeds(g('vera').update({ 'members/vera': null, 'slots/2': null }));
  });
  it('the leader can remove a rider who never sent anything', async () => {
    await join('carl', 3);
    await assertSucceeds(g('alice').update({ 'live/carl': null, 'trail/carl': null, 'members/carl': null, 'slots/3': null }));
  });
  it('a rider cannot delete someone else', async () => {
    await assertFails(g('bob', 'members/alice').remove());
    await assertFails(g('bob', 'live/alice').remove());
  });
  it('the leader can remove a rider', async () => {
    await assertSucceeds(g('alice').update({ 'live/bob': null, 'trail/bob': null, 'members/bob': null, 'slots/1': null }));
  });
  it('only the leader ends a group early', async () => {
    await assertFails(g('bob').remove());
    await assertSucceeds(g('alice').remove());
  });
  it('anyone signed in can delete an expired group', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.database().ref(`groups/${CODE}/meta/expiresAt`).set(Date.now() - 1000);
    });
    await assertSucceeds(g('bob').remove());
  });
});

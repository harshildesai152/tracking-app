/**
 * The live group ride on this phone: which group it is in, who is in it, and
 * everyone's newest position. Screens read it with useGroupRide().
 *
 * It does nothing until the rider starts or joins a group, so solo recording
 * and every other part of the app work exactly as before.
 */
import { applyPosition, removeRider, type GroupLink, type GroupPosition, type GroupState } from '@tracking/core';
import type { AppSettings } from '@tracking/db';
import { getRepos } from './db';
import * as online from './groupOnline';

export type ActiveGroup = NonNullable<AppSettings['groupActive']>;

/** Why the phone is no longer in a group it was in. */
export type GroupGone = 'ended' | 'removed' | 'expired' | null;

export interface GroupRideState {
  active: ActiveGroup | null;
  meta: online.GroupMeta | null;
  members: online.GroupMember[];
  presence: Readonly<Record<string, boolean>>;
  riders: GroupState;
  /** Firebase connection on this phone. */
  connected: boolean;
  gone: GroupGone;
  /** Short message for the last thing that went wrong, or null. */
  error: string | null;
}

const EMPTY: GroupRideState = {
  active: null,
  meta: null,
  members: [],
  presence: {},
  riders: {},
  connected: false,
  gone: null,
  error: null,
};

type Listener = () => void;

export function groupErrorText(e: unknown): string {
  const code = e instanceof online.GroupOnlineError ? e.code : 'unknown';
  switch (code) {
    case 'not_set_up':
      return 'Group rides are not set up in this version of the app.';
    case 'offline':
      return 'No internet connection. Try again when you have signal.';
    case 'not_found':
      return 'No group has this code. Check the code and try again.';
    case 'locked':
      return 'The leader has closed this group to new riders.';
    case 'expired':
      return 'This group has ended.';
    case 'full':
      return 'This group already has 8 members.';
    case 'denied':
      return "The group server didn't allow this. Its database rules are probably older than this app: paste the newest rules in the Firebase console and tap Publish.";
    default:
      return 'Something went wrong. Try again.';
  }
}

class GroupRide {
  private state: GroupRideState = EMPTY;
  private listeners = new Set<Listener>();
  private stopListening: (() => void) | null = null;
  private membersLoaded = false;
  private restored = false;
  /** True while this phone is leaving or ending on purpose, so its own changes are not read as being removed. */
  private exiting = false;
  private clearing = false;

  get snapshot(): GroupRideState {
    return this.state;
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  private set(patch: Partial<GroupRideState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  /** Whether this build can use group rides at all. */
  get available(): boolean {
    return online.isOnlineAvailable();
  }

  get myId(): string | null {
    return this.state.active?.uid ?? null;
  }

  /** Called once when the app opens: picks the group back up and tidies old ones. */
  async restore(): Promise<void> {
    if (this.restored) return;
    this.restored = true;
    try {
      const repos = await getRepos();
      const s = await repos.settings.getAll();
      if (s.groupActive && s.groupRides && this.available) {
        this.set({ active: s.groupActive });
        this.listen(s.groupActive);
      }
      if (s.groupKnown.length && this.available) void this.tidy(s.groupKnown, s.groupActive?.code ?? null);
    } catch {
      // Nothing to pick up.
    }
  }

  private async saveActive(active: ActiveGroup | null) {
    const repos = await getRepos();
    await repos.settings.set('groupActive', active);
    if (active) {
      const s = await repos.settings.getAll();
      if (!s.groupKnown.includes(active.code)) await repos.settings.set('groupKnown', [...s.groupKnown, active.code].slice(-20));
    }
  }

  /** Deletes expired groups this phone was in. */
  private async tidy(codes: string[], keep: string | null) {
    const left: string[] = [];
    for (const code of codes) {
      if (code === keep) {
        left.push(code);
        continue;
      }
      const done = await online.deleteIfExpired(code);
      if (!done) left.push(code);
    }
    try {
      const repos = await getRepos();
      await repos.settings.set('groupKnown', left);
    } catch {
      // Try again next time.
    }
  }

  async start(name: string): Promise<void> {
    this.set({ error: null, gone: null });
    const j = await online.createGroup(name);
    await this.enter({ ...j, joinedAt: Date.now() });
  }

  async join(code: string, name: string, role: 'rider' | 'viewer'): Promise<void> {
    this.set({ error: null, gone: null });
    const j = await online.joinGroup(code, name, role);
    await this.enter({ ...j, joinedAt: Date.now() });
  }

  private async enter(active: ActiveGroup) {
    await this.saveActive(active);
    this.set({ ...EMPTY, active });
    this.listen(active);
  }

  private listen(active: ActiveGroup) {
    this.stopListening?.();
    this.membersLoaded = false;
    void online.markPresence(active.code).catch(() => {});
    this.stopListening = online.listenGroup(active.code, {
      connected: (c) => {
        this.set({ connected: c });
        // The server marks us offline when the connection drops; say we are back.
        if (c && this.state.active) void online.markPresence(this.state.active.code).catch(() => {});
      },
      meta: (meta) => {
        if (!this.state.active || this.exiting) return;
        if (!meta) {
          void this.clear('ended');
          return;
        }
        if (meta.expiresAt <= online.serverNow()) {
          void this.clear('expired');
          return;
        }
        this.set({ meta });
      },
      members: (members) => {
        const me = this.state.active?.uid;
        if (this.membersLoaded && me && !members.some((m) => m.uid === me)) {
          void this.lostMembership();
          return;
        }
        if (me && members.some((m) => m.uid === me)) this.membersLoaded = true;
        // Drop riders who left.
        let riders = this.state.riders;
        for (const id of Object.keys(riders)) if (!members.some((m) => m.uid === id)) riders = removeRider(riders, id);
        this.set({ members, riders });
      },
      presence: (uid, on) => {
        if (this.state.presence[uid] === on) return;
        this.set({ presence: { ...this.state.presence, [uid]: on } });
      },
      live: (p) => this.take(p, 'online'),
      trail: (p) => this.take(p, 'online'),
      removed: (uid) => {
        if (uid in this.state.riders) this.set({ riders: removeRider(this.state.riders, uid) });
      },
      error: (e) => this.set({ error: groupErrorText(e) }),
    });
  }

  /** Called with every position that moved a rider forward, from either link. */
  onAdvance: ((p: GroupPosition, via: GroupLink) => void) | null = null;

  /** Takes in a position from either link. True when it is the rider's newest. */
  take(p: GroupPosition, via: GroupLink): boolean {
    if (!this.state.active) return false;
    const r = applyPosition(this.state.riders, p, via, Date.now());
    if (r.changed) this.set({ riders: r.state });
    if (r.advanced) this.onAdvance?.(p, via);
    return r.advanced;
  }

  /**
   * This phone is no longer in the member list. That happens when the leader
   * removes it, and also when the whole group is deleted, so look at the group
   * itself to tell the rider the right reason.
   */
  private async lostMembership() {
    const a = this.state.active;
    if (!a || this.exiting) return;
    // Build 103: a member list read while offline or half loaded can miss this phone. Only leave
    // when the server itself says this rider is no longer in the group.
    try {
      if (await online.isMember(a.code, a.uid)) return;
    } catch {
      return;
    }
    let gone: GroupGone = 'removed';
    try {
      const meta = await online.fetchMeta(a.code);
      if (!meta) gone = 'ended';
      else if (meta.expiresAt <= online.serverNow()) gone = 'expired';
    } catch {
      // Keep "removed".
    }
    if (this.exiting || this.state.active?.code !== a.code) return;
    await this.clear(gone);
  }

  private async clear(gone: GroupGone) {
    if (this.clearing) return;
    this.clearing = true;
    this.stopListening?.();
    this.stopListening = null;
    try {
      await this.saveActive(null);
    } catch {
      // The next start overwrites it.
    }
    this.set({ ...EMPTY, gone });
    this.clearing = false;
    this.exiting = false;
  }

  /** Leaves the group and deletes this rider's positions from it. */
  async leave(): Promise<void> {
    const a = this.state.active;
    if (!a) return;
    this.exiting = true;
    try {
      await online.leaveGroup(a.code);
    } finally {
      await this.clear(null);
    }
  }

  /** The leader ends the ride for everyone and deletes the whole group. */
  async end(): Promise<void> {
    const a = this.state.active;
    if (!a) return;
    this.exiting = true;
    try {
      await online.endGroup(a.code);
    } catch (e) {
      this.exiting = false;
      throw e;
    }
    await this.clear(null);
  }

  async remove(uid: string): Promise<void> {
    const a = this.state.active;
    if (!a?.owner || uid === a.uid) return;
    await online.removeMember(a.code, uid);
  }

  async setLocked(locked: boolean): Promise<void> {
    const a = this.state.active;
    if (!a?.owner) return;
    await online.setLocked(a.code, locked);
  }

  /** Forget why the last group went away (after the message was seen). */
  dismissGone() {
    if (this.state.gone) this.set({ gone: null });
  }
}

export const groupRide = new GroupRide();

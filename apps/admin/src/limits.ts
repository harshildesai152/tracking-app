/** Limits on sign-in tries and emailed links in the Admin app, saved on the phone. Same rules as Tracking App. */
import {
  parseAuthLimits,
  recordSend,
  recordSignInFail,
  recordSignInOk,
  sendWait,
  signInWait,
  waitWords,
  type AuthLimits,
  type SendRule,
} from '@tracking/core';
import Storage from 'expo-sqlite/kv-store';
import * as FirebaseAuth from 'firebase/auth';

const KEY = 'admin.limits';

function read(): AuthLimits {
  try {
    return parseAuthLimits(JSON.parse(Storage.getItemSync(KEY) ?? 'null'));
  } catch {
    return parseAuthLimits(null);
  }
}

function save(l: AuthLimits) {
  try {
    Storage.setItemSync(KEY, JSON.stringify(l));
  } catch {
    // Firebase's own limits still apply
  }
}

/** An error whose message is shown as it is. */
function waitError(text: string): Error {
  const e = new Error(`wait:${text}`);
  (e as { code?: string }).code = `wait:${text}`;
  return e;
}

/** Throws when this kind of send comes too soon; otherwise notes it. */
export function adminSendWait(kind: string, rule: SendRule) {
  const now = Date.now();
  const l = read();
  const w = sendWait(l, kind, rule, now);
  if (w > 0) throw waitError(`Please wait ${waitWords(w)} before trying again.`);
  save(recordSend(l, kind, rule, now));
}

const BAD = ['invalid-credential', 'wrong-password', 'user-not-found', 'user-disabled', 'too-many-requests'];

/** Signs in, making the person wait after too many wrong passwords. */
export async function adminSignIn(auth: FirebaseAuth.Auth, email: string, password: string) {
  const tooSoon = () => {
    const w = signInWait(read(), email, Date.now());
    return w > 0 ? `Too many tries. Try again in ${waitWords(w)}.` : null;
  };
  const before = tooSoon();
  if (before) throw waitError(before);
  try {
    await FirebaseAuth.signInWithEmailAndPassword(auth, email, password);
  } catch (e) {
    const code = String((e as { code?: string })?.code ?? '');
    if (BAD.some((c) => code.includes(c))) {
      save(recordSignInFail(read(), email, Date.now()));
      const after = tooSoon();
      if (after) throw waitError(after);
    }
    throw e;
  }
  save(recordSignInOk(read(), email));
}

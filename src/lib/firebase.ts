import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  deleteUser,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGooglePopup(): Promise<{
  user: User;
  idToken: string;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const idToken = await result.user.getIdToken();
  return { user: result.user, idToken };
}

export async function tryFirebaseEmailSignup(
  email: string,
  password: string
): Promise<{ idToken: string; emailVerified: boolean } | null> {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Non-fatal if verification email is throttled
    }
    const idToken = await cred.user.getIdToken();
    return { idToken, emailVerified: cred.user.emailVerified };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    // If email/password provider isn't enabled in Firebase Console yet, return null so server-backed auth handles it seamlessly.
    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/configuration-not-found' ||
      code === 'auth/admin-restricted-operation'
    ) {
      return null;
    }
    throw err;
  }
}

export async function tryFirebaseEmailLogin(
  email: string,
  password: string
): Promise<{ idToken: string; emailVerified: boolean } | null> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const idToken = await cred.user.getIdToken();
    return { idToken, emailVerified: cred.user.emailVerified };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/configuration-not-found' ||
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-credential'
    ) {
      return null;
    }
    throw err;
  }
}

export async function tryFirebasePasswordReset(email: string): Promise<boolean> {
  try {
    await sendPasswordResetEmail(auth, email);
    return true;
  } catch {
    return false;
  }
}

export async function signOutFirebase(): Promise<void> {
  if (auth.currentUser) {
    await signOut(auth);
  }
}

export async function deleteCurrentFirebaseUser(): Promise<void> {
  if (auth.currentUser) {
    try {
      await deleteUser(auth.currentUser);
    } catch {
      await signOut(auth);
    }
  }
}

export async function getActiveFirebaseIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export function onFirebaseAuthChanged(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

export { onAuthStateChanged };
export type { User };

import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  limit,
  deleteDoc,
  onSnapshot
} from 'firebase/firestore';
import config from '../../firebase-applet-config.json' with { type: 'json' };
import {
  User,
  VirtualCard,
  CryptoActivationDeposit,
  Tier3VerificationRequest,
  Transaction,
  SupportTicket,
  UserNotification,
  AdminAlert
} from '../types.js';

// Helper to safely get config values across Vite client and Node server
const getEnvVal = (key: string): string => {
  try {
    // @ts-ignore
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
      // @ts-ignore
      return import.meta.env[key];
    }
  } catch (e) {}
  if (typeof process !== 'undefined' && process.env) {
    if (process.env[key]) return process.env[key]!;
    if (process.env[`VITE_${key}`]) return process.env[`VITE_${key}`]!;
  }
  return '';
};

// Firebase Config using imported config or environment fallbacks
const firebaseConfig = {
  apiKey: getEnvVal('VITE_FIREBASE_API_KEY') || getEnvVal('FIREBASE_API_KEY') || config.apiKey,
  authDomain: getEnvVal('VITE_FIREBASE_AUTH_DOMAIN') || getEnvVal('FIREBASE_AUTH_DOMAIN') || config.authDomain,
  projectId: getEnvVal('VITE_FIREBASE_PROJECT_ID') || getEnvVal('FIREBASE_PROJECT_ID') || config.projectId,
  storageBucket: getEnvVal('VITE_FIREBASE_STORAGE_BUCKET') || getEnvVal('FIREBASE_STORAGE_BUCKET') || config.storageBucket,
  messagingSenderId: getEnvVal('VITE_FIREBASE_MESSAGING_SENDER_ID') || getEnvVal('FIREBASE_MESSAGING_SENDER_ID') || config.messagingSenderId,
  appId: getEnvVal('VITE_FIREBASE_APP_ID') || getEnvVal('FIREBASE_APP_ID') || config.appId,
  databaseId: getEnvVal('VITE_FIREBASE_DATABASE_ID') || getEnvVal('FIREBASE_DATABASE_ID') || config.firestoreDatabaseId
};

// Initialize Firebase App & Firestore
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const db = getFirestore(app, firebaseConfig.databaseId);

export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.databaseId}/data?openUpgradeDialog=true`;

let firestoreReadQuotaBlockedUntil = 0;
const quotaListeners = new Set<(exceeded: boolean) => void>();

export function isFirestoreQuotaExceeded(): boolean {
  return Date.now() < firestoreReadQuotaBlockedUntil;
}

export function subscribeFirestoreQuotaStatus(callback: (exceeded: boolean) => void): () => void {
  quotaListeners.add(callback);
  if (isFirestoreQuotaExceeded()) {
    callback(true);
  }
  return () => {
    quotaListeners.delete(callback);
  };
}

function markFirestoreHealthy(): void {
  if (firestoreReadQuotaBlockedUntil > 0) {
    firestoreReadQuotaBlockedUntil = 0;
    quotaListeners.forEach(cb => cb(false));
  }
}

function handleFirestoreReadError(context: string, err: any): void {
  const code = err?.code || '';
  const msg = String(err?.message || err || '');
  if (code === 'resource-exhausted' || msg.toLowerCase().includes('quota exceeded')) {
    const alreadyBlocked = isFirestoreQuotaExceeded();
    firestoreReadQuotaBlockedUntil = Date.now() + 60_000;
    if (!alreadyBlocked) {
      console.error(
        `[Firestore Quota Exceeded] ${context}: ${msg}. Monitor or upgrade database at: ${FIRESTORE_UPGRADE_URL}`
      );
      quotaListeners.forEach(cb => cb(true));
    }
    return;
  }
  console.warn(`${context}:`, err);
}

/**
 * Recursively strips undefined fields from objects/arrays to prevent Firestore serialization errors
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === undefined || data === null) {
    return data;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof data === 'object' && !(data instanceof Date)) {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeForFirestore(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

/**
 * Save or update user persistently in Firestore
 */
export async function syncUserToFirestore(user: User, password?: string, options?: { throwOnError?: boolean }): Promise<boolean> {
  if (!user || !user.email) return false;
  try {
    const cleanEmail = user.email.trim().toLowerCase();
    const resolvedFullName = (user.fullName || (user as any).name || 'SVB Client').trim();
    const payload = sanitizeForFirestore({
      ...user,
      fullName: resolvedFullName,
      email: cleanEmail,
      updatedAt: user.updatedAt || new Date().toISOString(),
      ...(password ? { password } : {})
    });

    const writes: Promise<any>[] = [];
    if (user.id) {
      writes.push(setDoc(doc(db, 'users', user.id), payload, { merge: true }));
    }
    writes.push(setDoc(doc(db, 'users_by_email', cleanEmail), payload, { merge: true }));
    if (user.accountNumber) {
      const cleanAcc = user.accountNumber.replace(/[^0-9]/g, '');
      writes.push(setDoc(doc(db, 'users_by_account', user.accountNumber), payload, { merge: true }));
      if (cleanAcc && cleanAcc !== user.accountNumber) {
        writes.push(setDoc(doc(db, 'users_by_account', cleanAcc), payload, { merge: true }));
      }
    }
    await Promise.all(writes);
    return true;
  } catch (err) {
    console.warn('Firestore user sync warning:', err);
    if (options?.throwOnError) {
      throw err;
    }
    return false;
  }
}

/**
 * Get user by email or account number or ID from Firestore
 */
export async function getUserFromFirestore(
  identifier: string,
  options?: { allowFullScan?: boolean }
): Promise<User | null> {
  if (!identifier || isFirestoreQuotaExceeded()) return null;
  const raw = identifier.trim().toLowerCase();
  const cleanId = raw.replace(/^token-+/, '');
  const cleanNum = cleanId.replace(/[^0-9]/g, '');

  try {
    // 1. Check direct doc lookups (1 read each, short-circuit on first hit)
    const byIdSnap = await getDoc(doc(db, 'users', identifier));
    markFirestoreHealthy();
    if (byIdSnap.exists()) return byIdSnap.data() as User;

    if (cleanId !== identifier) {
      const byCleanIdSnap = await getDoc(doc(db, 'users', cleanId));
      if (byCleanIdSnap.exists()) return byCleanIdSnap.data() as User;
    }

    if (raw.includes('@')) {
      const byEmailSnap = await getDoc(doc(db, 'users_by_email', raw));
      if (byEmailSnap.exists()) return byEmailSnap.data() as User;
      if (cleanId !== raw) {
        const byCleanEmailSnap = await getDoc(doc(db, 'users_by_email', cleanId));
        if (byCleanEmailSnap.exists()) return byCleanEmailSnap.data() as User;
      }
    }

    if (cleanNum.length >= 6) {
      const byAccSnap = await getDoc(doc(db, 'users_by_account', identifier));
      if (byAccSnap.exists()) return byAccSnap.data() as User;

      if (cleanNum !== identifier) {
        const byCleanAccSnap = await getDoc(doc(db, 'users_by_account', cleanNum));
        if (byCleanAccSnap.exists()) return byCleanAccSnap.data() as User;
      }
    }

    // 2. Targeted collection query fallback (bounded with limit(1))
    const usersRef = collection(db, 'users');
    if (raw.includes('@')) {
      const snapEmail = await getDocs(query(usersRef, where('email', '==', raw), limit(1)));
      if (!snapEmail.empty) return snapEmail.docs[0].data() as User;
    }

    if (cleanNum.length >= 6) {
      const snapAcc = await getDocs(query(usersRef, where('accountNumber', '==', cleanNum), limit(1)));
      if (!snapAcc.empty) return snapAcc.docs[0].data() as User;
    }

    // 3. Full scan ONLY when explicitly requested (never on routine auth lookups)
    if (options?.allowFullScan) {
      const allUsers = await getAllUsersFromFirestore();
      const matched = allUsers.find(u => {
        if (!u) return false;
        const emailClean = (u.email || '').trim().toLowerCase();
        const accRaw = (u.accountNumber || '').trim().toLowerCase();
        const accClean = accRaw.replace(/[^0-9]/g, '');
        const uid = (u.id || '').trim().toLowerCase();

        return (
          emailClean === raw ||
          emailClean === cleanId ||
          accRaw === raw ||
          accRaw === cleanId ||
          (cleanNum.length > 0 && accClean === cleanNum) ||
          uid === raw ||
          uid === cleanId
        );
      });
      if (matched) return matched;
    }
  } catch (err) {
    handleFirestoreReadError('Firestore user fetch error', err);
  }

  return null;
}

/**
 * Get all users from Firestore (bounded)
 */
export async function getAllUsersFromFirestore(): Promise<User[]> {
  if (isFirestoreQuotaExceeded()) return [];
  const userMap = new Map<string, User>();

  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(300)));
    markFirestoreHealthy();
    snap.forEach((d) => {
      if (d.exists()) {
        const data = d.data() as User;
        if (data && data.email) {
          userMap.set(data.email.toLowerCase(), data);
        }
      }
    });
  } catch (err) {
    handleFirestoreReadError('Firestore getAllUsers main collection error', err);
  }

  if (userMap.size === 0 && !isFirestoreQuotaExceeded()) {
    try {
      const emailSnap = await getDocs(query(collection(db, 'users_by_email'), limit(300)));
      markFirestoreHealthy();
      emailSnap.forEach((d) => {
        if (d.exists()) {
          const data = d.data() as User;
          if (data && data.email && !userMap.has(data.email.toLowerCase())) {
            userMap.set(data.email.toLowerCase(), data);
          }
        }
      });
    } catch (err) {
      handleFirestoreReadError('Firestore getAllUsers email collection error', err);
    }
  }

  return Array.from(userMap.values());
}

/**
 * Sync Virtual Card to Firestore for permanent cross-session storage
 */
export async function syncVirtualCardToFirestore(card: VirtualCard): Promise<void> {
  if (!card || !card.id) return;
  try {
    const payload = sanitizeForFirestore({
      ...card,
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, 'virtual_cards', card.id), payload, { merge: true });
  } catch (err) {
    console.warn('Firestore virtual card sync error:', err);
  }
}

/**
 * Fetch Virtual Cards for a user from Firestore
 */
export async function getVirtualCardsFromFirestore(userId: string): Promise<VirtualCard[]> {
  if (!userId || isFirestoreQuotaExceeded()) return [];
  try {
    const q = query(collection(db, 'virtual_cards'), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    markFirestoreHealthy();
    const cards: VirtualCard[] = [];
    snap.forEach((d) => {
      if (d.exists()) cards.push(d.data() as VirtualCard);
    });
    return cards;
  } catch (err) {
    handleFirestoreReadError('Firestore getVirtualCards error', err);
    return [];
  }
}

/**
 * Sync Global Crypto Wallet Deposit Addresses to Firestore
 */
export async function syncCryptoAddressesToFirestore(
  addresses: { BTC?: string; USDT?: string },
  options?: { throwOnError?: boolean }
): Promise<boolean> {
  if (!addresses) return false;
  try {
    const updatePayload: Record<string, string> = {
      updatedAt: new Date().toISOString()
    };
    if (typeof addresses.BTC === 'string' && addresses.BTC.trim()) {
      updatePayload.BTC = addresses.BTC.trim();
    }
    if (typeof addresses.USDT === 'string' && addresses.USDT.trim()) {
      updatePayload.USDT = addresses.USDT.trim();
    }
    const payload = sanitizeForFirestore(updatePayload);
    await setDoc(doc(db, 'config', 'crypto_addresses'), payload, { merge: true });
    return true;
  } catch (err) {
    console.warn('Firestore crypto addresses sync error:', err);
    if (options?.throwOnError) {
      throw err;
    }
    return false;
  }
}

/**
 * Get Global Crypto Wallet Deposit Addresses from Firestore
 */
export async function getCryptoAddressesFromFirestore(): Promise<{ BTC: string; USDT: string } | null> {
  if (isFirestoreQuotaExceeded()) return null;
  const docRef = doc(db, 'config', 'crypto_addresses');
  try {
    const snap = await getDoc(docRef);
    markFirestoreHealthy();
    if (snap.exists()) {
      const data = snap.data();
      if (data && (data.BTC || data.USDT)) {
        return {
          BTC: (data.BTC || '').trim(),
          USDT: (data.USDT || '').trim()
        };
      }
    }
  } catch (err) {
    handleFirestoreReadError('Firestore getCryptoAddressesFromFirestore error', err);
  }
  return null;
}

/**
 * Subscribe to Live Global Crypto Wallet Deposit Addresses from Firestore
 */
export function subscribeCryptoAddressesFromFirestore(
  callback: (addresses: { BTC: string; USDT: string }) => void,
  onError?: (err: unknown) => void
): () => void {
  try {
    const unsub = onSnapshot(doc(db, 'config', 'crypto_addresses'), (snap) => {
      markFirestoreHealthy();
      if (snap.exists()) {
        const data = snap.data();
        if (data && (data.BTC || data.USDT)) {
          callback({
            BTC: (data.BTC || '').trim(),
            USDT: (data.USDT || '').trim()
          });
        }
      }
    }, (err) => {
      handleFirestoreReadError('Firestore subscribeCryptoAddresses error', err);
      if (onError) onError(err);
    });
    return unsub;
  } catch (err) {
    console.warn('Firestore subscribeCryptoAddresses catch error:', err);
    if (onError) onError(err);
    return () => {};
  }
}

/**
 * Sync Crypto Activation Deposit ($2,500 deposit for 4-digit code) to Firestore
 */
export async function syncCryptoDepositToFirestore(deposit: CryptoActivationDeposit): Promise<void> {
  if (!deposit || !deposit.id) return;
  try {
    const payload = sanitizeForFirestore({
      ...deposit,
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, 'crypto_activation_deposits', deposit.id), payload, { merge: true });
  } catch (err) {
    console.warn('Firestore crypto deposit sync error:', err);
  }
}

/**
 * Get all Crypto Activation Deposits from Firestore for admin queue
 */
export async function getAllCryptoDepositsFromFirestore(): Promise<CryptoActivationDeposit[]> {
  if (isFirestoreQuotaExceeded()) return [];
  try {
    const snap = await getDocs(query(collection(db, 'crypto_activation_deposits'), limit(150)));
    markFirestoreHealthy();
    const list: CryptoActivationDeposit[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as CryptoActivationDeposit);
    });
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreReadError('Firestore getAllCryptoDeposits error', err);
    return [];
  }
}

/**
 * Sync Tier 3 Verification Request ($5,000 upgrade deposit) to Firestore
 */
export async function syncVerificationToFirestore(verif: Tier3VerificationRequest): Promise<void> {
  if (!verif || !verif.id) return;
  try {
    let docUrl = verif.documentUrl || '';
    let slipUrl = verif.paymentSlipUrl || '';
    const combinedLength = docUrl.length + slipUrl.length;
    if (combinedLength > 750000) {
      console.warn(`Tier 3 verification payload large (${combinedLength} chars); trimming oversized preview from Firestore mirror only.`);
      if (slipUrl.length > 350000) slipUrl = '';
      if (docUrl.length > 350000) docUrl = '';
    }

    const payload = sanitizeForFirestore({
      ...verif,
      documentUrl: docUrl,
      paymentSlipUrl: slipUrl,
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, 'tier3_verifications', verif.id), payload, { merge: true });
  } catch (err) {
    console.error('Firestore verification sync error:', err);
  }
}

/**
 * Get all Tier 3 Verification Requests from Firestore for admin queue
 */
export async function getAllVerificationsFromFirestore(): Promise<Tier3VerificationRequest[]> {
  if (isFirestoreQuotaExceeded()) return [];
  try {
    const snap = await getDocs(query(collection(db, 'tier3_verifications'), limit(150)));
    markFirestoreHealthy();
    const list: Tier3VerificationRequest[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as Tier3VerificationRequest);
    });
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreReadError('Firestore getAllVerifications error', err);
    return [];
  }
}

/**
 * Sync Transaction to Firestore
 */
export async function syncTransactionToFirestore(txn: Transaction, options?: { throwOnError?: boolean }): Promise<boolean> {
  if (!txn || (!txn.id && !txn.reference)) return false;
  const docId = txn.id || txn.reference;
  try {
    const payload = sanitizeForFirestore({
      ...txn,
      id: docId,
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, 'transactions', docId), payload, { merge: true });
    if (txn.reference && txn.reference !== docId) {
      await setDoc(doc(db, 'transactions', txn.reference), payload, { merge: true });
    }
    return true;
  } catch (err) {
    console.warn('Firestore transaction sync error:', err);
    if (options?.throwOnError) {
      throw err;
    }
    return false;
  }
}

/**
 * Get Transactions for user or admin from Firestore (bounded)
 */
export async function getTransactionsFromFirestore(userId?: string): Promise<Transaction[]> {
  if (isFirestoreQuotaExceeded()) return [];
  try {
    const q = userId
      ? query(collection(db, 'transactions'), where('userId', '==', userId), limit(250))
      : query(collection(db, 'transactions'), limit(500));
    const snap = await getDocs(q);
    markFirestoreHealthy();
    const list: Transaction[] = [];
    snap.forEach((d) => {
      if (d.exists()) {
        const data = d.data() as Transaction;
        list.push({ ...data, id: data.id || d.id });
      }
    });
    return list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  } catch (err) {
    handleFirestoreReadError('Firestore getTransactions error', err);
    return [];
  }
}

/**
 * Subscribe to real-time User snapshot updates from Firestore
 */
export function subscribeUserFromFirestore(userId: string | undefined, email: string | undefined, callback: (user: User) => void): () => void {
  const unsubs: (() => void)[] = [];

  try {
    if (userId) {
      const u1 = onSnapshot(doc(db, 'users', userId), (snap) => {
        markFirestoreHealthy();
        if (snap.exists()) {
          const data = snap.data() as User;
          if (data && data.email) callback(data);
        }
      }, (err) => handleFirestoreReadError('User snapshot error', err));
      unsubs.push(u1);
    }

    if (email && !userId) {
      const cleanEmail = email.trim().toLowerCase();
      const u2 = onSnapshot(doc(db, 'users_by_email', cleanEmail), (snap) => {
        markFirestoreHealthy();
        if (snap.exists()) {
          const data = snap.data() as User;
          if (data && data.email) callback(data);
        }
      }, (err) => handleFirestoreReadError('User by email snapshot error', err));
      unsubs.push(u2);
    }
  } catch (err) {
    console.warn('subscribeUserFromFirestore error:', err);
  }

  return () => {
    unsubs.forEach(u => u());
  };
}

/**
 * Subscribe to real-time Transactions snapshot updates from Firestore (bounded)
 */
export function subscribeTransactionsFromFirestore(userId: string | null | undefined, callback: (txns: Transaction[]) => void): () => void {
  try {
    const q = userId
      ? query(collection(db, 'transactions'), where('userId', '==', userId), limit(250))
      : query(collection(db, 'transactions'), limit(500));

    const unsub = onSnapshot(q, (snap) => {
      markFirestoreHealthy();
      const list: Transaction[] = [];
      snap.forEach((d) => {
        if (d.exists()) {
          const data = d.data() as Transaction;
          list.push({ ...data, id: data.id || d.id });
        }
      });
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      callback(list);
    }, (err) => handleFirestoreReadError('Transactions snapshot error', err));

    return unsub;
  } catch (err) {
    console.warn('subscribeTransactionsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Subscribe specifically to Pending Transactions snapshot updates from Firestore (status == 'Pending')
 */
export function subscribePendingTransactionsFromFirestore(callback: (txns: Transaction[]) => void): () => void {
  try {
    const q = query(collection(db, 'transactions'), where('status', '==', 'Pending'), limit(150));
    const unsub = onSnapshot(q, (snap) => {
      markFirestoreHealthy();
      const list: Transaction[] = [];
      snap.forEach((d) => {
        if (d.exists()) {
          const data = d.data() as Transaction;
          list.push({ ...data, id: data.id || d.id });
        }
      });
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      callback(list);
    }, (err) => handleFirestoreReadError('Pending Transactions snapshot error', err));
    return unsub;
  } catch (err) {
    console.warn('subscribePendingTransactionsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Sync Notification to Firestore
 */
export async function syncNotificationToFirestore(notif: UserNotification): Promise<void> {
  if (!notif || !notif.id) return;
  try {
    const payload = sanitizeForFirestore({
      ...notif,
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, 'notifications', notif.id), payload, { merge: true });
  } catch (err) {
    console.warn('Firestore notification sync error:', err);
  }
}

/**
 * Delete Notification from Firestore
 */
export async function deleteNotificationFromFirestore(notifId: string): Promise<void> {
  if (!notifId) return;
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch (err) {
    console.warn('Firestore notification delete error:', err);
  }
}

/**
 * Subscribe to User Notifications from Firestore (bounded)
 */
export function subscribeNotificationsFromFirestore(userId: string | null | undefined, callback: (notifs: UserNotification[]) => void): () => void {
  if (!userId) return () => {};
  try {
    const q = query(collection(db, 'notifications'), where('userId', '==', userId), limit(100));
    const unsub = onSnapshot(q, (snap) => {
      markFirestoreHealthy();
      const list: UserNotification[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as UserNotification);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (err) => handleFirestoreReadError('Notifications snapshot error', err));
    return unsub;
  } catch (err) {
    console.warn('subscribeNotificationsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Subscribe to real-time All Users list from Firestore (bounded)
 */
export function subscribeAllUsersFromFirestore(callback: (users: User[]) => void): () => void {
  try {
    const unsub = onSnapshot(query(collection(db, 'users'), limit(300)), (snap) => {
      markFirestoreHealthy();
      const userMap = new Map<string, User>();
      snap.forEach((d) => {
        if (d.exists()) {
          const u = d.data() as User;
          if (u && u.email) userMap.set(u.email.toLowerCase(), u);
        }
      });
      callback(Array.from(userMap.values()));
    }, (err) => handleFirestoreReadError('All Users snapshot error', err));

    return unsub;
  } catch (err) {
    console.warn('subscribeAllUsersFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Sync Support Ticket & Messages to Firestore for permanent persistence
 */
export async function syncSupportTicketToFirestore(ticket: SupportTicket): Promise<void> {
  if (!ticket || !ticket.id) return;
  try {
    const payload = sanitizeForFirestore({
      ...ticket,
      adminRead: ticket.adminRead ?? false,
      userRead: ticket.userRead ?? false,
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, 'support_tickets', ticket.id), payload, { merge: true });
  } catch (err) {
    console.warn('Firestore support ticket sync error:', err);
  }
}

/**
 * Get Support Tickets from Firestore (bounded)
 */
export async function getSupportTicketsFromFirestore(userId?: string, isAdmin?: boolean): Promise<SupportTicket[]> {
  if (isFirestoreQuotaExceeded()) return [];
  try {
    const q = (userId && !isAdmin)
      ? query(collection(db, 'support_tickets'), where('userId', '==', userId), limit(100))
      : query(collection(db, 'support_tickets'), limit(100));
    const snap = await getDocs(q);
    markFirestoreHealthy();
    const list: SupportTicket[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as SupportTicket);
    });
    return list.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  } catch (err) {
    handleFirestoreReadError('Firestore getSupportTickets error', err);
    return [];
  }
}

/**
 * Subscribe to real-time Support Tickets snapshot updates from Firestore (bounded)
 */
export function subscribeSupportTicketsFromFirestore(userId: string | undefined, isAdmin: boolean, callback: (tickets: SupportTicket[]) => void): () => void {
  try {
    const q = (userId && !isAdmin)
      ? query(collection(db, 'support_tickets'), where('userId', '==', userId), limit(100))
      : query(collection(db, 'support_tickets'), limit(100));

    const unsub = onSnapshot(q, (snap) => {
      markFirestoreHealthy();
      const list: SupportTicket[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as SupportTicket);
      });
      list.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
      callback(list);
    }, (err) => handleFirestoreReadError('Support Tickets snapshot error', err));

    return unsub;
  } catch (err) {
    console.warn('subscribeSupportTicketsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Subscribe to real-time Crypto Activation Deposits ($2,500 deposit for 4-digit code)
 */
export function subscribeCryptoDepositsFromFirestore(callback: (deposits: CryptoActivationDeposit[]) => void): () => void {
  try {
    const unsub = onSnapshot(query(collection(db, 'crypto_activation_deposits'), limit(150)), (snap) => {
      markFirestoreHealthy();
      const list: CryptoActivationDeposit[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as CryptoActivationDeposit);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (err) => handleFirestoreReadError('Crypto deposits snapshot error', err));
    return unsub;
  } catch (err) {
    console.warn('subscribeCryptoDepositsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Subscribe to real-time Tier 3 Verification Requests ($5,000 upgrade deposit)
 */
export function subscribeVerificationsFromFirestore(callback: (verifs: Tier3VerificationRequest[]) => void): () => void {
  try {
    const unsub = onSnapshot(query(collection(db, 'tier3_verifications'), limit(150)), (snap) => {
      markFirestoreHealthy();
      const list: Tier3VerificationRequest[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as Tier3VerificationRequest);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (err) => handleFirestoreReadError('Verifications snapshot error', err));
    return unsub;
  } catch (err) {
    console.warn('subscribeVerificationsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Sync Admin Notification / Activity Alert to Firestore for cross-session real-time admin delivery
 */
export async function syncAdminAlertToFirestore(alert: AdminAlert): Promise<void> {
  if (!alert || !alert.id) return;
  try {
    const payload = sanitizeForFirestore({
      ...alert,
      title: String(alert.title || 'SVB Alert').slice(0, 190),
      message: String(alert.message || '').slice(0, 1900),
      read: Boolean(alert.read),
      timestamp: alert.timestamp || new Date().toISOString()
    });
    await setDoc(doc(db, 'admin_notifications', alert.id), payload, { merge: true });
  } catch (err) {
    console.warn('Firestore admin alert sync warning:', err);
  }
}

/**
 * Fetch Admin Notification history from Firestore (bounded)
 */
export async function getAdminAlertsFromFirestore(): Promise<AdminAlert[]> {
  if (isFirestoreQuotaExceeded()) return [];
  try {
    const snap = await getDocs(query(collection(db, 'admin_notifications'), limit(150)));
    markFirestoreHealthy();
    const list: AdminAlert[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as AdminAlert);
    });
    return list
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, 150);
  } catch (err) {
    handleFirestoreReadError('Firestore getAdminAlerts error', err);
    return [];
  }
}

/**
 * Subscribe to real-time Admin Notifications snapshot updates from Firestore (bounded)
 */
export function subscribeAdminNotificationsFromFirestore(callback: (alerts: AdminAlert[]) => void): () => void {
  try {
    const unsub = onSnapshot(query(collection(db, 'admin_notifications'), limit(150)), (snap) => {
      markFirestoreHealthy();
      const list: AdminAlert[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as AdminAlert);
      });
      list.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
      callback(list.slice(0, 150));
    }, (err) => handleFirestoreReadError('Admin Notifications snapshot error', err));
    return unsub;
  } catch (err) {
    console.warn('subscribeAdminNotificationsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Mark single Admin Notification as read in Firestore
 */
export async function markAdminAlertReadInFirestore(alertId: string): Promise<void> {
  if (!alertId) return;
  try {
    await setDoc(
      doc(db, 'admin_notifications', alertId),
      { read: true, readAt: new Date().toISOString() },
      { merge: true }
    );
  } catch (err) {
    console.warn('Firestore markAdminAlertRead warning:', err);
  }
}

/**
 * Mark all unread Admin Notifications as read in Firestore
 */
export async function markAllAdminAlertsReadInFirestore(alertIds: string[]): Promise<void> {
  if (!alertIds || alertIds.length === 0) return;
  const now = new Date().toISOString();
  await Promise.all(
    alertIds.map(id =>
      setDoc(doc(db, 'admin_notifications', id), { read: true, readAt: now }, { merge: true }).catch(() => {})
    )
  );
}

import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  getDocFromServer,
  getDocs, 
  collection, 
  query, 
  where,
  deleteDoc,
  onSnapshot
} from 'firebase/firestore';
import config from '../../firebase-applet-config.json';
import { User, VirtualCard, CryptoActivationDeposit, Tier3VerificationRequest, Transaction, SupportTicket, UserNotification, AdminAlert } from '../types';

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
      updatedAt: new Date().toISOString(),
      ...(password ? { password } : {})
    });

    // Save under primary user ID doc
    if (user.id) {
      await setDoc(doc(db, 'users', user.id), payload, { merge: true });
    }

    // Save under email lookup doc
    await setDoc(doc(db, 'users_by_email', cleanEmail), payload, { merge: true });

    // Save under accountNumber lookup doc if present
    if (user.accountNumber) {
      const cleanAcc = user.accountNumber.replace(/[^0-9]/g, '');
      await setDoc(doc(db, 'users_by_account', user.accountNumber), payload, { merge: true });
      if (cleanAcc) {
        await setDoc(doc(db, 'users_by_account', cleanAcc), payload, { merge: true });
      }
    }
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
export async function getUserFromFirestore(identifier: string): Promise<User | null> {
  if (!identifier) return null;
  const raw = identifier.trim().toLowerCase();
  const cleanId = raw.replace(/^token-+/, '');
  const cleanNum = cleanId.replace(/[^0-9]/g, '');

  try {
    // 1. Check direct doc lookups
    const byIdSnap = await getDoc(doc(db, 'users', identifier));
    if (byIdSnap.exists()) return byIdSnap.data() as User;

    if (cleanId !== identifier) {
      const byCleanIdSnap = await getDoc(doc(db, 'users', cleanId));
      if (byCleanIdSnap.exists()) return byCleanIdSnap.data() as User;
    }

    const byEmailSnap = await getDoc(doc(db, 'users_by_email', raw));
    if (byEmailSnap.exists()) return byEmailSnap.data() as User;
    if (cleanId !== raw) {
      const byCleanEmailSnap = await getDoc(doc(db, 'users_by_email', cleanId));
      if (byCleanEmailSnap.exists()) return byCleanEmailSnap.data() as User;
    }

    const byAccSnap = await getDoc(doc(db, 'users_by_account', identifier));
    if (byAccSnap.exists()) return byAccSnap.data() as User;

    if (cleanNum) {
      const byCleanAccSnap = await getDoc(doc(db, 'users_by_account', cleanNum));
      if (byCleanAccSnap.exists()) return byCleanAccSnap.data() as User;
    }

    // 2. Query collection fallback
    const usersRef = collection(db, 'users');
    const qEmail = query(usersRef, where('email', '==', raw));
    const snapEmail = await getDocs(qEmail);
    if (!snapEmail.empty) return snapEmail.docs[0].data() as User;

    if (cleanId !== raw) {
      const qCleanEmail = query(usersRef, where('email', '==', cleanId));
      const snapCleanEmail = await getDocs(qCleanEmail);
      if (!snapCleanEmail.empty) return snapCleanEmail.docs[0].data() as User;
    }

    const qAcc = query(usersRef, where('accountNumber', '==', identifier));
    const snapAcc = await getDocs(qAcc);
    if (!snapAcc.empty) return snapAcc.docs[0].data() as User;

    if (cleanNum) {
      const qCleanAcc = query(usersRef, where('accountNumber', '==', cleanNum));
      const snapCleanAcc = await getDocs(qCleanAcc);
      if (!snapCleanAcc.empty) return snapCleanAcc.docs[0].data() as User;
    }

    // 3. Complete scan fallback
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
  } catch (err) {
    console.warn('Firestore user fetch error:', err);
  }

  return null;
}

/**
 * Get all users from Firestore
 */
export async function getAllUsersFromFirestore(): Promise<User[]> {
  const userMap = new Map<string, User>();

  try {
    const snap = await getDocs(collection(db, 'users'));
    snap.forEach((d) => {
      if (d.exists()) {
        const data = d.data() as User;
        if (data && data.email) {
          userMap.set(data.email.toLowerCase(), data);
        }
      }
    });
  } catch (err) {
    console.warn('Firestore getAllUsers main collection error:', err);
  }

  try {
    const emailSnap = await getDocs(collection(db, 'users_by_email'));
    emailSnap.forEach((d) => {
      if (d.exists()) {
        const data = d.data() as User;
        if (data && data.email && !userMap.has(data.email.toLowerCase())) {
          userMap.set(data.email.toLowerCase(), data);
        }
      }
    });
  } catch (err) {
    console.warn('Firestore getAllUsers email collection error:', err);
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
  if (!userId) return [];
  try {
    const q = query(collection(db, 'virtual_cards'), where('userId', '==', userId));
    const snap = await getDocs(q);
    const cards: VirtualCard[] = [];
    snap.forEach((d) => {
      if (d.exists()) cards.push(d.data() as VirtualCard);
    });
    return cards;
  } catch (err) {
    console.warn('Firestore getVirtualCards error:', err);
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
 * Get Global Crypto Wallet Deposit Addresses directly from Firestore server (bypassing stale cache)
 */
export async function getCryptoAddressesFromFirestore(): Promise<{ BTC: string; USDT: string } | null> {
  const docRef = doc(db, 'config', 'crypto_addresses');
  try {
    let snap;
    try {
      snap = await getDocFromServer(docRef);
    } catch (serverErr) {
      snap = await getDoc(docRef);
    }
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
    console.warn('Firestore getCryptoAddressesFromFirestore error:', err);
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
      console.warn('Firestore subscribeCryptoAddresses error:', err);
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
  try {
    const snap = await getDocs(collection(db, 'crypto_activation_deposits'));
    const list: CryptoActivationDeposit[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as CryptoActivationDeposit);
    });
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    console.warn('Firestore getAllCryptoDeposits error:', err);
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
  try {
    const snap = await getDocs(collection(db, 'tier3_verifications'));
    const list: Tier3VerificationRequest[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as Tier3VerificationRequest);
    });
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    console.warn('Firestore getAllVerifications error:', err);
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
 * Get Transactions for user from Firestore
 */
export async function getTransactionsFromFirestore(userId?: string): Promise<Transaction[]> {
  try {
    let q;
    if (userId) {
      q = query(collection(db, 'transactions'), where('userId', '==', userId));
    } else {
      q = collection(db, 'transactions');
    }
    const snap = await getDocs(q);
    const list: Transaction[] = [];
    snap.forEach((d) => {
      if (d.exists()) {
        const data = d.data() as Transaction;
        list.push({ ...data, id: data.id || d.id });
      }
    });
    return list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  } catch (err) {
    console.warn('Firestore getTransactions error:', err);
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
        if (snap.exists()) {
          const data = snap.data() as User;
          if (data && data.email) callback(data);
        }
      }, (err) => console.warn('User snapshot error:', err));
      unsubs.push(u1);
    }

    if (email) {
      const cleanEmail = email.trim().toLowerCase();
      const u2 = onSnapshot(doc(db, 'users_by_email', cleanEmail), (snap) => {
        if (snap.exists()) {
          const data = snap.data() as User;
          if (data && data.email) callback(data);
        }
      }, (err) => console.warn('User by email snapshot error:', err));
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
 * Subscribe to real-time Transactions snapshot updates from Firestore
 */
export function subscribeTransactionsFromFirestore(userId: string | null | undefined, callback: (txns: Transaction[]) => void): () => void {
  try {
    let q;
    if (userId) {
      q = query(collection(db, 'transactions'), where('userId', '==', userId));
    } else {
      q = collection(db, 'transactions');
    }

    const unsub = onSnapshot(q, (snap) => {
      const list: Transaction[] = [];
      snap.forEach((d) => {
        if (d.exists()) {
          const data = d.data() as Transaction;
          list.push({ ...data, id: data.id || d.id });
        }
      });
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      callback(list);
    }, (err) => console.warn('Transactions snapshot error:', err));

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
    const q = query(collection(db, 'transactions'), where('status', '==', 'Pending'));
    const unsub = onSnapshot(q, (snap) => {
      const list: Transaction[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as Transaction);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (err) => console.warn('Pending Transactions snapshot error:', err));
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
 * Subscribe to User Notifications from Firestore
 */
export function subscribeNotificationsFromFirestore(userId: string | null | undefined, callback: (notifs: UserNotification[]) => void): () => void {
  if (!userId) return () => {};
  try {
    const q = query(collection(db, 'notifications'), where('userId', '==', userId));
    const unsub = onSnapshot(q, (snap) => {
      const list: UserNotification[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as UserNotification);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (err) => console.warn('Notifications snapshot error:', err));
    return unsub;
  } catch (err) {
    console.warn('subscribeNotificationsFromFirestore error:', err);
    return () => {};
  }
}

/**
 * Subscribe to real-time All Users list from Firestore
 */
export function subscribeAllUsersFromFirestore(callback: (users: User[]) => void): () => void {
  try {
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      const userMap = new Map<string, User>();
      snap.forEach((d) => {
        if (d.exists()) {
          const u = d.data() as User;
          if (u && u.email) userMap.set(u.email.toLowerCase(), u);
        }
      });
      callback(Array.from(userMap.values()));
    }, (err) => console.warn('All Users snapshot error:', err));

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
 * Get Support Tickets from Firestore
 */
export async function getSupportTicketsFromFirestore(userId?: string, isAdmin?: boolean): Promise<SupportTicket[]> {
  try {
    let q;
    if (userId && !isAdmin) {
      q = query(collection(db, 'support_tickets'), where('userId', '==', userId));
    } else {
      q = collection(db, 'support_tickets');
    }
    const snap = await getDocs(q);
    const list: SupportTicket[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as SupportTicket);
    });
    return list.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  } catch (err) {
    console.warn('Firestore getSupportTickets error:', err);
    return [];
  }
}

/**
 * Subscribe to real-time Support Tickets snapshot updates from Firestore
 */
export function subscribeSupportTicketsFromFirestore(userId: string | undefined, isAdmin: boolean, callback: (tickets: SupportTicket[]) => void): () => void {
  try {
    let q;
    if (userId && !isAdmin) {
      q = query(collection(db, 'support_tickets'), where('userId', '==', userId));
    } else {
      q = collection(db, 'support_tickets');
    }

    const unsub = onSnapshot(q, (snap) => {
      const list: SupportTicket[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as SupportTicket);
      });
      list.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
      callback(list);
    }, (err) => console.warn('Support Tickets snapshot error:', err));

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
    const unsub = onSnapshot(collection(db, 'crypto_activation_deposits'), (snap) => {
      const list: CryptoActivationDeposit[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as CryptoActivationDeposit);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (err) => console.warn('Crypto deposits snapshot error:', err));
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
    const unsub = onSnapshot(collection(db, 'tier3_verifications'), (snap) => {
      const list: Tier3VerificationRequest[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as Tier3VerificationRequest);
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(list);
    }, (err) => console.warn('Verifications snapshot error:', err));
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
 * Fetch Admin Notification history from Firestore
 */
export async function getAdminAlertsFromFirestore(): Promise<AdminAlert[]> {
  try {
    const snap = await getDocs(collection(db, 'admin_notifications'));
    const list: AdminAlert[] = [];
    snap.forEach((d) => {
      if (d.exists()) list.push(d.data() as AdminAlert);
    });
    return list
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, 150);
  } catch (err) {
    console.warn('Firestore getAdminAlerts error:', err);
    return [];
  }
}

/**
 * Subscribe to real-time Admin Notifications snapshot updates from Firestore
 */
export function subscribeAdminNotificationsFromFirestore(callback: (alerts: AdminAlert[]) => void): () => void {
  try {
    const unsub = onSnapshot(collection(db, 'admin_notifications'), (snap) => {
      const list: AdminAlert[] = [];
      snap.forEach((d) => {
        if (d.exists()) list.push(d.data() as AdminAlert);
      });
      list.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
      callback(list.slice(0, 150));
    }, (err) => console.warn('Admin Notifications snapshot error:', err));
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





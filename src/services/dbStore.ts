import { User, Transaction, UserNotification, SupportTicket, VirtualCard, BillPayment, CryptoActivationDeposit, Tier3VerificationRequest, AuditLog, isStatusApproved, isStatusRejected, isStatusPending, isStatusRefunded, isStatusCancelled } from '../types';
import { defaultUserLaura, lauraMitchellTransactions, lauraMitchellCard } from '../data/lauraMitchellData';
import { defaultUserDiego, diegoDanielTransactions, diegoDanielCard } from '../data/diegoDanielData';

const STORAGE_KEY = 'svb_core_ledger_v2';
const TOKEN_KEY = 'svb_auth_token_v2';

interface DBStructure {
  users: User[];
  transactions: Transaction[];
  notifications: UserNotification[];
  supportTickets: SupportTicket[];
  virtualCards: VirtualCard[];
  billPayments: BillPayment[];
  cryptoDeposits: CryptoActivationDeposit[];
  verifications: Tier3VerificationRequest[];
  auditLogs: AuditLog[];
  cryptoAddresses: { BTC: string; USDT: string };
}

const DEFAULT_USERS: User[] = [
  {
    id: 'usr-admin-001',
    fullName: 'Silicon Valley Bank SVB Review',
    email: 'admin@svb.com',
    phone: '+1 (555) 019-2834',
    accountNumber: '1098234710',
    role: 'admin',
    balance: 5000000.00,
    ledgerBalance: 5000000.00,
    currency: 'USD',
    address: '3000 Sand Hill Rd, Menlo Park, CA 94025',
    country: 'United States',
    verificationTier: 'Tier 3',
    status: 'Active',
    accountPin: '1234',
    fourDigitCode: '8842',
    transferCodeApproved: true,
    createdAt: new Date('2024-01-01').toISOString()
  },
  {
    id: 'admin-002',
    fullName: 'SVB Official Executive SVB Review',
    email: 'siliconvalleybank51@gmail.com',
    phone: '+1 (800) 555-0199',
    accountNumber: '1099887700',
    role: 'admin',
    balance: 5000000.00,
    ledgerBalance: 5000000.00,
    currency: 'USD',
    address: '3000 Sand Hill Rd, Building 4, Menlo Park, CA 94025',
    country: 'United States',
    verificationTier: 'Tier 3',
    status: 'Active',
    accountPin: '1234',
    fourDigitCode: '9999',
    transferCodeApproved: true,
    createdAt: new Date('2024-01-01').toISOString()
  },
  {
    id: 'admin-003',
    fullName: 'Stephen Gareth Chappell',
    email: 'stephengarethchappell15@gmail.com',
    phone: '+1 (800) 555-0198',
    accountNumber: '1099887755',
    role: 'admin',
    balance: 1000000.00,
    ledgerBalance: 1000000.00,
    currency: 'USD',
    address: '3000 Sand Hill Rd, Building 4, Menlo Park, CA 94025',
    country: 'United States',
    verificationTier: 'Tier 3',
    status: 'Active',
    accountPin: '1234',
    fourDigitCode: '9988',
    transferCodeApproved: true,
    createdAt: new Date('2025-01-01').toISOString()
  },
  {
    id: 'usr-alex-002',
    fullName: 'Alex Wright',
    email: 'alex.wright@svb.com',
    phone: '+1 (555) 014-9982',
    accountNumber: '1048291034',
    role: 'user',
    balance: 248500.00,
    ledgerBalance: 248500.00,
    currency: 'USD',
    address: '100 Sand Hill Road, Suite 400, Palo Alto, CA 94301',
    country: 'United States',
    verificationTier: 'Tier 1',
    status: 'Active',
    accountPin: '1234',
    fourDigitCode: '8842',
    transferCodeApproved: true,
    createdAt: new Date('2024-02-15').toISOString()
  },
  {
    id: 'usr-client-003',
    fullName: 'SVB Client User',
    email: 'user@svb.com',
    phone: '+1 (555) 012-3456',
    accountNumber: '1099201948',
    role: 'user',
    balance: 150000.00,
    ledgerBalance: 150000.00,
    currency: 'USD',
    address: '500 Tech Circle, San Jose, CA 95110',
    country: 'United States',
    verificationTier: 'Tier 1',
    status: 'Active',
    accountPin: '1234',
    fourDigitCode: '1234',
    transferCodeApproved: true,
    createdAt: new Date('2024-03-01').toISOString()
  },
  {
    id: 'usr-dominic-global',
    fullName: 'Dominic Global',
    email: 'dominicglobalenergysolution@gmail.com',
    phone: '09064718123',
    accountNumber: '102576690868',
    role: 'user',
    balance: 0.00,
    ledgerBalance: 0.00,
    currency: 'USD',
    address: 'Global Energy Solution HQ',
    country: 'United States',
    verificationTier: 'Tier 1',
    status: 'Active',
    accountPin: '1234',
    fourDigitCode: '8842',
    transferCodeApproved: true,
    createdAt: new Date('2024-03-01').toISOString()
  },
  defaultUserLaura,
  defaultUserDiego
];

const DEFAULT_TRANSACTIONS: Transaction[] = [
  ...diegoDanielTransactions,
  ...lauraMitchellTransactions,
  {
    id: 'TXN-WIRE-1786621671221',
    userId: 'usr-dominic-global',
    userEmail: 'dominicglobalenergysolution@gmail.com',
    userName: 'Dominic Global',
    senderName: 'Dominic Global',
    accountNumber: '102576690868',
    recipientAccountNumber: '9948201948',
    recipientName: 'Global Energy Solution Corp',
    destinationBank: 'JPMorgan Chase Bank, N.A.',
    destinationCountry: 'United States',
    amount: 40000.00,
    currency: 'USD',
    type: 'Wire Transfer',
    status: 'Pending',
    reference: 'WIRE-1786621671221',
    description: 'Outgoing Wire Transfer to Acc #9948201948 (JPMorgan Chase Bank, N.A.)',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'TXN-1001',
    userId: 'usr-alex-002',
    userEmail: 'alex.wright@svb.com',
    accountNumber: '1048291034',
    amount: 250000.00,
    currency: 'USD',
    type: 'Credit Deposit',
    status: 'Completed',
    reference: 'INIT-99201',
    description: 'Initial Venture Capital Treasury Deposit',
    createdAt: new Date('2024-02-15T10:00:00Z').toISOString(),
    updatedAt: new Date('2024-02-15T10:00:00Z').toISOString()
  },
  {
    id: 'TXN-1002',
    userId: 'usr-alex-002',
    userEmail: 'alex.wright@svb.com',
    accountNumber: '1048291034',
    amount: 1500.00,
    currency: 'USD',
    type: 'Wire Transfer',
    status: 'Completed',
    reference: 'WIRE-88219',
    description: 'Cloud Infrastructure Provider Payment',
    createdAt: new Date('2024-03-01T14:30:00Z').toISOString(),
    updatedAt: new Date('2024-03-01T14:30:00Z').toISOString()
  }
];

const EXTRA_USERS_KEY = 'svb_registered_users_v2';

function getInitialDB(): DBStructure {
  let loadedUsers: User[] = [];
  try {
    const rawExtra = localStorage.getItem(EXTRA_USERS_KEY);
    if (rawExtra) {
      const parsedExtra = JSON.parse(rawExtra);
      if (Array.isArray(parsedExtra)) {
        loadedUsers = parsedExtra;
      }
    }
  } catch (e) {
    console.warn('Error reading extra users', e);
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users)) {
        const userMap = new Map<string, User>();
        
        // Load default users first
        for (const defUser of DEFAULT_USERS) {
          if (defUser && defUser.email) {
            userMap.set(defUser.email.toLowerCase(), defUser);
          }
        }

        // Merge users from main storage
        for (const u of parsed.users) {
          if (u && u.email) {
            userMap.set(u.email.toLowerCase(), { ...userMap.get(u.email.toLowerCase()), ...u });
          }
        }

        // Merge users from extra registered backup
        for (const u of loadedUsers) {
          if (u && u.email) {
            userMap.set(u.email.toLowerCase(), { ...userMap.get(u.email.toLowerCase()), ...u });
          }
        }

        // Ensure Diego Daniel is always up to date with Sep 12, 2018, Tier 3, and exact $50,478,067.09
        const diegoKey = 'diegodaniel5136@outlook.com';
        const existingDiego = userMap.get(diegoKey);
        if (existingDiego) {
          userMap.set(diegoKey, {
            ...existingDiego,
            ...defaultUserDiego,
            createdAt: '2018-09-12T09:00:00.000Z',
            verificationTier: 'Tier 3',
            balance: 50478067.09,
            ledgerBalance: 50478067.09,
            status: 'Active'
          });
        } else {
          userMap.set(diegoKey, defaultUserDiego);
        }

        parsed.users = Array.from(userMap.values());
        
        // Ensure default transactions are present alongside any saved transactions
        const txnMap = new Map<string, Transaction>();
        for (const defTxn of DEFAULT_TRANSACTIONS) {
          if (defTxn && defTxn.id) txnMap.set(defTxn.id, defTxn);
        }
        if (Array.isArray(parsed.transactions)) {
          for (const t of parsed.transactions) {
            if (t && t.id) {
              // Auto-approve pending transactions for Diego Daniel
              if (t.userId === 'usr-1789251720568' || (t.userEmail && t.userEmail.toLowerCase() === diegoKey) || t.accountNumber === '103689014282') {
                if (t.status === 'Pending' || (t.status as string) === 'pending') {
                  txnMap.set(t.id, { ...t, status: 'Approved', updatedAt: new Date().toISOString() });
                  continue;
                }
              }
              txnMap.set(t.id, t);
            }
          }
        }
        parsed.transactions = Array.from(txnMap.values());

        parsed.notifications = parsed.notifications || [];
        parsed.supportTickets = parsed.supportTickets || [];
        parsed.virtualCards = parsed.virtualCards || [];
        if (!parsed.virtualCards.some(c => c.userId === defaultUserDiego.id)) {
          parsed.virtualCards.push(diegoDanielCard);
        }
        parsed.billPayments = parsed.billPayments || [];
        parsed.cryptoDeposits = parsed.cryptoDeposits || [];
        parsed.verifications = parsed.verifications || [];
        parsed.auditLogs = parsed.auditLogs || [];
        if (!parsed.cryptoAddresses) {
          parsed.cryptoAddresses = {
            BTC: 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c',
            USDT: '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45'
          };
        } else {
          if (parsed.cryptoAddresses.BTC === '1Fy9Up78qVeawXCLnAqcnRJrvjiXLJF21d') {
            parsed.cryptoAddresses.BTC = 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c';
          }
          if (parsed.cryptoAddresses.USDT === '0x400773d018e8ad3575458b5e8b11ff55078451c9') {
            parsed.cryptoAddresses.USDT = '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45';
          }
        }
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error loading local DB', e);
  }

  const userMap = new Map<string, User>();
  for (const defUser of DEFAULT_USERS) {
    userMap.set(defUser.email.toLowerCase(), defUser);
  }
  for (const extra of loadedUsers) {
    if (extra && extra.email) {
      userMap.set(extra.email.toLowerCase(), extra);
    }
  }

  const initial: DBStructure = {
    users: Array.from(userMap.values()),
    transactions: DEFAULT_TRANSACTIONS,
    notifications: [
      {
        id: 'NOTIF-1',
        userId: 'usr-alex-002',
        title: 'Welcome to Silicon Valley Bank',
        message: 'Your commercial account #1048291034 is active with $248,500.00 USD balance.',
        amount: 248500,
        currency: 'USD',
        reference: 'INIT-99201',
        read: false,
        createdAt: new Date().toISOString()
      }
    ],
    supportTickets: [],
    virtualCards: [
      {
        id: 'CARD-1',
        userId: 'usr-alex-002',
        cardNumber: '4532 •••• •••• 8819',
        cardholderName: 'ALEX WRIGHT',
        expiryMonth: '08',
        expiryYear: '28',
        cvv: '849',
        cardType: 'Visa Corporate',
        category: 'Business',
        spendingLimit: 50000,
        spentAmount: 1240,
        status: 'Active',
        createdAt: new Date().toISOString()
      },
      diegoDanielCard
    ],
    billPayments: [],
    cryptoDeposits: [],
    verifications: [],
    auditLogs: [],
    cryptoAddresses: {
      BTC: 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c',
      USDT: '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45'
    }
  };

  saveDB(initial);
  return initial;
}

function saveDB(db: DBStructure): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    if (db && Array.isArray(db.users)) {
      localStorage.setItem(EXTRA_USERS_KEY, JSON.stringify(db.users));
    }
  } catch (e) {
    console.warn('localStorage quota reached, persisting stripped cache metadata:', e);
    try {
      const stripImg = (val?: string) => (val && val.length > 20000 ? '' : val || '');
      const copy: DBStructure = {
        ...db,
        users: (db.users || []).map(u => ({
          ...u,
          profilePicture: u.profilePicture && u.profilePicture.length > 20000 ? '' : u.profilePicture
        })),
        verifications: (db.verifications || []).map(v => ({
          ...v,
          documentUrl: stripImg(v.documentUrl),
          paymentSlipUrl: stripImg(v.paymentSlipUrl),
        })),
        cryptoDeposits: (db.cryptoDeposits || []).map(d => ({
          ...d,
          proofImage: d.proofImage && d.proofImage.length > 20000 ? undefined : d.proofImage,
        })),
        supportTickets: (db.supportTickets || []).map(t => ({
          ...t,
          messages: (t.messages || []).map(m => ({
            ...m,
            images: m.images ? m.images.filter(img => img.length <= 20000) : undefined
          }))
        }))
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
      if (copy && Array.isArray(copy.users)) {
        localStorage.setItem(EXTRA_USERS_KEY, JSON.stringify(copy.users));
      }
    } catch (e2) {
      console.error('Failed to save sanitized local DB:', e2);
    }
  }
}

class LocalDBStore {
  private db: DBStructure;

  constructor() {
    this.db = getInitialDB();
  }

  private refresh() {
    this.db = getInitialDB();
  }

  private persist() {
    saveDB(this.db);
  }

  // Token Management
  getStoredToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  setStoredToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
  }

  removeStoredToken(): void {
    localStorage.removeItem(TOKEN_KEY);
    try {
      localStorage.removeItem('svb_current_user_profile');
    } catch (e) {}
  }

  // Auth & Users
  getUsers(): User[] {
    this.refresh();
    return this.db.users;
  }

  getUserById(id: string): User | null {
    if (!id) return null;
    this.refresh();
    const rawClean = id.trim().toLowerCase();
    const clean = rawClean.replace(/^token-+/, '');
    const cleanNum = clean.replace(/[^0-9]/g, '');

    const found = this.db.users.find(u => {
      if (!u) return false;
      const uId = (u.id || '').toLowerCase();
      const uCleanId = uId.replace(/^token-+/, '');
      const uEmail = (u.email || '').toLowerCase();
      const uAcc = (u.accountNumber || '').toLowerCase();
      const uAccNum = uAcc.replace(/[^0-9]/g, '');

      return (
        u.id === id ||
        uId === rawClean ||
        uCleanId === clean ||
        uEmail === rawClean ||
        uEmail === clean ||
        u.accountNumber === id ||
        uAcc === clean ||
        (cleanNum.length > 0 && uAccNum === cleanNum)
      );
    }) || null;

    if (found && !found.profilePicture) {
      try {
        const cached = localStorage.getItem(`svb_avatar_${found.id}`);
        if (cached) found.profilePicture = cached;
      } catch (e) {}
    }
    return found;
  }

  getUserByEmail(email: string): User | null {
    if (!email) return null;
    this.refresh();
    const rawClean = email.trim().toLowerCase();
    const clean = rawClean.replace(/^token-+/, '');
    const cleanNum = clean.replace(/[^0-9]/g, '');

    const found = this.db.users.find(u => {
      if (!u) return false;
      const uId = (u.id || '').toLowerCase();
      const uCleanId = uId.replace(/^token-+/, '');
      const uEmail = (u.email || '').toLowerCase();
      const uAcc = (u.accountNumber || '').toLowerCase();
      const uAccNum = uAcc.replace(/[^0-9]/g, '');

      return (
        uEmail === rawClean ||
        uEmail === clean ||
        uAcc === rawClean ||
        uAcc === clean ||
        (cleanNum.length > 0 && uAccNum === cleanNum) ||
        uId === rawClean ||
        uCleanId === clean
      );
    }) || null;

    if (found && !found.profilePicture) {
      try {
        const cached = localStorage.getItem(`svb_avatar_${found.id}`);
        if (cached) found.profilePicture = cached;
      } catch (e) {}
    }
    return found;
  }

  getCurrentUser(): User | null {
    const token = this.getStoredToken();
    if (token) {
      const clean = token.replace(/^token-+/, '');
      const user = this.getUserById(token) || this.getUserById(clean) || this.getUserByEmail(token) || this.getUserByEmail(clean);
      if (user) {
        try {
          localStorage.setItem('svb_current_user_profile', JSON.stringify(user));
        } catch (e) {}
        return user;
      }
    }

    // Cache fallback
    try {
      const cached = localStorage.getItem('svb_current_user_profile');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.id && parsed.email) {
          // If token matches or token is missing but cached exists
          if (!token || parsed.id === token || parsed.id === token.replace(/^token-+/, '') || parsed.email.toLowerCase() === token.toLowerCase()) {
            return parsed;
          }
        }
      }
    } catch (e) {}

    return null;
  }

  saveUser(user: User): User {
    this.refresh();
    const cleanId = user.id.replace(/^token-+/, '');
    const cleanEmail = user.email.toLowerCase();

    const idx = this.db.users.findIndex(u => 
      u.id === user.id || 
      u.id.replace(/^token-+/, '') === cleanId || 
      u.email.toLowerCase() === cleanEmail
    );

    if (idx >= 0) {
      this.db.users[idx] = { ...this.db.users[idx], ...user };
    } else {
      this.db.users.push(user);
    }

    if (user.profilePicture) {
      try { localStorage.setItem(`svb_avatar_${user.id}`, user.profilePicture); } catch (e) {}
    } else if (user.profilePicture === '') {
      try { localStorage.removeItem(`svb_avatar_${user.id}`); } catch (e) {}
    }

    const currentToken = this.getStoredToken();
    const isCurrentUser = !currentToken || 
      user.id === currentToken || 
      user.id.replace(/^token-+/, '') === currentToken.replace(/^token-+/, '') || 
      (user.email && user.email.toLowerCase() === currentToken.toLowerCase());

    if (isCurrentUser) {
      try {
        localStorage.setItem('svb_current_user_profile', JSON.stringify(user));
      } catch (e) {}
    }

    this.persist();
    return user;
  }

  // Transactions
  getTransactions(userId?: string): Transaction[] {
    this.refresh();
    if (userId) {
      const user = this.getUserById(userId) || this.getUserByEmail(userId);
      const userEmail = user?.email?.toLowerCase() || userId.toLowerCase();
      const userAcc = user?.accountNumber;
      return this.db.transactions.filter(t => 
        t.userId === userId || 
        (t.userEmail && t.userEmail.toLowerCase() === userEmail) ||
        (userAcc && (t.accountNumber === userAcc || t.recipientAccountNumber === userAcc))
      );
    }
    return this.db.transactions;
  }

  addTransactions(txns: Transaction[]): void {
    if (!Array.isArray(txns) || txns.length === 0) return;
    this.refresh();
    const isFinal = (st?: string) => isStatusApproved(st) || isStatusRejected(st);

    for (const txn of txns) {
      if (!txn || !txn.id) continue;
      const cleanId = (txn.id || '').trim().toLowerCase();
      const cleanRef = (txn.reference || '').trim().toLowerCase();
      const existingIdx = this.db.transactions.findIndex(
        t => (t.id && t.id.toLowerCase() === cleanId) || 
             (cleanRef && t.reference && t.reference.toLowerCase() === cleanRef) ||
             (cleanRef && t.id && t.id.toLowerCase() === cleanRef) ||
             (t.reference && t.reference.toLowerCase() === cleanId)
      );

      if (existingIdx >= 0) {
        const existing = this.db.transactions[existingIdx];
        let keepStatus = txn.status || existing.status;
        if (isFinal(existing.status) && !isFinal(txn.status)) {
          keepStatus = existing.status;
        } else if (isFinal(txn.status)) {
          keepStatus = txn.status;
        }
        this.db.transactions[existingIdx] = {
          ...existing,
          ...txn,
          status: keepStatus,
          senderName: txn.senderName || existing.senderName,
          userName: txn.userName || existing.userName,
          userEmail: txn.userEmail || existing.userEmail,
          accountNumber: txn.accountNumber || existing.accountNumber,
          description: txn.description || existing.description,
          type: txn.type || existing.type,
          amount: txn.amount !== undefined ? txn.amount : existing.amount,
          currency: txn.currency || existing.currency || 'USD',
          reference: txn.reference || existing.reference,
          updatedAt: txn.updatedAt || existing.updatedAt || new Date().toISOString()
        };
      } else {
        this.db.transactions.unshift(txn);
      }
    }
    this.persist();
  }

  addTransaction(txn: Transaction): Transaction {
    this.refresh();
    const existingIdx = this.db.transactions.findIndex(
      t => t.id === txn.id || (txn.reference && t.reference && t.reference === txn.reference)
    );
    const isFinal = (st?: string) => isStatusApproved(st) || isStatusRejected(st);

    if (existingIdx >= 0) {
      const existing = this.db.transactions[existingIdx];
      let keepStatus = txn.status || existing.status;
      if (isFinal(existing.status) && !isFinal(txn.status)) {
        keepStatus = existing.status;
      } else if (isFinal(txn.status)) {
        keepStatus = txn.status;
      }
      this.db.transactions[existingIdx] = {
        ...existing,
        ...txn,
        status: keepStatus,
        senderName: txn.senderName || existing.senderName,
        userName: txn.userName || existing.userName,
        userEmail: txn.userEmail || existing.userEmail,
        accountNumber: txn.accountNumber || existing.accountNumber,
        description: txn.description || existing.description,
        type: txn.type || existing.type,
        amount: txn.amount !== undefined ? txn.amount : existing.amount,
        currency: txn.currency || existing.currency || 'USD',
        reference: txn.reference || existing.reference,
        updatedAt: txn.updatedAt || existing.updatedAt || new Date().toISOString()
      };
      this.persist();
      return this.db.transactions[existingIdx];
    } else {
      this.db.transactions.unshift(txn);
      this.persist();
      return txn;
    }
  }

  updateTransaction(id: string, updates: Partial<Transaction>): Transaction | null {
    this.refresh();
    const cleanId = (id || '').trim().toLowerCase();
    const cleanRef = (updates.reference || '').trim().toLowerCase();
    const idx = this.db.transactions.findIndex(
      t => (t.id && t.id.toLowerCase() === cleanId) || 
           (t.reference && t.reference.toLowerCase() === cleanId) ||
           (cleanRef && t.reference && t.reference.toLowerCase() === cleanRef) ||
           (cleanRef && t.id && t.id.toLowerCase() === cleanRef)
    );
    if (idx >= 0) {
      const existing = this.db.transactions[idx];
      this.db.transactions[idx] = {
        ...existing,
        ...updates,
        updatedAt: updates.updatedAt || new Date().toISOString()
      };
      this.persist();
      return this.db.transactions[idx];
    }
    return null;
  }

  // Notifications
  getNotifications(userId: string): UserNotification[] {
    this.refresh();
    const cleanStr = (s: string) => {
      if (!s) return '';
      return s
        .replace(/Compliance Admin/gi, 'SVB Review')
        .replace(/Compliance team/gi, 'SVB Review team')
        .replace(/Bank Compliance/gi, 'SVB Review')
        .replace(/SVB Compliance/gi, 'SVB Review')
        .replace(/SVB Administration/gi, 'SVB Review')
        .replace(/system administrator/gi, 'SVB Review team')
        .replace(/administrator/gi, 'SVB Review')
        .replace(/by Compliance/gi, 'by SVB Review')
        .replace(/by Admin/gi, 'by SVB Review')
        .replace(/\bAdmin\b/g, 'SVB Review')
        .replace(/\badmin\b/g, 'SVB Review');
    };
    return this.db.notifications
      .filter(n => n.userId === userId)
      .map(n => ({
        ...n,
        title: cleanStr(n.title),
        message: cleanStr(n.message)
      }));
  }

  addNotification(notif: UserNotification): void {
    this.refresh();
    const cleanStr = (s: string) => {
      if (!s) return '';
      return s
        .replace(/Compliance Admin/gi, 'SVB Review')
        .replace(/Compliance team/gi, 'SVB Review team')
        .replace(/Bank Compliance/gi, 'SVB Review')
        .replace(/SVB Compliance/gi, 'SVB Review')
        .replace(/SVB Administration/gi, 'SVB Review')
        .replace(/system administrator/gi, 'SVB Review team')
        .replace(/administrator/gi, 'SVB Review')
        .replace(/by Compliance/gi, 'by SVB Review')
        .replace(/by Admin/gi, 'by SVB Review')
        .replace(/\bAdmin\b/g, 'SVB Review')
        .replace(/\badmin\b/g, 'SVB Review');
    };
    const cleaned = {
      ...notif,
      title: cleanStr(notif.title),
      message: cleanStr(notif.message)
    };
    this.db.notifications.unshift(cleaned);
    this.persist();
  }

  deleteNotification(notifId: string): void {
    this.refresh();
    this.db.notifications = this.db.notifications.filter(n => n.id !== notifId);
    this.persist();
  }

  clearPendingNotificationsForTxn(userId: string, txnRef?: string, txnId?: string): void {
    this.refresh();
    const isMatchingPending = (n: UserNotification) => {
      if (n.userId !== userId) return false;
      const refMatch = Boolean(
        (txnRef && n.reference && (n.reference === txnRef || n.reference.includes(txnRef) || txnRef.includes(n.reference))) ||
        (txnId && n.reference && (n.reference === txnId || n.reference.includes(txnId) || txnId.includes(n.reference)))
      );
      const msgMatch = Boolean(
        (txnRef && n.message && n.message.includes(txnRef)) ||
        (txnId && n.message && n.message.includes(txnId))
      );
      const isPendingTitleOrMsg = Boolean(
        (n.title && n.title.toLowerCase().includes('pending')) ||
        (n.message && n.message.toLowerCase().includes('pending'))
      );
      return (refMatch || msgMatch) && isPendingTitleOrMsg;
    };
    this.db.notifications = this.db.notifications.filter(n => !isMatchingPending(n));
    this.persist();
  }

  markNotificationsRead(userId: string): void {
    this.refresh();
    this.db.notifications.forEach(n => {
      if (n.userId === userId) n.read = true;
    });
    this.persist();
  }

  // Support Tickets
  getSupportTickets(userId?: string, isAdmin?: boolean): SupportTicket[] {
    this.refresh();
    const list = isAdmin ? this.db.supportTickets : this.db.supportTickets.filter(t => t.userId === userId);
    return [...list].sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  }

  addSupportTicket(ticket: SupportTicket): SupportTicket {
    this.refresh();
    const idx = this.db.supportTickets.findIndex(t => t.id === ticket.id);
    if (idx >= 0) {
      this.db.supportTickets[idx] = { ...this.db.supportTickets[idx], ...ticket };
    } else {
      this.db.supportTickets.unshift(ticket);
    }
    this.persist();
    return ticket;
  }

  updateSupportTicket(ticket: SupportTicket): SupportTicket {
    this.refresh();
    const idx = this.db.supportTickets.findIndex(t => t.id === ticket.id);
    if (idx >= 0) {
      this.db.supportTickets[idx] = { ...this.db.supportTickets[idx], ...ticket };
      this.persist();
    } else {
      this.db.supportTickets.unshift(ticket);
      this.persist();
    }
    return ticket;
  }

  markSupportTicketRead(ticketId: string, role: 'admin' | 'user'): SupportTicket | null {
    this.refresh();
    const idx = this.db.supportTickets.findIndex(t => t.id === ticketId);
    if (idx >= 0) {
      if (role === 'admin') {
        this.db.supportTickets[idx].adminRead = true;
      } else {
        this.db.supportTickets[idx].userRead = true;
      }
      this.persist();
      return this.db.supportTickets[idx];
    }
    return null;
  }

  // Virtual Cards
  getVirtualCards(userId: string): VirtualCard[] {
    this.refresh();
    return this.db.virtualCards.filter(c => c.userId === userId);
  }

  addVirtualCard(card: VirtualCard): VirtualCard {
    this.refresh();
    const idx = this.db.virtualCards.findIndex(c => c.id === card.id);
    if (idx >= 0) {
      this.db.virtualCards[idx] = card;
    } else {
      this.db.virtualCards.unshift(card);
    }
    this.persist();
    return card;
  }

  // Bill Payments
  getBillPayments(userId?: string): BillPayment[] {
    this.refresh();
    return userId ? this.db.billPayments.filter(b => b.userId === userId) : this.db.billPayments;
  }

  addBillPayment(bill: BillPayment): BillPayment {
    this.refresh();
    this.db.billPayments.unshift(bill);
    this.persist();
    return bill;
  }

  updateBillPayment(id: string, updates: Partial<BillPayment>): BillPayment | null {
    this.refresh();
    const idx = this.db.billPayments.findIndex(b => b.id === id);
    if (idx >= 0) {
      this.db.billPayments[idx] = {
        ...this.db.billPayments[idx],
        ...updates,
        updatedAt: updates.updatedAt || new Date().toISOString()
      };
      this.persist();
      return this.db.billPayments[idx];
    }
    return null;
  }

  // Crypto Activation Deposits
  getCryptoDeposits(): CryptoActivationDeposit[] {
    this.refresh();
    return this.db.cryptoDeposits;
  }

  addCryptoDeposit(dep: CryptoActivationDeposit): CryptoActivationDeposit {
    this.refresh();
    const idx = this.db.cryptoDeposits.findIndex(d => d.id === dep.id);
    if (idx >= 0) {
      const existing = this.db.cryptoDeposits[idx];
      const isFinal = existing.status === 'Approved' || existing.status === 'Rejected';
      this.db.cryptoDeposits[idx] = {
        ...existing,
        ...dep,
        status: isFinal && dep.status === 'Pending' ? existing.status : (dep.status || existing.status),
        updatedAt: dep.updatedAt || existing.updatedAt || new Date().toISOString()
      };
    } else {
      this.db.cryptoDeposits.unshift(dep);
    }
    this.persist();
    return dep;
  }

  updateCryptoDeposit(id: string, updates: Partial<CryptoActivationDeposit>): void {
    this.refresh();
    const idx = this.db.cryptoDeposits.findIndex(d => d.id === id);
    if (idx >= 0) {
      this.db.cryptoDeposits[idx] = { ...this.db.cryptoDeposits[idx], ...updates, updatedAt: updates.updatedAt || new Date().toISOString() };
      this.persist();
    }
  }

  // Verifications
  getVerifications(): Tier3VerificationRequest[] {
    this.refresh();
    return this.db.verifications;
  }

  addVerification(req: Tier3VerificationRequest): Tier3VerificationRequest {
    this.refresh();
    const idx = this.db.verifications.findIndex(v => v.id === req.id);
    if (idx >= 0) {
      const existing = this.db.verifications[idx];
      const isFinal = existing.status === 'Approved' || existing.status === 'Rejected';
      this.db.verifications[idx] = {
        ...existing,
        ...req,
        status: isFinal && req.status === 'Pending' ? existing.status : (req.status || existing.status),
        updatedAt: req.updatedAt || existing.updatedAt || new Date().toISOString()
      };
    } else {
      this.db.verifications.unshift(req);
    }
    this.persist();
    return req;
  }

  updateVerification(id: string, updates: Partial<Tier3VerificationRequest>): void {
    this.refresh();
    const idx = this.db.verifications.findIndex(v => v.id === id);
    if (idx >= 0) {
      this.db.verifications[idx] = { ...this.db.verifications[idx], ...updates, updatedAt: updates.updatedAt || new Date().toISOString() };
      this.persist();
    }
  }

  // Audit Logs
  getAuditLogs(): AuditLog[] {
    this.refresh();
    return this.db.auditLogs;
  }

  addAuditLog(log: AuditLog): void {
    this.refresh();
    this.db.auditLogs.unshift(log);
    this.persist();
  }

  // Crypto Addresses
  getCryptoAddresses() {
    this.refresh();
    let changed = false;
    if (!this.db.cryptoAddresses) {
      this.db.cryptoAddresses = {
        BTC: 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c',
        USDT: '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45'
      };
      changed = true;
    } else {
      if (this.db.cryptoAddresses.BTC === '1Fy9Up78qVeawXCLnAqcnRJrvjiXLJF21d') {
        this.db.cryptoAddresses.BTC = 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c';
        changed = true;
      }
      if (this.db.cryptoAddresses.USDT === '0x400773d018e8ad3575458b5e8b11ff55078451c9') {
        this.db.cryptoAddresses.USDT = '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45';
        changed = true;
      }
    }
    if (changed) {
      this.persist();
    }
    return this.db.cryptoAddresses;
  }

  updateCryptoAddresses(addresses: { BTC?: string; USDT?: string }) {
    this.refresh();
    const current = { ...this.getCryptoAddresses() };
    if (addresses.BTC && addresses.BTC.trim()) current.BTC = addresses.BTC.trim();
    if (addresses.USDT && addresses.USDT.trim()) current.USDT = addresses.USDT.trim();
    this.db.cryptoAddresses = current;
    this.persist();
    return current;
  }
}

export const dbStore = new LocalDBStore();

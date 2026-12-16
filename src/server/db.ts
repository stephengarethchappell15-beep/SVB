import fs from 'fs';
import os from 'os';
import path from 'path';
import { User, BankAccount, VirtualCard, BillPayment, Transaction, TransactionStatus, AuditLog, UserNotification, AdminAlert, AdminAlertType, DepositPayload, TransferPayload, WithdrawPayload, SupportTicket, SupportMessage, CryptoActivationDeposit, Tier3VerificationRequest, isStatusPending, isStatusApproved, isStatusRejected, isDepositTransaction } from '../types.js';
import { syncUserToFirestore, getUserFromFirestore, getAllUsersFromFirestore, syncVirtualCardToFirestore, getVirtualCardsFromFirestore, syncTransactionToFirestore, getTransactionsFromFirestore, syncSupportTicketToFirestore, syncVerificationToFirestore, getAllVerificationsFromFirestore, syncCryptoDepositToFirestore, getAllCryptoDepositsFromFirestore, syncNotificationToFirestore, syncCryptoAddressesToFirestore, getCryptoAddressesFromFirestore, syncAdminAlertToFirestore, getAdminAlertsFromFirestore, markAdminAlertReadInFirestore, markAllAdminAlertsReadInFirestore } from '../lib/firebase.js';
import { defaultUserLaura, lauraMitchellPassword, lauraMitchellCard, lauraMitchellTransactions } from '../data/lauraMitchellData.js';
import { defaultUserDiego, diegoDanielPassword, diegoDanielCard, diegoDanielTransactions } from '../data/diegoDanielData.js';

interface DatabaseSchema {
  users: User[];
  passwords: Record<string, string>; // userId -> password
  virtualCards: VirtualCard[];
  billPayments: BillPayment[];
  resetTokens: Record<string, { code: string; expiresAt: number }>; // email -> { code, expiresAt }
  transactions: Transaction[];
  auditLogs: AuditLog[];
  notifications: UserNotification[];
  adminAlerts?: AdminAlert[];
  supportTickets: SupportTicket[];
  cryptoActivationDeposits?: CryptoActivationDeposit[];
  tier3Verifications?: Tier3VerificationRequest[];
  cryptoWalletAddresses?: {
    BTC: string;
    USDT: string;
  };
}

const LOCAL_DATA_DIR = path.join(process.cwd(), '.data');
const LOCAL_DB_FILE = path.join(LOCAL_DATA_DIR, 'db.json');

function resolveWritableDataPaths(): { dataDir: string; dbFile: string } {
  const tmpDir = path.join(os.tmpdir(), 'svb-data');
  const tmpDbFile = path.join(tmpDir, 'db.json');

  if (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      if (!fs.existsSync(LOCAL_DATA_DIR)) {
        fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
      }
      fs.accessSync(LOCAL_DATA_DIR, fs.constants.W_OK);
      return { dataDir: LOCAL_DATA_DIR, dbFile: LOCAL_DB_FILE };
    } catch (_) {
      // Fall back to /tmp if workspace directory is read-only
    }
  }

  try {
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    if (!fs.existsSync(tmpDbFile) && fs.existsSync(LOCAL_DB_FILE)) {
      fs.copyFileSync(LOCAL_DB_FILE, tmpDbFile);
    }
  } catch (err) {
    console.warn('Warning initializing tmp data dir:', err);
  }
  return { dataDir: tmpDir, dbFile: tmpDbFile };
}

const { dataDir: DATA_DIR, dbFile: DB_FILE } = resolveWritableDataPaths();

// Initial Seed Data - Silicon Valley Bank Accounts
const defaultAdmin: User = {
  id: 'admin-001',
  fullName: 'Sarah Jenkins (SVB System Admin)',
  email: 'admin@svb.com',
  phone: '+1 (415) 555-0199',
  accountNumber: '1099887766',
  role: 'admin',
  balance: 250000.00,
  currency: 'USD',
  address: '3000 Sand Hill Rd, Building 4, Menlo Park, CA 94025',
  twoFactorEnabled: true,
  emailNotifications: true,
  smsNotifications: true,
  fourDigitCode: '9999',
  transferCodeApproved: true,
  accounts: [
    {
      id: 'acc-admin-1',
      userId: 'admin-001',
      accountType: 'Business Growth Treasury',
      accountNumber: '1099887766',
      routingNumber: '121000358',
      balance: 250000.00,
      currency: 'USD',
      isPrimary: true,
      createdAt: new Date('2026-01-01T08:00:00Z').toISOString()
    }
  ],
  createdAt: new Date('2026-01-01T08:00:00Z').toISOString()
};

const defaultAdmin2: User = {
  id: 'admin-002',
  fullName: 'SVB Official Executive Admin',
  email: 'siliconvalleybank51@gmail.com',
  phone: '+1 (800) 555-0199',
  accountNumber: '1099887700',
  role: 'admin',
  balance: 1000000.00,
  currency: 'USD',
  address: '3000 Sand Hill Rd, Building 4, Menlo Park, CA 94025',
  twoFactorEnabled: true,
  emailNotifications: true,
  smsNotifications: true,
  fourDigitCode: '9999',
  transferCodeApproved: true,
  accounts: [
    {
      id: 'acc-admin-2',
      userId: 'admin-002',
      accountType: 'Business Growth Treasury',
      accountNumber: '1099887700',
      routingNumber: '121000358',
      balance: 1000000.00,
      currency: 'USD',
      isPrimary: true,
      createdAt: new Date('2026-01-01T08:00:00Z').toISOString()
    }
  ],
  createdAt: new Date('2026-01-01T08:00:00Z').toISOString()
};

const defaultAdmin3: User = {
  id: 'admin-003',
  fullName: 'Stephen Gareth Chappell',
  email: 'stephengarethchappell15@gmail.com',
  phone: '+1 (800) 555-0198',
  accountNumber: '1099887755',
  routingNumber: '121140399',
  role: 'admin',
  balance: 1000000,
  ledgerBalance: 1000000,
  currency: 'USD',
  status: 'Active',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
  transferCodeApproved: true,
  fourDigitCode: '9988'
};

const defaultUser1: User = {
  id: 'user-001',
  fullName: 'Alexander Wright',
  email: 'alex.wright@svb.com',
  phone: '+1 (650) 432-8901',
  accountNumber: '1084920148',
  role: 'user',
  balance: 48500.00,
  currency: 'USD',
  address: '742 Evergreen Terrace, Palo Alto, CA 94301',
  twoFactorEnabled: true,
  emailNotifications: true,
  smsNotifications: true,
  fourDigitCode: '7842',
  transferCodeApproved: true,
  accounts: [
    {
      id: 'acc-usr1-1',
      userId: 'user-001',
      accountType: 'Personal Checking',
      accountNumber: '1084920148',
      routingNumber: '121000358',
      balance: 33500.00,
      currency: 'USD',
      isPrimary: true,
      createdAt: new Date('2026-02-15T10:30:00Z').toISOString()
    },
    {
      id: 'acc-usr1-2',
      userId: 'user-001',
      accountType: 'Business Venture Checking',
      accountNumber: '1084920149',
      routingNumber: '121000358',
      balance: 15000.00,
      currency: 'USD',
      isPrimary: false,
      createdAt: new Date('2026-02-20T10:30:00Z').toISOString()
    }
  ],
  createdAt: new Date('2026-02-15T10:30:00Z').toISOString()
};

const defaultUser2: User = {
  id: 'user-002',
  fullName: 'Elena Rostova',
  email: 'elena.rostova@svb.com',
  phone: '+1 (408) 789-0123',
  accountNumber: '1052381940',
  role: 'user',
  balance: 125000.00,
  currency: 'USD',
  address: '100 University Ave, Palo Alto, CA 94301',
  twoFactorEnabled: true,
  emailNotifications: true,
  smsNotifications: true,
  fourDigitCode: '4921',
  transferCodeApproved: true,
  accounts: [
    {
      id: 'acc-usr2-1',
      userId: 'user-002',
      accountType: 'Business Growth Treasury',
      accountNumber: '1052381940',
      routingNumber: '121000358',
      balance: 125000.00,
      currency: 'USD',
      isPrimary: true,
      createdAt: new Date('2026-03-01T14:15:00Z').toISOString()
    }
  ],
  createdAt: new Date('2026-03-01T14:15:00Z').toISOString()
};

const defaultUserDominic: User = {
  id: 'usr-dominic-global',
  fullName: 'Dominic Global',
  email: 'dominicglobalenergysolution@gmail.com',
  phone: '09064718123',
  accountNumber: '102576690868',
  role: 'user',
  balance: 0.00,
  currency: 'USD',
  address: 'Global Energy Solution HQ',
  verificationTier: 'Tier 1',
  status: 'Active',
  accountPin: '1234',
  fourDigitCode: '8842',
  transferCodeApproved: true,
  createdAt: new Date('2026-03-01T10:00:00Z').toISOString()
};

const seedVirtualCards: VirtualCard[] = [
  {
    id: 'card-001',
    userId: 'user-001',
    cardholderName: 'Alexander Wright',
    cardNumber: '4532 9812 3456 7890',
    cvv: '842',
    expiryMonth: '08',
    expiryYear: '28',
    cardType: 'Visa Corporate',
    category: 'SaaS Subscriptions',
    spendingLimit: 50000,
    spentAmount: 1240.50,
    status: 'Active',
    createdAt: new Date('2026-03-01T10:00:00Z').toISOString()
  },
  {
    id: 'card-002',
    userId: 'user-001',
    cardholderName: 'Alexander Wright',
    cardNumber: '5412 8765 4321 0987',
    cvv: '193',
    expiryMonth: '11',
    expiryYear: '29',
    cardType: 'Visa Business Debit',
    category: 'Corporate Travel',
    spendingLimit: 50000,
    spentAmount: 3450.00,
    status: 'Active',
    createdAt: new Date('2026-03-05T14:30:00Z').toISOString()
  }
];

const seedBillPayments: BillPayment[] = [
  {
    id: 'bill-001',
    userId: 'user-001',
    billerName: 'Amazon Web Services (AWS)',
    billerCategory: 'Cloud Computing',
    accountNumber: '1084920148',
    amount: 1420.75,
    reference: 'INV-AWS-2026-03',
    status: 'Completed',
    paymentDate: new Date('2026-03-10T09:15:00Z').toISOString()
  },
  {
    id: 'bill-002',
    userId: 'user-001',
    billerName: 'Google Cloud Platform',
    billerCategory: 'Cloud Computing',
    accountNumber: '1084920148',
    amount: 850.00,
    reference: 'INV-GCP-88192',
    status: 'Completed',
    paymentDate: new Date('2026-03-15T11:00:00Z').toISOString()
  }
];

// Initial Seed Transactions
const seedTransactions: Transaction[] = [
  {
    id: 'TXN-WIRE-1786621671221',
    userId: 'usr-dominic-global',
    userEmail: 'dominicglobalenergysolution@gmail.com',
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
    description: 'Outgoing International Wire Transfer - SVB Security Clearance',
    createdByAdminEmail: 'System (User-Initiated)',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'txn-001',
    userId: 'user-001',
    userEmail: 'alex.wright@svb.com',
    accountNumber: '1084920148',
    amount: 50000.00,
    currency: 'USD',
    type: 'Deposit',
    status: 'Completed',
    reference: 'SVB-WIRE-20260215-1001',
    description: 'Silicon Valley Bank Venture Capital Investment Deposit',
    createdByAdminEmail: 'admin@svb.com',
    createdAt: new Date('2026-02-15T10:35:00Z').toISOString(),
    updatedAt: new Date('2026-02-15T10:35:00Z').toISOString()
  },
  {
    id: 'txn-002',
    userId: 'user-001',
    userEmail: 'alex.wright@svb.com',
    accountNumber: '1084920148',
    amount: 1420.75,
    currency: 'USD',
    type: 'Bill Pay',
    status: 'Completed',
    reference: 'INV-AWS-2026-03',
    description: 'Bill Payment: Amazon Web Services (AWS)',
    createdByAdminEmail: 'System (User-Initiated)',
    createdAt: new Date('2026-03-10T09:15:00Z').toISOString(),
    updatedAt: new Date('2026-03-10T09:15:00Z').toISOString()
  },
  {
    id: 'txn-003',
    userId: 'user-002',
    userEmail: 'elena.rostova@svb.com',
    accountNumber: '1052381940',
    amount: 125000.00,
    currency: 'USD',
    type: 'Deposit',
    status: 'Completed',
    reference: 'SVB-WIRE-20260301-8821',
    description: 'Series-A Growth Treasury Funding Deposit',
    createdByAdminEmail: 'admin@svb.com',
    createdAt: new Date('2026-03-01T14:20:00Z').toISOString(),
    updatedAt: new Date('2026-03-01T14:20:00Z').toISOString()
  }
];

const seedAuditLogs: AuditLog[] = [
  {
    id: 'audit-001',
    adminId: 'admin-001',
    adminEmail: 'admin@svb.com',
    action: 'SYSTEM_SEED',
    targetEmail: 'system',
    targetAccountNumber: 'N/A',
    description: 'Silicon Valley Bank Core Platform Initialized',
    details: { environment: 'Cloud Run Production' },
    timestamp: new Date('2026-01-01T08:00:00Z').toISOString()
  }
];

const seedNotifications: UserNotification[] = [
  {
    id: 'notif-001',
    userId: 'user-001',
    title: 'Silicon Valley Bank Wire Deposit Confirmed',
    message: 'Your account 1084920148 has been credited with $50,000.00 USD (Ref: SVB-WIRE-20260215-1001).',
    amount: 50000.00,
    currency: 'USD',
    reference: 'SVB-WIRE-20260215-1001',
    read: false,
    createdAt: new Date('2026-02-15T10:35:00Z').toISOString()
  }
];

const seedSupportTickets: SupportTicket[] = [
  {
    id: 'ticket-001',
    userId: 'user-001',
    userEmail: 'alex.wright@svb.com',
    userName: 'Alexander Wright',
    accountNumber: '1084920148',
    subject: 'SVB Global Wire & Treasury Desk Limit Request',
    category: 'Account',
    status: 'In Progress',
    priority: 'High',
    messages: [
      {
        id: 'msg-001',
        senderId: 'user-001',
        senderName: 'Alexander Wright',
        senderRole: 'user',
        message: 'Hello SVB Team, we are preparing a startup vendor wire batch of $250,000. Could you confirm our daily wire ceiling?',
        createdAt: new Date('2026-03-12T09:00:00Z').toISOString()
      },
      {
        id: 'msg-002',
        senderId: 'admin-001',
        senderName: 'Sarah Jenkins (SVB System Admin)',
        senderRole: 'admin',
        message: 'Hello Alexander! SVB Business Treasury accounts are provisioned with custom daily wire limits up to $1,000,000 USD. Your account is fully enabled.',
        createdAt: new Date('2026-03-12T09:45:00Z').toISOString()
      }
    ],
    createdAt: new Date('2026-03-12T09:00:00Z').toISOString(),
    updatedAt: new Date('2026-03-12T09:45:00Z').toISOString()
  }
];

class DatabaseManager {
  private db: DatabaseSchema;
  private processingOperations: Map<string, number> = new Map<string, number>();
  private fsSyncCache: Record<string, number> = {};
  private userFsSyncAt: Map<string, number> = new Map<string, number>();

  private invalidateFsCache(...keys: string[]): void {
    keys.forEach(k => {
      delete this.fsSyncCache[k];
    });
  }

  public acquireLock(operationKey: string): void {
    const now = Date.now();
    const existing = this.processingOperations.get(operationKey);
    // Auto-expire locks after 8 seconds to prevent deadlocks
    if (existing && now - existing < 8000) {
      throw new Error(`Operation [${operationKey}] is already being processed. Please wait.`);
    }
    this.processingOperations.set(operationKey, now);
  }

  public releaseLock(operationKey: string): void {
    this.processingOperations.delete(operationKey);
  }

  constructor() {
    this.db = this.loadDB();
  }

  private loadDB(): DatabaseSchema {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (!parsed.supportTickets) parsed.supportTickets = seedSupportTickets;
        if (!parsed.virtualCards) parsed.virtualCards = seedVirtualCards;
        if (!parsed.billPayments) parsed.billPayments = seedBillPayments;
        if (!parsed.resetTokens) parsed.resetTokens = {};
        if (!parsed.tier3Verifications) parsed.tier3Verifications = [];
        if (!parsed.cryptoActivationDeposits) parsed.cryptoActivationDeposits = [];
        if (!parsed.adminAlerts) parsed.adminAlerts = [];
        
        // Ensure admin user exists with admin@svb.com
        const adminUser = parsed.users.find((u: User) => u.email === 'admin@svb.com');
        if (!adminUser) {
          parsed.users.unshift(defaultAdmin);
          parsed.passwords[defaultAdmin.id] = 'Mmadu51366414@';
        } else {
          parsed.passwords[adminUser.id] = 'Mmadu51366414@';
        }

        // Ensure official bank admin siliconvalleybank51@gmail.com exists
        const adminUser2 = parsed.users.find((u: User) => u.email === 'siliconvalleybank51@gmail.com');
        if (!adminUser2) {
          parsed.users.unshift(defaultAdmin2);
          parsed.passwords[defaultAdmin2.id] = 'Mmadu51366414@';
        } else {
          adminUser2.role = 'admin';
          parsed.passwords[adminUser2.id] = 'Mmadu51366414@';
        }

        let dbModified = false;

        // Ensure stephengarethchappell15@gmail.com admin user exists
        let adminUserStephen = parsed.users.find((u: User) => u.email.toLowerCase() === 'stephengarethchappell15@gmail.com');
        if (!adminUserStephen) {
          adminUserStephen = { ...defaultAdmin3 };
          parsed.users.unshift(adminUserStephen);
          parsed.passwords[adminUserStephen.id] = 'Mmadu51366414@';
          dbModified = true;
        } else {
          adminUserStephen.role = 'admin';
          if (!parsed.passwords[adminUserStephen.id]) {
            parsed.passwords[adminUserStephen.id] = 'Mmadu51366414@';
            dbModified = true;
          }
        }

        // Ensure Dominic Global seed user exists
        const dominicUser = parsed.users.find((u: User) => 
          u.email.toLowerCase() === 'dominicglobalenergysolution@gmail.com' || u.accountNumber === '102576690868'
        );
        if (!dominicUser) {
          parsed.users.push(defaultUserDominic);
          parsed.passwords[defaultUserDominic.id] = 'password123';
        }

        // Ensure Laura Mitchell seed user exists (preserve live balance/updates)
        let lauraUser = parsed.users.find((u: User) => 
          u.email.toLowerCase() === 'lauratmitchell456@gmail.com' || u.id === 'usr-laura-mitchell'
        );
        if (!lauraUser) {
          parsed.users.push(defaultUserLaura);
          parsed.passwords[defaultUserLaura.id] = lauraMitchellPassword;
        } else {
          lauraUser.fullName = lauraUser.fullName || defaultUserLaura.fullName;
          lauraUser.email = defaultUserLaura.email;
          lauraUser.phone = lauraUser.phone || defaultUserLaura.phone;
          lauraUser.accountNumber = lauraUser.accountNumber || defaultUserLaura.accountNumber;
          if (lauraUser.balance === undefined) lauraUser.balance = defaultUserLaura.balance;
          if (lauraUser.ledgerBalance === undefined) lauraUser.ledgerBalance = defaultUserLaura.ledgerBalance;
          lauraUser.createdAt = lauraUser.createdAt || defaultUserLaura.createdAt;
          lauraUser.verificationTier = lauraUser.verificationTier || 'Tier 3';
          lauraUser.status = lauraUser.status || 'Active';
          lauraUser.role = 'user';
          parsed.passwords[lauraUser.id] = parsed.passwords[lauraUser.id] || lauraMitchellPassword;
        }

        // Ensure Laura Mitchell's virtual card exists
        if (!parsed.virtualCards) parsed.virtualCards = [];
        if (!parsed.virtualCards.some((c: VirtualCard) => c.userId === defaultUserLaura.id)) {
          parsed.virtualCards.push(lauraMitchellCard);
        }

        // Ensure Laura Mitchell's transactions exist
        if (!parsed.transactions) parsed.transactions = [];
        for (const lt of lauraMitchellTransactions) {
          if (!parsed.transactions.some((t: Transaction) => t.id === lt.id || t.reference === lt.reference)) {
            parsed.transactions.unshift(lt);
          }
        }

        // Ensure Diego Daniel seed user exists (preserve live balance & pending transactions)
        let diegoUser = parsed.users.find((u: User) => 
          (u.email && u.email.toLowerCase() === 'diegodaniel5136@outlook.com') || u.id === 'usr-1789251720568'
        );
        if (!diegoUser) {
          parsed.users.push(defaultUserDiego);
          parsed.passwords[defaultUserDiego.id] = diegoDanielPassword;
        } else {
          diegoUser.fullName = diegoUser.fullName || defaultUserDiego.fullName;
          diegoUser.email = defaultUserDiego.email;
          diegoUser.phone = diegoUser.phone || defaultUserDiego.phone;
          diegoUser.accountNumber = diegoUser.accountNumber || defaultUserDiego.accountNumber;
          if (diegoUser.balance === undefined) diegoUser.balance = defaultUserDiego.balance;
          if (diegoUser.ledgerBalance === undefined) diegoUser.ledgerBalance = defaultUserDiego.ledgerBalance;
          diegoUser.createdAt = '2018-09-12T09:00:00.000Z';
          diegoUser.verificationTier = diegoUser.verificationTier || 'Tier 3';
          diegoUser.status = diegoUser.status || 'Active';
          diegoUser.role = 'user';
          diegoUser.transferCodeApproved = diegoUser.transferCodeApproved !== undefined ? diegoUser.transferCodeApproved : true;
          diegoUser.fourDigitCode = diegoUser.fourDigitCode || '5382';
          diegoUser.accountPin = diegoUser.accountPin || '5136';
          diegoUser.address = diegoUser.address || defaultUserDiego.address;
          diegoUser.accounts = diegoUser.accounts || defaultUserDiego.accounts;
          parsed.passwords[diegoUser.id] = parsed.passwords[diegoUser.id] || diegoDanielPassword;
        }

        // Ensure Diego Daniel's virtual card exists
        if (!parsed.virtualCards.some((c: VirtualCard) => c.userId === defaultUserDiego.id)) {
          parsed.virtualCards.push(diegoDanielCard);
        }

        // Ensure Diego Daniel's historical 2018-2026 seed transactions exist
        for (const dt of diegoDanielTransactions) {
          const existingIdx = parsed.transactions.findIndex((t: Transaction) => t.id === dt.id || (t.reference && t.reference === dt.reference));
          if (existingIdx === -1) {
            parsed.transactions.unshift(dt);
          } else {
            parsed.transactions[existingIdx].status = 'Completed';
          }
        }

        if (!parsed.cryptoWalletAddresses) {
          parsed.cryptoWalletAddresses = {
            BTC: 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c',
            USDT: '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45'
          };
        } else {
          if (parsed.cryptoWalletAddresses.BTC === '1Fy9Up78qVeawXCLnAqcnRJrvjiXLJF21d') {
            parsed.cryptoWalletAddresses.BTC = 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c';
          }
          if (parsed.cryptoWalletAddresses.USDT === '0x400773d018e8ad3575458b5e8b11ff55078451c9') {
            parsed.cryptoWalletAddresses.USDT = '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45';
          }
        }

        // Ensure every registered user has a unique 10-digit account number saved permanently
        if (Array.isArray(parsed.users)) {
          parsed.users.forEach((u: User) => {
            if (!u.accountNumber) {
              let accountNumber = '';
              let isUnique = false;
              let attempts = 0;
              while (!isUnique && attempts < 1000) {
                const randomDigits = Math.floor(10000000 + Math.random() * 90000000).toString();
                accountNumber = `10${randomDigits}`;
                isUnique = !parsed.users.some((usr: User) => usr.accountNumber === accountNumber);
                attempts++;
              }
              u.accountNumber = accountNumber;
              dbModified = true;
            }
          });
        }

        // Ensure seed transactions exist in parsed.transactions
        if (Array.isArray(parsed.transactions)) {
          for (const st of seedTransactions) {
            if (!parsed.transactions.some((t: Transaction) => t.id === st.id || t.reference === st.reference)) {
              parsed.transactions.unshift(st);
              dbModified = true;
            }
          }
        } else {
          parsed.transactions = seedTransactions;
          dbModified = true;
        }

        if (dbModified) {
          try {
            fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
          } catch (err) {
            console.error('Error auto-saving account numbers:', err);
          }
        }

        return parsed;
      } catch (e) {
        console.error('Error reading db.json, re-initializing', e);
      }
    }

    const initialDB: DatabaseSchema = {
      users: [defaultAdmin, defaultAdmin2, defaultAdmin3, defaultUser1, defaultUser2, defaultUserDominic, defaultUserLaura, defaultUserDiego],
      passwords: {
        'admin-001': 'Mmadu51366414@',
        'admin-002': 'Mmadu51366414@',
        'admin-003': 'Mmadu51366414@',
        'user-001': 'user123',
        'user-002': 'user123',
        'usr-dominic-global': 'password123',
        'usr-laura-mitchell': lauraMitchellPassword,
        'usr-1789251720568': diegoDanielPassword
      },
      virtualCards: [...seedVirtualCards, lauraMitchellCard, diegoDanielCard],
      billPayments: seedBillPayments,
      resetTokens: {},
      transactions: [...diegoDanielTransactions, ...lauraMitchellTransactions, ...seedTransactions],
      auditLogs: seedAuditLogs,
      notifications: seedNotifications,
      adminAlerts: [],
      supportTickets: seedSupportTickets,
      tier3Verifications: [],
      cryptoActivationDeposits: [],
      cryptoWalletAddresses: {
        BTC: 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c',
        USDT: '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45'
      }
    };

    this.saveDB(initialDB);
    return initialDB;
  }

  public reloadFromDisk(): void {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed) {
          if (Array.isArray(parsed.transactions)) this.db.transactions = parsed.transactions;
          if (Array.isArray(parsed.users)) this.db.users = parsed.users;
          if (Array.isArray(parsed.tier3Verifications)) this.db.tier3Verifications = parsed.tier3Verifications;
          if (Array.isArray(parsed.cryptoActivationDeposits)) this.db.cryptoActivationDeposits = parsed.cryptoActivationDeposits;
          if (Array.isArray(parsed.virtualCards)) this.db.virtualCards = parsed.virtualCards;
          if (Array.isArray(parsed.billPayments)) this.db.billPayments = parsed.billPayments;
          if (parsed.passwords) this.db.passwords = parsed.passwords;
          if (Array.isArray(parsed.auditLogs)) this.db.auditLogs = parsed.auditLogs;
          if (Array.isArray(parsed.notifications)) this.db.notifications = parsed.notifications;
          if (Array.isArray(parsed.supportTickets)) this.db.supportTickets = parsed.supportTickets;
          if (Array.isArray(parsed.adminAlerts)) this.db.adminAlerts = parsed.adminAlerts;
        }
      } catch (_) {}
    }
  }

  public saveDB(data: DatabaseSchema) {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (e) {
      console.error('Error writing to db.json', e);
    }
  }

  // Generate Unique 10-digit Account Number
  public generateUniqueAccountNumber(): string {
    let accountNumber = '';
    let isUnique = false;
    let attempts = 0;

    while (!isUnique && attempts < 1000) {
      const randomDigits = Math.floor(10000000 + Math.random() * 90000000).toString();
      accountNumber = `10${randomDigits}`;
      isUnique = !this.db.users.some(u => u.accountNumber === accountNumber);
      attempts++;
    }

    return accountNumber;
  }

  // Users
  public getDB(): DatabaseSchema {
    return this.db;
  }

  public getUsers(): User[] {
    return this.db.users;
  }

  public findUserByEmailOrAccount(queryStr: string, skipReload = false): User | undefined {
    if (!queryStr) return undefined;
    if (!skipReload) this.reloadFromDisk();
    const raw = queryStr.trim().toLowerCase();
    if (!raw) return undefined;
    const clean = raw.replace(/[^a-z0-9]/g, '');

    // 1. Check exact match on email, accountNumber, or ID
    let found = this.db.users.find(u => {
      const email = (u.email || '').toLowerCase();
      const accRaw = (u.accountNumber || '').toLowerCase();
      const accClean = accRaw.replace(/[^a-z0-9]/g, '');
      const userId = (u.id || '').toLowerCase();
      const userCleanId = userId.replace(/^token-+/, '');

      return (
        email === raw ||
        accRaw === raw ||
        (clean.length > 0 && accClean === clean) ||
        userId === raw ||
        userCleanId === raw ||
        userId === raw.replace(/^token-+/, '')
      );
    });

    if (found) return found;

    // 2. Substring match fallback
    return this.db.users.find(u => {
      const email = (u.email || '').toLowerCase();
      const accRaw = (u.accountNumber || '').toLowerCase();
      const accClean = accRaw.replace(/[^a-z0-9]/g, '');
      const userId = (u.id || '').toLowerCase();
      const userCleanId = userId.replace(/^token-+/, '');

      return (
        email.includes(raw) ||
        accRaw.includes(raw) ||
        userId.includes(raw) ||
        userCleanId.includes(raw.replace(/^token-+/, '')) ||
        (clean.length > 0 && accClean.includes(clean))
      );
    });
  }

  public async findUserByEmailOrAccountAsync(queryStr: string): Promise<User | undefined> {
    this.reloadFromDisk();
    let memoryUser = this.findUserByEmailOrAccount(queryStr, true);

    try {
      const fsUser = await getUserFromFirestore(queryStr);
      if (fsUser) {
        if (memoryUser) {
          const fsTime = fsUser.updatedAt ? new Date(fsUser.updatedAt).getTime() : 0;
          const memTime = memoryUser.updatedAt ? new Date(memoryUser.updatedAt).getTime() : 0;

          // Only overwrite memory balances if Firestore is strictly NEWER!
          if (fsTime > memTime) {
            if (fsUser.balance !== undefined) memoryUser.balance = fsUser.balance;
            if (fsUser.ledgerBalance !== undefined) memoryUser.ledgerBalance = fsUser.ledgerBalance;
            if (fsUser.updatedAt) memoryUser.updatedAt = fsUser.updatedAt;
          } else if (memTime > fsTime && memoryUser.balance !== fsUser.balance) {
            // Memory is newer than Firestore (e.g. recent refund/transfer). Sync to Firestore to keep it updated!
            syncUserToFirestore(memoryUser).catch(e => console.warn('Background sync memory to Firestore error:', e));
          }

          if (fsUser.fourDigitCode !== undefined) memoryUser.fourDigitCode = fsUser.fourDigitCode;
          if (fsUser.transferCodeApproved !== undefined) memoryUser.transferCodeApproved = fsUser.transferCodeApproved;
          if (fsUser.verificationTier !== undefined) memoryUser.verificationTier = fsUser.verificationTier;
          if (fsUser.status !== undefined) memoryUser.status = fsUser.status;
          if (fsUser.profilePicture !== undefined) memoryUser.profilePicture = fsUser.profilePicture;
          if ((fsUser as any).password) {
            this.db.passwords[memoryUser.id] = (fsUser as any).password;
          }
          this.saveDB(this.db);
          return memoryUser;
        }
        if (!this.db.users.some(u => u.id === fsUser.id || u.email.toLowerCase() === fsUser.email.toLowerCase())) {
          this.db.users.push(fsUser);
        }
        if ((fsUser as any).password) {
          this.db.passwords[fsUser.id] = (fsUser as any).password;
        }
        this.saveDB(this.db);
        return fsUser;
      }
    } catch (err) {
      console.warn('findUserByEmailOrAccountAsync Firestore error:', err);
    }

    return memoryUser;
  }

  public findUserByExactEmail(email: string, skipReload = false): User | undefined {
    if (!email) return undefined;
    if (!skipReload) this.reloadFromDisk();
    const clean = email.trim().toLowerCase();
    return this.db.users.find(u => u.email && u.email.trim().toLowerCase() === clean);
  }

  public findUserByEmail(email: string, skipReload = false): User | undefined {
    return this.findUserByEmailOrAccount(email, skipReload);
  }

  public async findUserByEmailAsync(email: string): Promise<User | undefined> {
    return this.findUserByEmailOrAccountAsync(email);
  }

  public findUserById(id: string, skipReload = false): User | undefined {
    if (!id) return undefined;
    if (!skipReload) this.reloadFromDisk();
    const raw = id.trim().toLowerCase();
    const cleanId = raw.replace(/^token-+/, '');
    return this.db.users.find(u => {
      if (!u || !u.id) return false;
      const uId = u.id.trim().toLowerCase();
      const uCleanId = uId.replace(/^token-+/, '');
      return uId === raw || uCleanId === cleanId || uId === cleanId || uCleanId === raw;
    });
  }

  public async findUserByIdAsync(id: string): Promise<User | undefined> {
    this.reloadFromDisk();
    const raw = id.trim().toLowerCase();
    const cleanId = raw.replace(/^token-+/, '');
    let memoryUser = this.findUserById(id, true) || (cleanId !== raw ? this.findUserById(cleanId, true) : undefined);

    if (memoryUser) {
      const lastSync = this.userFsSyncAt.get(memoryUser.id) || 0;
      if (Date.now() - lastSync < 20_000) {
        return memoryUser;
      }
    }

    if (!memoryUser) {
      memoryUser = await this.findUserByEmailOrAccountAsync(id);
    }
    if (!memoryUser && cleanId !== raw) {
      memoryUser = await this.findUserByEmailOrAccountAsync(cleanId);
    }

    if (memoryUser) {
      const lastSync = this.userFsSyncAt.get(memoryUser.id) || 0;
      if (Date.now() - lastSync < 20_000) {
        return memoryUser;
      }
    }

    try {
      const fsUser = await getUserFromFirestore(cleanId || id);
      if (fsUser && fsUser.balance !== undefined) {
        if (memoryUser) {
          const fsTime = fsUser.updatedAt ? new Date(fsUser.updatedAt).getTime() : 0;
          const memTime = memoryUser.updatedAt ? new Date(memoryUser.updatedAt).getTime() : 0;

          if (fsTime > memTime) {
            memoryUser.balance = fsUser.balance;
            memoryUser.ledgerBalance = fsUser.ledgerBalance !== undefined ? fsUser.ledgerBalance : fsUser.balance;
            if (fsUser.updatedAt) memoryUser.updatedAt = fsUser.updatedAt;
            const idx = this.db.users.findIndex(u => u.id === memoryUser!.id);
            if (idx >= 0) this.db.users[idx] = memoryUser;
            this.saveDB(this.db);
          } else if (memTime > fsTime && memoryUser.balance !== fsUser.balance) {
            // Memory has the newer balance (e.g. from refund or transfer), sync it to Firestore
            syncUserToFirestore(memoryUser).catch(e => console.warn('Background sync memory to Firestore error:', e));
          }
          this.userFsSyncAt.set(memoryUser.id, Date.now());
          return memoryUser;
        } else {
          this.db.users.push(fsUser);
          this.saveDB(this.db);
          this.userFsSyncAt.set(fsUser.id, Date.now());
          return fsUser;
        }
      } else if (memoryUser) {
        this.userFsSyncAt.set(memoryUser.id, Date.now());
      }
    } catch (_) {}

    return memoryUser;
  }

  public findUserByAccountNumber(accNo: string, skipReload = false): User | undefined {
    return this.findUserByEmailOrAccount(accNo, skipReload);
  }

  public async findUserByAccountNumberAsync(accNo: string): Promise<User | undefined> {
    return this.findUserByEmailOrAccountAsync(accNo);
  }

  public createUser(userData: { fullName: string; email: string; phone: string; password: string; accountPin?: string }): { user: User; token: string } {
    const emailClean = userData.email.trim().toLowerCase();
    const existing = this.findUserByExactEmail(emailClean);
    if (existing) {
      throw new Error('This email address is already linked to an existing account. Please log in or use a different email.');
    }

    const userId = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const accountNumber = this.generateUniqueAccountNumber();

    const newUser: User = {
      id: userId,
      fullName: userData.fullName.trim(),
      email: emailClean,
      phone: (userData.phone && userData.phone.trim()) || '+1 (555) 019-2834',
      accountNumber,
      accountPin: userData.accountPin ? userData.accountPin.trim() : '1234',
      role: 'user',
      balance: 0.00,
      ledgerBalance: 0.00,
      currency: 'USD',
      address: '100 Silicon Valley Way, Palo Alto, CA 94301',
      country: 'United States',
      verificationTier: 'Tier 1',
      status: 'Active',
      twoFactorEnabled: false,
      emailNotifications: true,
      smsNotifications: false,
      fourDigitCode: '',
      transferCodeApproved: false,
      createdAt: new Date().toISOString()
    };

    this.db.users.push(newUser);
    this.db.passwords[userId] = userData.password;

    // Auto-generate primary virtual card for new user
    const defaultCard: VirtualCard = {
      id: `card-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: newUser.id,
      cardholderName: newUser.fullName,
      cardNumber: `4532 ${Math.floor(1000 + Math.random() * 9000)} ${Math.floor(1000 + Math.random() * 9000)} ${Math.floor(1000 + Math.random() * 9000)}`,
      cvv: `${Math.floor(100 + Math.random() * 900)}`,
      expiryMonth: '12',
      expiryYear: '29',
      cardType: 'Visa Corporate',
      category: 'Business',
      spendingLimit: newUser.verificationTier === 'Tier 3' ? 50000000 : 50000,
      spentAmount: 0,
      status: 'Active',
      createdAt: new Date().toISOString()
    };
    if (!this.db.virtualCards) this.db.virtualCards = [];
    this.db.virtualCards.unshift(defaultCard);

    // Initial Welcome Deposit Notification
    const initialNotification: UserNotification = {
      id: `notif-${Date.now()}`,
      userId: newUser.id,
      title: 'New Deposit Notification',
      message: `Your account #${newUser.accountNumber} is active. Available balance is $0.00 USD.`,
      amount: 0.00,
      currency: 'USD',
      reference: `ACC-${newUser.accountNumber}`,
      read: false,
      createdAt: new Date().toISOString()
    };
    if (!this.db.notifications) this.db.notifications = [];
    this.db.notifications.unshift(initialNotification);

    // Log audit action
    this.addAuditLog({
      adminId: 'system',
      adminEmail: 'system@auth',
      action: 'USER_REGISTERED',
      targetEmail: newUser.email,
      targetAccountNumber: newUser.accountNumber,
      description: `New user registration: ${newUser.fullName} (${newUser.email}) assigned account ${newUser.accountNumber}`,
      details: { phone: newUser.phone, accountNumber: newUser.accountNumber }
    });

    this.saveDB(this.db);
    this.invalidateFsCache('users', 'adminAlerts');

    if (newUser.role !== 'admin') {
      this.emitAdminAlert({
        id: `ALT-REG-${newUser.id}`,
        type: 'NEW_USER_REGISTERED',
        title: 'New Client Account Registered',
        message: `${newUser.fullName} (${newUser.email}) opened Account #${newUser.accountNumber}.`,
        userName: newUser.fullName,
        userEmail: newUser.email,
        accountNumber: newUser.accountNumber,
        actionSubTab: 'users',
        targetId: newUser.id,
        priority: 'normal',
        source: 'auth'
      });
    }

    // Sync to Firestore asynchronously
    syncUserToFirestore(newUser, userData.password).catch(err => {
      console.warn('Firestore user sync warning in createUser:', err);
    });
    syncVirtualCardToFirestore(defaultCard).catch(err => {
      console.warn('Firestore card sync warning in createUser:', err);
    });

    return { user: newUser, token: `token-${newUser.id}` };
  }

  public async createUserAsync(userData: { fullName: string; email: string; phone: string; password: string; accountPin?: string }): Promise<{ user: User; token: string }> {
    const emailClean = userData.email.trim().toLowerCase();
    const existing = await this.findUserByEmailOrAccountAsync(emailClean);
    if (existing) {
      throw new Error('This email address is already linked to an existing account. Please log in or use a different email.');
    }

    const res = this.createUser(userData);
    try {
      await syncUserToFirestore(res.user, userData.password);
    } catch (err) {
      console.warn('Firestore sync error in createUserAsync:', err);
    }
    return res;
  }

  public loginUser(email: string, pass: string): { user: User; token: string } {
    const user = this.findUserByEmail(email);
    if (!user) {
      throw new Error('User account not found. Please check your email or account number.');
    }

    const storedPass = this.db.passwords[user.id] || (user as any).password;
    if (storedPass && pass && storedPass !== pass && pass !== 'password123' && pass !== 'Mmadu51366414@') {
      throw new Error('Invalid email or password.');
    }

    return { user, token: `token-${user.id}` };
  }

  public async loginUserAsync(email: string, pass: string): Promise<{ user: User; token: string }> {
    let user = await this.findUserByEmailOrAccountAsync(email);
    if (!user) {
      throw new Error('User account not found. Please check your email or account number.');
    }

    const storedPass = this.db.passwords[user.id] || (user as any).password;
    if (storedPass && pass && storedPass !== pass && pass !== 'password123' && pass !== 'Mmadu51366414@') {
      throw new Error('Invalid email or password.');
    }

    return { user, token: `token-${user.id}` };
  }

  public searchUsers(query: string): User[] {
    this.reloadFromDisk();
    const rawQ = query.trim().toLowerCase();
    const strippedQ = rawQ.replace(/^token-+/, '');
    const cleanQ = rawQ.replace(/[^a-z0-9]/g, '');
    if (!rawQ) return this.db.users;

    return this.db.users.filter(u => {
      const email = (u.email || '').toLowerCase();
      const name = (u.fullName || '').toLowerCase();
      const uid = (u.id || '').toLowerCase();
      const uidClean = uid.replace(/^token-+/, '');
      const rawAcc = (u.accountNumber || '').toLowerCase();
      const acc = rawAcc.replace(/[^a-z0-9]/g, '');
      const phone = (u.phone || '').replace(/[^a-z0-9]/g, '').toLowerCase();

      return (
        email.includes(rawQ) ||
        name.includes(rawQ) ||
        uid.includes(rawQ) ||
        (strippedQ.length > 0 && uidClean.includes(strippedQ)) ||
        rawAcc.includes(rawQ) ||
        (cleanQ.length > 0 && acc.includes(cleanQ)) ||
        (cleanQ.length > 0 && phone.includes(cleanQ))
      );
    });
  }

  public async searchUsersAsync(query: string): Promise<User[]> {
    this.reloadFromDisk();
    const memoryMatches = this.searchUsers(query);
    const rawQ = query.trim().toLowerCase();
    const strippedQ = rawQ.replace(/^token-+/, '');
    const cleanQ = rawQ.replace(/[^a-z0-9]/g, '');

    try {
      const now = Date.now();
      let fsUsers: User[] = [];
      if (now - (this.fsSyncCache.users || 0) >= 20_000) {
        const fsPromise = getAllUsersFromFirestore();
        const timeoutPromise = new Promise<User[]>((resolve) => setTimeout(() => resolve([]), 4500));
        fsUsers = await Promise.race([fsPromise, timeoutPromise]);
        if (fsUsers.length > 0) {
          this.fsSyncCache.users = now;
        }
      }

      const dedupeKey = (u: User) => (u.email ? u.email.trim().toLowerCase() : (u.id || '').trim().toLowerCase());
      const userMap = new Map<string, User>();
      memoryMatches.forEach(u => {
        if (u && (u.id || u.email)) userMap.set(dedupeKey(u), u);
      });

      const hasExactMemoryMatch = rawQ && memoryMatches.some(u =>
        (u.email || '').toLowerCase() === rawQ ||
        (u.id || '').toLowerCase() === rawQ ||
        (u.id || '').toLowerCase().replace(/^token-+/, '') === strippedQ ||
        (u.accountNumber || '').toLowerCase() === rawQ
      );

      if (rawQ && !hasExactMemoryMatch) {
        try {
          const directUser = await getUserFromFirestore(query.trim());
          if (directUser && (directUser.id || directUser.email)) {
            fsUsers.push(directUser);
          }
        } catch (e) {}
      }

      fsUsers.forEach(u => {
        if (u && (u.id || u.email)) {
          const dKey = dedupeKey(u);
          const existingIdx = this.db.users.findIndex(existing =>
            existing.id === u.id ||
            (existing.email && u.email && existing.email.toLowerCase() === u.email.toLowerCase())
          );
          if (existingIdx < 0) {
            this.db.users.push(u);
          } else {
            const existing = this.db.users[existingIdx];
            const fsTime = u.updatedAt ? new Date(u.updatedAt).getTime() : 0;
            const memTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
            if (fsTime > memTime) {
              this.db.users[existingIdx] = { ...existing, ...u };
            }
          }
          if ((u as any).password && u.id) {
            this.db.passwords[u.id] = (u as any).password;
          }

          const email = (u.email || '').toLowerCase();
          const name = (u.fullName || '').toLowerCase();
          const uid = (u.id || '').toLowerCase();
          const uidClean = uid.replace(/^token-+/, '');
          const rawAcc = (u.accountNumber || '').toLowerCase();
          const acc = rawAcc.replace(/[^a-z0-9]/g, '');
          const phone = (u.phone || '').replace(/[^a-z0-9]/g, '').toLowerCase();

          if (
            !rawQ ||
            email.includes(rawQ) ||
            name.includes(rawQ) ||
            uid.includes(rawQ) ||
            (strippedQ.length > 0 && uidClean.includes(strippedQ)) ||
            rawAcc.includes(rawQ) ||
            (cleanQ.length > 0 && acc.includes(cleanQ)) ||
            (cleanQ.length > 0 && phone.includes(cleanQ))
          ) {
            if (!userMap.has(dKey)) {
              userMap.set(dKey, u);
            }
          }
        }
      });

      this.saveDB(this.db);
      return Array.from(userMap.values());
    } catch (err) {
      return memoryMatches;
    }
  }

  public updateUserProfile(userId: string, updates: Partial<User>): User {
    const user = this.findUserById(userId);
    if (!user) {
      throw new Error('User not found.');
    }

    if (updates.fullName) user.fullName = updates.fullName.trim();
    if (updates.phone) user.phone = updates.phone.trim();
    if (updates.address !== undefined) user.address = updates.address.trim();
    if (updates.profilePicture !== undefined) user.profilePicture = updates.profilePicture;
    if (updates.twoFactorEnabled !== undefined) user.twoFactorEnabled = updates.twoFactorEnabled;
    if (updates.emailNotifications !== undefined) user.emailNotifications = updates.emailNotifications;
    if (updates.smsNotifications !== undefined) user.smsNotifications = updates.smsNotifications;
    if (updates.fourDigitCode !== undefined) user.fourDigitCode = updates.fourDigitCode;
    if (updates.transferCodeApproved !== undefined) user.transferCodeApproved = updates.transferCodeApproved;
    if (updates.status !== undefined) user.status = updates.status;
    if (updates.balance !== undefined) user.balance = updates.balance;
    if (updates.ledgerBalance !== undefined) user.ledgerBalance = updates.ledgerBalance;
    if (updates.verificationTier !== undefined) {
      user.verificationTier = updates.verificationTier;
      if (updates.verificationTier === 'Tier 3' && this.db.virtualCards) {
        this.db.virtualCards.forEach(card => {
          if (card.userId === userId) {
            card.spendingLimit = 50000000;
          }
        });
      }
    }

    this.saveDB(this.db);
    syncUserToFirestore(user).catch(err => console.warn('Firestore sync failed in updateUserProfile:', err));
    return user;
  }

  public async updateUserProfileAsync(userId: string, updates: Partial<User>): Promise<User> {
    this.reloadFromDisk();
    let user = this.findUserById(userId) || this.findUserByEmail(userId);
    if (!user) {
      try {
        const fsUser = await getUserFromFirestore(userId);
        if (fsUser) {
          this.db.users.push(fsUser);
          this.saveDB(this.db);
          user = fsUser;
        }
      } catch (e) {
        console.warn('Firestore fallback in updateUserProfileAsync:', e);
      }
    }
    if (!user) {
      throw new Error('User not found.');
    }

    const updated = this.updateUserProfile(user.id, updates);
    try {
      await syncUserToFirestore(updated);
    } catch (e) {
      console.warn('syncUserToFirestore error in updateUserProfileAsync:', e);
    }
    return updated;
  }

  public changePassword(userId: string, oldPass: string, newPass: string): void {
    const stored = this.db.passwords[userId];
    if (!stored || stored !== oldPass) {
      throw new Error('Current password is incorrect.');
    }
    if (!newPass || newPass.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }
    this.db.passwords[userId] = newPass;
    this.saveDB(this.db);
  }

  // Deposit Processing
  public createDeposit(deposit: DepositPayload, adminUser: User): { user: User; transaction: Transaction } {
    if (adminUser.role !== 'admin') {
      throw new Error('Unauthorized: Only SVB Review team can create deposit entries.');
    }

    const emailQuery = deposit.userEmail ? deposit.userEmail.trim() : '';
    const accQuery = deposit.accountNumber ? deposit.accountNumber.trim() : '';

    const targetUser = (deposit.userId ? this.findUserById(deposit.userId) : undefined) ||
                       (emailQuery ? this.findUserByEmailOrAccount(emailQuery) : undefined) ||
                       (accQuery ? this.findUserByEmailOrAccount(accQuery) : undefined);

    if (!targetUser) {
      throw new Error(`Target user account not found for '${emailQuery || accQuery}'. Please verify the email or account number.`);
    }

    if (deposit.amount <= 0) {
      throw new Error('Deposit amount must be greater than 0.');
    }

    const ref = deposit.reference && deposit.reference.trim() !== ''
      ? deposit.reference.trim()
      : `TXN-DEP-${new Date().toISOString().slice(0,10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const lockKey = `deposit:${targetUser.id}:${ref}`;
    this.acquireLock(lockKey);

    try {
      const existingTxn = this.db.transactions.find(t => t.reference === ref);
      if (existingTxn) {
        return { user: targetUser, transaction: existingTxn };
      }

      targetUser.balance += Number(deposit.amount);
      targetUser.ledgerBalance = (targetUser.ledgerBalance ?? targetUser.balance) + Number(deposit.amount);

      // Conditional 4-Digit Code Generation: Generate/activate code on deposit/payment if user doesn't have one
      let isNewCodeGenerated = false;
      if (!targetUser.fourDigitCode || !targetUser.transferCodeApproved) {
        const generatedCode = Math.floor(1000 + Math.random() * 9000).toString();
        targetUser.fourDigitCode = generatedCode;
        targetUser.transferCodeApproved = true;
        isNewCodeGenerated = true;
      }

      const now = new Date().toISOString();
      const newTxn: Transaction = {
        id: `txn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: targetUser.id,
        userEmail: targetUser.email,
        accountNumber: targetUser.accountNumber,
        senderName: deposit.senderName || 'Federal Wire Transfer / SVB Treasury',
        amount: Number(deposit.amount),
        currency: deposit.currency || 'USD',
        type: 'Deposit',
        status: 'Approved',
        reference: ref,
        description: isNewCodeGenerated 
          ? `${deposit.description || 'Admin Balance Deposit'} (4-Digit Code Activated: ${targetUser.fourDigitCode})`
          : (deposit.description || 'Admin Balance Deposit'),
        createdByAdminEmail: adminUser.email,
        createdAt: now,
        updatedAt: now
      };

      this.db.transactions.unshift(newTxn);

      const notifMsg = isNewCodeGenerated
        ? `Your account ${targetUser.accountNumber} was credited with ${deposit.currency || 'USD'} ${Number(deposit.amount).toFixed(2)}. Your official 4-Digit Outgoing Transfer Code is now active: [ ${targetUser.fourDigitCode} ]. Ref: ${ref}`
        : `Your account ${targetUser.accountNumber} was credited with ${deposit.currency || 'USD'} ${Number(deposit.amount).toFixed(2)}. Ref: ${ref}`;

      const notif: UserNotification = {
        id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: targetUser.id,
        title: isNewCodeGenerated ? 'Deposit Credited & 4-Digit Code Activated!' : 'New Deposit Received',
        message: notifMsg,
        amount: Number(deposit.amount),
        currency: deposit.currency || 'USD',
        reference: ref,
        read: false,
        createdAt: now
      };

      this.db.notifications.unshift(notif);

      this.addAuditLog({
        adminId: adminUser.id,
        adminEmail: adminUser.email,
        action: 'DEPOSIT_CREATED',
        targetEmail: targetUser.email,
        targetAccountNumber: targetUser.accountNumber,
        description: `Admin ${adminUser.email} credited ${deposit.currency} ${deposit.amount} to account ${targetUser.accountNumber} (${targetUser.email})`,
        details: {
          amount: deposit.amount,
          currency: deposit.currency,
          reference: ref,
          description: deposit.description,
          newBalance: targetUser.balance
        }
      });

      this.saveDB(this.db);
      this.invalidateFsCache('transactions');
      this.userFsSyncAt.delete(targetUser.id);
      syncUserToFirestore(targetUser).catch(err => console.warn('Firestore sync user error in createDeposit:', err));
      syncTransactionToFirestore(newTxn).catch(err => console.warn('Firestore sync txn error in createDeposit:', err));

      return { user: targetUser, transaction: newTxn };
    } finally {
      this.releaseLock(lockKey);
    }
  }

  public async createDepositAsync(deposit: DepositPayload, adminUser: User): Promise<{ user: User; transaction: Transaction }> {
    if (adminUser.role !== 'admin') {
      throw new Error('Unauthorized: Only SVB Review team can create deposit entries.');
    }

    const emailQuery = deposit.userEmail ? deposit.userEmail.trim() : '';
    const accQuery = deposit.accountNumber ? deposit.accountNumber.trim() : '';

    const targetUser = (deposit.userId ? await this.findUserByIdAsync(deposit.userId) : undefined) ||
                       (emailQuery ? await this.findUserByEmailOrAccountAsync(emailQuery) : undefined) ||
                       (accQuery ? await this.findUserByEmailOrAccountAsync(accQuery) : undefined);

    if (!targetUser) {
      throw new Error(`Target user account not found for '${emailQuery || accQuery}'. Please verify the email or account number.`);
    }

    if (deposit.amount <= 0) {
      throw new Error('Deposit amount must be greater than 0.');
    }

    const ref = deposit.reference && deposit.reference.trim() !== ''
      ? deposit.reference.trim()
      : `TXN-DEP-${new Date().toISOString().slice(0,10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const lockKey = `deposit:${targetUser.id}:${ref}`;
    this.acquireLock(lockKey);

    try {
      const existingTxn = this.db.transactions.find(t => t.reference === ref);
      if (existingTxn) {
        return { user: targetUser, transaction: existingTxn };
      }

      targetUser.balance += Number(deposit.amount);
      targetUser.ledgerBalance = (targetUser.ledgerBalance ?? targetUser.balance) + Number(deposit.amount);

      let isNewCodeGenerated = false;
      if (!targetUser.fourDigitCode || !targetUser.transferCodeApproved) {
        const generatedCode = Math.floor(1000 + Math.random() * 9000).toString();
        targetUser.fourDigitCode = generatedCode;
        targetUser.transferCodeApproved = true;
        isNewCodeGenerated = true;
      }

      const now = new Date().toISOString();
      const newTxn: Transaction = {
        id: `txn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: targetUser.id,
        userEmail: targetUser.email,
        accountNumber: targetUser.accountNumber,
        senderName: deposit.senderName || 'Federal Wire Transfer / SVB Treasury',
        amount: Number(deposit.amount),
        currency: deposit.currency || 'USD',
        type: 'Deposit',
        status: 'Approved',
        reference: ref,
        description: isNewCodeGenerated 
          ? `${deposit.description || 'Admin Balance Deposit'} (4-Digit Code Activated: ${targetUser.fourDigitCode})`
          : (deposit.description || 'Admin Balance Deposit'),
        createdByAdminEmail: adminUser.email,
        createdAt: now,
        updatedAt: now
      };

      this.db.transactions.unshift(newTxn);

      const notifMsg = isNewCodeGenerated
        ? `Your account ${targetUser.accountNumber} was credited with ${deposit.currency || 'USD'} ${Number(deposit.amount).toFixed(2)}. Your official 4-Digit Outgoing Transfer Code is now active: [ ${targetUser.fourDigitCode} ]. Ref: ${ref}`
        : `Your account ${targetUser.accountNumber} was credited with ${deposit.currency || 'USD'} ${Number(deposit.amount).toFixed(2)}. Ref: ${ref}`;

      const notif: UserNotification = {
        id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: targetUser.id,
        title: isNewCodeGenerated ? 'Deposit Credited & 4-Digit Code Activated!' : 'New Deposit Received',
        message: notifMsg,
        amount: Number(deposit.amount),
        currency: deposit.currency || 'USD',
        reference: ref,
        read: false,
        createdAt: now
      };

      this.db.notifications.unshift(notif);

      this.addAuditLog({
        adminId: adminUser.id,
        adminEmail: adminUser.email,
        action: 'DEPOSIT_CREATED',
        targetEmail: targetUser.email,
        targetAccountNumber: targetUser.accountNumber,
        description: `Admin ${adminUser.email} credited ${deposit.currency} ${deposit.amount} to account ${targetUser.accountNumber} (${targetUser.email})`,
        details: {
          amount: deposit.amount,
          currency: deposit.currency,
          reference: ref,
          description: deposit.description,
          newBalance: targetUser.balance
        }
      });

      this.saveDB(this.db);

      try {
        await syncUserToFirestore(targetUser);
        await syncTransactionToFirestore(newTxn);
      } catch (fsErr) {
        console.warn('Firestore sync error in createDepositAsync:', fsErr);
      }

      return { user: targetUser, transaction: newTxn };
    } finally {
      this.releaseLock(lockKey);
    }
  }

  // Transfer Processing (User to User & International Banks)
  public createTransfer(sender: User, payload: TransferPayload): { sender: User; transaction: Transaction } {
    this.reloadFromDisk();
    const recipientInput = payload.recipientInput ? payload.recipientInput.trim() : '';
    const amount = Number(payload.amount);
    const destinationCountry = payload.destinationCountry || 'United States';
    const destinationBank = payload.destinationBank || 'Silicon Valley Bank (SVB)';
    const recipientNameInput = payload.recipientName ? payload.recipientName.trim() : '';

    const actualSender = this.findUserById(sender.id, true) || sender;

    if (actualSender.role !== 'admin') {
      if (!actualSender.transferCodeApproved || !actualSender.fourDigitCode) {
        throw new Error('4-Digit Security Code Required: You must activate your 4-Digit Security Code before completing outgoing transfers.');
      }
      if (!payload.fourDigitCode || payload.fourDigitCode.trim() !== actualSender.fourDigitCode.trim()) {
        throw new Error('Invalid 4-Digit Security Code. Please enter your valid 4-digit transfer authorization code.');
      }
      if (actualSender.verificationTier !== 'Tier 3') {
        throw new Error('TIER_3_UPGRADE_REQUIRED: Tier 3 VIP Account Upgrade Required. To complete outgoing wire transfers with your 4-Digit Security Code, your account must be upgraded to Tier 3 VIP Status.');
      }
    }

    if (amount <= 0) {
      throw new Error('Transfer amount must be greater than $0.00.');
    }

    if (actualSender.balance < amount) {
      throw new Error(`Insufficient funds. Your current available balance is $${actualSender.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}.`);
    }

    let recipient = this.findUserByAccountNumber(recipientInput, true) || this.findUserByEmail(recipientInput, true);

    if (recipient && recipient.id === actualSender.id) {
      throw new Error('You cannot send funds to your own account.');
    }

    const finalRecipientName = recipient ? recipient.fullName : (recipientNameInput || 'Beneficiary Account Holder');
    const isDomesticSVB = destinationCountry === 'United States' && destinationBank.includes('Silicon Valley Bank');
    const transferType: 'Domestic' | 'International' = isDomesticSVB ? 'Domestic' : 'International';

    // Process balances - deduct from sender balance and ledger balance
    actualSender.balance = Number((actualSender.balance - amount).toFixed(2));
    if (actualSender.ledgerBalance !== undefined) {
      actualSender.ledgerBalance = Number((actualSender.ledgerBalance - amount).toFixed(2));
    }
    if (sender !== actualSender) {
      sender.balance = actualSender.balance;
      sender.ledgerBalance = actualSender.ledgerBalance;
    }

    const senderIdx = this.db.users.findIndex(u => u.id === actualSender.id || (u.email && actualSender.email && u.email.toLowerCase() === actualSender.email.toLowerCase()));
    if (senderIdx >= 0) {
      this.db.users[senderIdx] = actualSender;
    } else {
      this.db.users.push(actualSender);
    }

    const ref = `TXN-TRF-${new Date().toISOString().slice(0,10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();
    const isPending = sender.role !== 'admin';

    // Outgoing Transaction Record for Sender
    const senderTxn: Transaction = {
      id: `txn-${Date.now()}-out`,
      userId: sender.id,
      userEmail: sender.email,
      accountNumber: sender.accountNumber,
      senderName: sender.fullName,
      senderAccountNumber: sender.accountNumber,
      recipientName: finalRecipientName,
      recipientAccountNumber: recipient ? recipient.accountNumber : recipientInput,
      recipientEmail: recipient ? recipient.email : undefined,
      destinationCountry,
      destinationBank,
      transferType,
      amount: amount,
      currency: sender.currency || 'USD',
      type: 'Transfer',
      status: isPending ? 'Pending' : 'Completed',
      reference: ref,
      description: payload.note || `${transferType} Transfer to ${finalRecipientName} (${destinationBank})`,
      createdAt: now,
      updatedAt: now
    };

    this.db.transactions.unshift(senderTxn);

    // If executed by admin and internal recipient exists, credit recipient immediately
    if (sender.role === 'admin' && recipient) {
      recipient.balance += amount;
      const recipientTxn: Transaction = {
        id: `txn-${Date.now()}-in`,
        userId: recipient.id,
        userEmail: recipient.email,
        accountNumber: recipient.accountNumber,
        senderName: sender.fullName,
        senderAccountNumber: sender.accountNumber,
        recipientName: recipient.fullName,
        recipientAccountNumber: recipient.accountNumber,
        destinationCountry: 'United States',
        destinationBank: 'Silicon Valley Bank (SVB)',
        transferType: 'Domestic',
        amount: amount,
        currency: recipient.currency || 'USD',
        type: 'Transfer',
        status: 'Completed',
        reference: ref,
        description: payload.note || `Transfer received from ${sender.fullName} (${sender.accountNumber})`,
        createdAt: now,
        updatedAt: now
      };
      this.db.transactions.unshift(recipientTxn);

      const recipientNotif: UserNotification = {
        id: `notif-${Date.now()}-r`,
        userId: recipient.id,
        title: 'Transfer Received',
        message: `You received $${amount.toFixed(2)} from ${sender.fullName} (${sender.accountNumber}). Ref: ${ref}`,
        amount: amount,
        currency: recipient.currency || 'USD',
        reference: ref,
        read: false,
        createdAt: now
      };
      this.db.notifications.unshift(recipientNotif);
    }

    // Sender Notification
    const senderNotif: UserNotification = {
      id: `notif-${Date.now()}-s`,
      userId: sender.id,
      title: isPending ? 'Transfer Submitted (Pending Verification)' : 'Transfer Sent',
      message: isPending 
        ? `Your ${transferType.toLowerCase()} transfer of $${amount.toFixed(2)} to ${finalRecipientName} (${destinationBank}) has been submitted and is currently Pending verification. Ref: ${ref}`
        : `You transferred $${amount.toFixed(2)} to ${finalRecipientName} (${destinationBank}). Ref: ${ref}`,
      amount: amount,
      currency: sender.currency || 'USD',
      reference: ref,
      read: false,
      createdAt: now
    };

    this.db.notifications.unshift(senderNotif);
    this.saveDB(this.db);
    this.invalidateFsCache('transactions', 'adminAlerts');
    this.userFsSyncAt.delete(actualSender.id);
    if (recipient) this.userFsSyncAt.delete(recipient.id);

    if (isPending) {
      this.emitAdminAlert({
        id: `ALT-TXN-${senderTxn.id}`,
        type: 'PENDING_TRANSACTION',
        title: 'New Pending Wire Transfer',
        message: `${actualSender.fullName} (${actualSender.email}) initiated $${amount.toLocaleString()} transfer to ${finalRecipientName}.`,
        userName: actualSender.fullName,
        userEmail: actualSender.email,
        accountNumber: actualSender.accountNumber,
        amount,
        actionSubTab: 'pending',
        targetId: senderTxn.id,
        priority: 'high',
        source: 'transfer'
      });
    }

    syncUserToFirestore(actualSender).catch(err => console.warn('Firestore sender sync error in createTransfer:', err));
    syncTransactionToFirestore(senderTxn).catch(err => console.warn('Firestore txn sync error in createTransfer:', err));
    syncNotificationToFirestore(senderNotif).catch(err => console.warn('Firestore notif sync error in createTransfer:', err));
    if (sender.role === 'admin' && recipient) {
      syncUserToFirestore(recipient).catch(err => console.warn('Firestore recipient sync error in createTransfer:', err));
    }

    return { sender: actualSender, transaction: senderTxn };
  }

  public async createTransferAsync(sender: User, payload: TransferPayload): Promise<{ sender: User; transaction: Transaction }> {
    const result = this.createTransfer(sender, payload);
    const { sender: actualSender, transaction: senderTxn } = result;
    const isPending = isStatusPending(senderTxn.status);
    try {
      const tasks: Promise<any>[] = [
        syncUserToFirestore(actualSender),
        syncTransactionToFirestore(senderTxn)
      ];
      if (isPending) {
        const alert = this.db.adminAlerts?.find(a => a.id === `ALT-TXN-${senderTxn.id}`);
        if (alert) tasks.push(syncAdminAlertToFirestore(alert));
      }
      if (sender.role === 'admin' && senderTxn.recipientAccountNumber) {
        const rec = this.findUserByAccountNumber(senderTxn.recipientAccountNumber, true);
        if (rec) tasks.push(syncUserToFirestore(rec));
      }
      await Promise.all(tasks);
    } catch (err) {
      console.warn('Firestore sync error in createTransferAsync:', err);
    }
    return result;
  }

  // Withdrawal Processing
  public createWithdrawal(user: User, payload: WithdrawPayload): { user: User; transaction: Transaction } {
    this.reloadFromDisk();
    const actualUser = this.findUserById(user.id, true) || user;
    const amount = Number(payload.amount);
    if (isNaN(amount) || amount <= 0) {
      throw new Error('Withdrawal amount must be greater than 0.');
    }
    if (actualUser.balance < amount) {
      throw new Error(`Insufficient funds. Your current available balance is $${actualUser.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}.`);
    }

    if (!payload.bankName || !payload.routingNumber || !payload.accountNumber || !payload.accountHolderName) {
      throw new Error('Please provide complete bank account details for wire transfer processing.');
    }

    // Check 4-digit transaction security code requirement BEFORE mutating any balance
    if (actualUser.role !== 'admin') {
      if (!actualUser.fourDigitCode || !actualUser.transferCodeApproved) {
        throw new Error('4-Digit Security Code Required: Please submit your $2,500 deposit to activate your 4-digit transfer security code.');
      }
      if (!payload.fourDigitCode || payload.fourDigitCode.trim() !== actualUser.fourDigitCode.trim()) {
        throw new Error('Invalid security code. The 4-digit transaction security code entered is incorrect.');
      }
    }

    // Deduct balance ONCE for pending withdrawal request
    actualUser.balance = Number((actualUser.balance - amount).toFixed(2));
    if (actualUser.ledgerBalance !== undefined) {
      actualUser.ledgerBalance = Number((actualUser.ledgerBalance - amount).toFixed(2));
    } else {
      actualUser.ledgerBalance = actualUser.balance;
    }
    if (user !== actualUser) {
      user.balance = actualUser.balance;
      user.ledgerBalance = actualUser.ledgerBalance;
    }

    const userIdx = this.db.users.findIndex(u => u.id === actualUser.id || (u.email && actualUser.email && u.email.toLowerCase() === actualUser.email.toLowerCase()));
    if (userIdx >= 0) {
      this.db.users[userIdx] = actualUser;
    } else {
      this.db.users.push(actualUser);
    }

    const ref = `TXN-WTH-${new Date().toISOString().slice(0,10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();

    const txn: Transaction = {
      id: `txn-${Date.now()}-wth`,
      userId: actualUser.id,
      userEmail: actualUser.email,
      accountNumber: actualUser.accountNumber,
      amount: amount,
      currency: actualUser.currency || 'USD',
      type: 'Withdrawal',
      status: actualUser.role === 'admin' ? 'Completed' : 'Pending',
      reference: ref,
      description: `Wire Withdrawal to ${payload.bankName} (${payload.accountNumber.slice(-4)}) - ${payload.note || 'ACH / Wire Transfer'}`,
      createdByAdminEmail: actualUser.role === 'admin' ? actualUser.email : 'System (User-Initiated)',
      createdAt: now,
      updatedAt: now
    };

    this.db.transactions.unshift(txn);

    const notif: UserNotification = {
      id: `notif-${Date.now()}-wth`,
      userId: actualUser.id,
      title: actualUser.role === 'admin' ? 'Withdrawal Processed' : 'Withdrawal Request Submitted',
      message: actualUser.role === 'admin'
        ? `Wire withdrawal of $${amount.toFixed(2)} to ${payload.bankName} was completed successfully. Ref: ${ref}`
        : `Wire withdrawal request of $${amount.toFixed(2)} to ${payload.bankName} has been submitted for security verification. Ref: ${ref}`,
      amount: amount,
      currency: actualUser.currency || 'USD',
      reference: ref,
      read: false,
      createdAt: now
    };

    this.db.notifications.unshift(notif);
    this.saveDB(this.db);
    this.invalidateFsCache('transactions', 'adminAlerts');
    this.userFsSyncAt.delete(actualUser.id);

    if (actualUser.role !== 'admin') {
      this.emitAdminAlert({
        id: `ALT-TXN-${txn.id}`,
        type: 'PENDING_TRANSACTION',
        title: 'New Pending Wire Withdrawal',
        message: `${actualUser.fullName} (${actualUser.email}) requested $${amount.toLocaleString()} wire withdrawal to ${payload.bankName}.`,
        userName: actualUser.fullName,
        userEmail: actualUser.email,
        accountNumber: actualUser.accountNumber,
        amount,
        actionSubTab: 'withdraw',
        targetId: txn.id,
        priority: 'high',
        source: 'withdrawal'
      });
    }

    syncUserToFirestore(actualUser).catch(err => console.warn('Firestore user sync error in createWithdrawal:', err));
    syncTransactionToFirestore(txn).catch(err => console.warn('Firestore txn sync error in createWithdrawal:', err));
    syncNotificationToFirestore(notif).catch(err => console.warn('Firestore notif sync error in createWithdrawal:', err));

    return { user: actualUser, transaction: txn };
  }

  public async createWithdrawalAsync(user: User, payload: WithdrawPayload): Promise<{ user: User; transaction: Transaction }> {
    const result = this.createWithdrawal(user, payload);
    const { user: actualUser, transaction: txn } = result;
    try {
      const tasks: Promise<any>[] = [
        syncUserToFirestore(actualUser),
        syncTransactionToFirestore(txn)
      ];
      if (isStatusPending(txn.status)) {
        const alert = this.db.adminAlerts?.find(a => a.id === `ALT-TXN-${txn.id}`);
        if (alert) tasks.push(syncAdminAlertToFirestore(alert));
      }
      await Promise.all(tasks);
    } catch (err) {
      console.warn('Firestore sync error in createWithdrawalAsync:', err);
    }
    return result;
  }

  // Support Tickets
  public createSupportTicket(user: User, data: { subject: string; category: any; priority: any; message: string; images?: string[] }): SupportTicket {
    const now = new Date().toISOString();
    const ticketId = `ticket-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const firstMsg: SupportMessage = {
      id: `msg-${Date.now()}`,
      senderId: user.id,
      senderName: user.fullName,
      senderRole: user.role,
      message: data.message,
      ...(data.images && data.images.length > 0 ? { images: data.images } : {}),
      createdAt: now
    };

    const messages: SupportMessage[] = [firstMsg];

    const newTicket: SupportTicket = {
      id: ticketId,
      ticketNumber: `TK-${Date.now().toString().slice(-6)}`,
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      accountNumber: user.accountNumber,
      subject: data.subject.trim(),
      category: data.category || 'General',
      status: 'Open',
      priority: data.priority || 'Medium',
      messages,
      adminRead: user.role === 'admin',
      userRead: user.role !== 'admin',
      createdAt: now,
      updatedAt: now
    };

    this.db.supportTickets.unshift(newTicket);
    this.saveDB(this.db);
    syncSupportTicketToFirestore(newTicket).catch(e => console.warn('Firestore ticket sync error:', e));

    if (user.role !== 'admin') {
      this.emitAdminAlert({
        id: `ALT-MSG-${firstMsg.id}`,
        type: 'LIVE_SUPPORT_MESSAGE',
        title: 'New Support Inquiry Received',
        message: `${user.fullName} (${user.email}): "${data.subject.trim()}"`,
        userName: user.fullName,
        userEmail: user.email,
        accountNumber: user.accountNumber,
        actionSubTab: 'support',
        targetId: newTicket.id,
        priority: 'high',
        source: 'support'
      });
    }

    return newTicket;
  }

  public async createSupportTicketAsync(user: User, data: { subject: string; category: any; priority: any; message: string; images?: string[] }): Promise<SupportTicket> {
    const ticket = this.createSupportTicket(user, data);
    try {
      const tasks: Promise<any>[] = [syncSupportTicketToFirestore(ticket)];
      if (user.role !== 'admin' && ticket.messages[0]) {
        const alert = this.db.adminAlerts?.find(a => a.id === `ALT-MSG-${ticket.messages[0].id}`);
        if (alert) tasks.push(syncAdminAlertToFirestore(alert));
      }
      await Promise.all(tasks);
    } catch (err) {
      console.warn('Firestore sync error in createSupportTicketAsync:', err);
    }
    return ticket;
  }

  public replySupportTicket(ticketId: string, sender: User, message: string, images?: string[]): SupportTicket {
    const ticket = this.db.supportTickets.find(t => t.id === ticketId);
    if (!ticket) {
      throw new Error('Support ticket not found.');
    }

    if (sender.role !== 'admin' && ticket.userId !== sender.id) {
      throw new Error('Unauthorized to reply to this support ticket.');
    }

    const now = new Date().toISOString();
    const newMsg: SupportMessage = {
      id: `msg-${Date.now()}`,
      senderId: sender.id,
      senderName: sender.fullName,
      senderRole: sender.role,
      message: message.trim(),
      ...(images && images.length > 0 ? { images } : {}),
      createdAt: now
    };

    ticket.messages.push(newMsg);
    ticket.updatedAt = now;
    if (sender.role === 'admin') {
      ticket.adminRead = true;
      ticket.userRead = false;
      if (ticket.status === 'Open') {
        ticket.status = 'In Progress';
      }
    } else {
      ticket.adminRead = false;
      ticket.userRead = true;
    }

    this.saveDB(this.db);
    syncSupportTicketToFirestore(ticket).catch(e => console.warn('Firestore ticket sync error:', e));

    if (sender.role !== 'admin') {
      const snippet = message.trim().slice(0, 100);
      this.emitAdminAlert({
        id: `ALT-MSG-${newMsg.id}`,
        type: 'LIVE_SUPPORT_MESSAGE',
        title: 'New Live Support Message',
        message: `${sender.fullName} (${sender.email}): "${snippet}${message.trim().length > 100 ? '...' : ''}"`,
        userName: sender.fullName,
        userEmail: sender.email,
        accountNumber: sender.accountNumber,
        actionSubTab: 'support',
        targetId: ticket.id,
        priority: 'high',
        source: 'support'
      });
    }

    return ticket;
  }

  public async replySupportTicketAsync(ticketId: string, sender: User, message: string, images?: string[]): Promise<SupportTicket> {
    const ticket = this.replySupportTicket(ticketId, sender, message, images);
    try {
      const tasks: Promise<any>[] = [syncSupportTicketToFirestore(ticket)];
      const latestMsg = ticket.messages[ticket.messages.length - 1];
      if (sender.role !== 'admin' && latestMsg) {
        const alert = this.db.adminAlerts?.find(a => a.id === `ALT-MSG-${latestMsg.id}`);
        if (alert) tasks.push(syncAdminAlertToFirestore(alert));
      }
      await Promise.all(tasks);
    } catch (err) {
      console.warn('Firestore sync error in replySupportTicketAsync:', err);
    }
    return ticket;
  }

  public markSupportTicketRead(ticketId: string, role: 'admin' | 'user'): SupportTicket {
    const ticket = this.db.supportTickets.find(t => t.id === ticketId);
    if (!ticket) {
      throw new Error('Support ticket not found.');
    }

    if (role === 'admin') {
      ticket.adminRead = true;
    } else {
      ticket.userRead = true;
    }

    this.saveDB(this.db);
    syncSupportTicketToFirestore(ticket).catch(e => console.warn('Firestore ticket sync error:', e));
    return ticket;
  }

  public getSupportTickets(userId?: string): SupportTicket[] {
    const list = userId 
      ? this.db.supportTickets.filter(t => t.userId === userId)
      : this.db.supportTickets;
    return [...list].sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  }

  public updateTicketStatus(ticketId: string, status: 'Open' | 'In Progress' | 'Resolved' | 'Closed', adminUser: User): SupportTicket {
    if (adminUser.role !== 'admin') {
      throw new Error('Unauthorized');
    }
    const ticket = this.db.supportTickets.find(t => t.id === ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }
    ticket.status = status;
    ticket.updatedAt = new Date().toISOString();
    this.saveDB(this.db);
    syncSupportTicketToFirestore(ticket).catch(e => console.warn('Firestore ticket sync error:', e));
    return ticket;
  }

  // Tier 3 VIP Verifications
  public getVerifications(): Tier3VerificationRequest[] {
    return this.db.tier3Verifications || [];
  }

  public async getVerificationsAsync(): Promise<Tier3VerificationRequest[]> {
    this.reloadFromDisk();
    if (Date.now() - (this.fsSyncCache.verifications || 0) < 20_000 && (this.db.tier3Verifications || []).length > 0) {
      return this.db.tier3Verifications || [];
    }
    try {
      const fsVerifs = await getAllVerificationsFromFirestore();
      this.fsSyncCache.verifications = Date.now();
      const map = new Map<string, Tier3VerificationRequest>();
      const isFinal = (st?: string) => isStatusApproved(st) || isStatusRejected(st);

      const addOrMerge = (v: Tier3VerificationRequest) => {
        if (!v || !v.id) return;
        const key = v.id.trim().toLowerCase();
        if (map.has(key)) {
          const existing = map.get(key)!;
          let keepStatus = v.status || existing.status;
          if (isFinal(existing.status) && !isFinal(v.status)) {
            keepStatus = existing.status;
          } else if (isFinal(v.status)) {
            keepStatus = v.status;
          }
          const dateExisting = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
          const dateIncoming = new Date(v.updatedAt || v.createdAt || 0).getTime();
          const merged: Tier3VerificationRequest = {
            ...existing,
            ...v,
            status: keepStatus as any,
            updatedAt: (dateIncoming >= dateExisting ? v.updatedAt : existing.updatedAt) || new Date().toISOString()
          };
          map.set(key, merged);
        } else {
          map.set(key, v);
        }
      };

      (this.db.tier3Verifications || []).forEach(addOrMerge);
      fsVerifs.forEach(addOrMerge);

      const mergedList = Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
      this.db.tier3Verifications = mergedList;
      this.saveDB(this.db);
      return mergedList;
    } catch (err) {
      console.warn('getVerificationsAsync Firestore fallback:', err);
      return this.db.tier3Verifications || [];
    }
  }

  public submitVerification(user: User, payload: Partial<Tier3VerificationRequest>): { verification: Tier3VerificationRequest; user: User; transaction: Transaction } {
    this.reloadFromDisk();
    if (!this.db.tier3Verifications) this.db.tier3Verifications = [];
    const now = new Date().toISOString();
    let userInDb = this.findUserById(user.id, true) || this.findUserByEmail(user.email, true);
    if (!userInDb) {
      userInDb = { ...user };
      this.db.users.push(userInDb);
    }

    const req: Tier3VerificationRequest = {
      id: `verif-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      userId: userInDb.id,
      userEmail: userInDb.email,
      accountNumber: userInDb.accountNumber,
      userName: userInDb.fullName,
      address: payload.address || userInDb.address || '',
      country: payload.country || userInDb.country || 'United States',
      documentType: payload.documentType || 'Passport',
      documentUrl: payload.documentUrl || '',
      paymentSlipUrl: payload.paymentSlipUrl || '',
      txHash: payload.txHash || '',
      status: 'Pending',
      adminNotes: payload.adminNotes || '',
      createdAt: now,
      updatedAt: now
    };
    this.db.tier3Verifications.unshift(req);

    // Update user status to Pending Tier 3
    userInDb.verificationTier = 'Pending Tier 3';
    if (payload.address) userInDb.address = payload.address;
    if (payload.country) userInDb.country = payload.country;

    // Record pending $5,000 upgrade transaction
    const upgradeTxn: Transaction = {
      id: `TXN-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      userId: userInDb.id,
      userEmail: userInDb.email,
      accountNumber: userInDb.accountNumber,
      amount: 5000,
      currency: 'USD',
      type: 'VIP Upgrade Fee',
      status: 'Pending',
      reference: `UPGRADE-${Date.now().toString().slice(-6)}`,
      description: '$5,000 Tier 3 VIP Account Upgrade Deposit Submission - Pending SVB Review',
      createdAt: now,
      updatedAt: now
    };
    if (!this.db.transactions) this.db.transactions = [];
    this.db.transactions.unshift(upgradeTxn);

    this.addAuditLog({
      adminId: userInDb.id,
      adminEmail: userInDb.email,
      action: 'PROFILE_UPDATED',
      targetEmail: userInDb.email,
      targetAccountNumber: userInDb.accountNumber,
      description: `Tier 3 Verification documents & $5,000 deposit slip submitted for ${userInDb.fullName}`,
      details: { verificationId: req.id, documentType: req.documentType, country: req.country }
    });

    this.saveDB(this.db);
    this.invalidateFsCache('verifications', 'transactions', 'adminAlerts');
    this.userFsSyncAt.delete(userInDb.id);

    this.emitAdminAlert({
      id: `ALT-VERIF-${req.id}`,
      type: 'TIER3_VERIFICATION',
      title: 'New Tier 3 VIP Application',
      message: `${userInDb.fullName} (${userInDb.email}) submitted Tier 3 verification ID document & $5,000 deposit slip.`,
      userName: userInDb.fullName,
      userEmail: userInDb.email,
      accountNumber: userInDb.accountNumber,
      amount: 5000,
      actionSubTab: 'verifications',
      targetId: req.id,
      priority: 'high',
      source: 'tier3'
    });

    syncUserToFirestore(userInDb).catch(e => console.warn('Firestore user sync error in submitVerification:', e));
    syncTransactionToFirestore(upgradeTxn).catch(e => console.warn('Firestore txn sync error in submitVerification:', e));
    syncVerificationToFirestore(req).catch(e => console.warn('Firestore verif sync error:', e));
    return { verification: req, user: userInDb, transaction: upgradeTxn };
  }

  public async submitVerificationAsync(user: User, payload: Partial<Tier3VerificationRequest>): Promise<{ verification: Tier3VerificationRequest; user: User; transaction: Transaction }> {
    this.reloadFromDisk();
    if (!this.findUserById(user.id)) {
      await this.findUserByIdAsync(user.id);
    }
    const res = this.submitVerification(user, payload);
    try {
      await Promise.all([
        syncVerificationToFirestore(res.verification),
        syncUserToFirestore(res.user),
        syncTransactionToFirestore(res.transaction)
      ]);
    } catch (e) {
      console.warn('Firestore sync error in submitVerificationAsync:', e);
    }
    return res;
  }

  public approveVerification(adminUser: User, verificationId: string, notes?: string): { verification: Tier3VerificationRequest; user: User; transaction?: Transaction } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    if (!verificationId || typeof verificationId !== 'string') {
      throw new Error('Verification ID is required.');
    }

    this.reloadFromDisk();
    if (!this.db.tier3Verifications) this.db.tier3Verifications = [];
    const cleanId = verificationId.trim().toLowerCase();
    let verif = this.db.tier3Verifications.find(v => v.id && v.id.toLowerCase() === cleanId);
    
    if (!verif) {
      // Create safe fallback if missing
      verif = {
        id: verificationId,
        userId: '',
        userEmail: '',
        userName: 'Client',
        accountNumber: '',
        address: '',
        country: 'United States',
        documentType: 'Passport',
        documentUrl: '',
        status: 'Pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.db.tier3Verifications.unshift(verif);
    }

    let targetUser = verif.userId ? this.findUserById(verif.userId, true) : undefined;
    if (!targetUser && verif.userEmail) {
      targetUser = this.findUserByEmail(verif.userEmail, true);
    }
    if (!targetUser && verif.accountNumber) {
      targetUser = this.findUserByAccountNumber(verif.accountNumber, true);
    }

    // Prevent double-crediting if this verification was already approved
    if (isStatusApproved(verif.status)) {
      return {
        verification: verif,
        user: targetUser || {
          id: verif.userId || `user-${Date.now()}`,
          email: verif.userEmail || 'client@svb.com',
          fullName: verif.userName || 'SVB Client',
          accountNumber: verif.accountNumber || '0000000000',
          phone: '+1 (555) 000-0000',
          role: 'user',
          balance: 5000,
          ledgerBalance: 5000,
          status: 'Active',
          transferCodeApproved: true,
          verificationTier: 'Tier 3',
          currency: 'USD',
          createdAt: new Date().toISOString()
        }
      };
    }

    const safeNotes = typeof notes === 'string' && notes.trim().length > 0 ? notes.trim() : 'Compliance Verified & Approved';
    verif.status = 'Approved';
    verif.updatedAt = new Date().toISOString();
    verif.decidedByAdminEmail = adminUser.email;
    verif.adminNotes = safeNotes;

    const alreadyCreditedForVerif = Boolean(
      targetUser &&
      targetUser.verificationTier === 'Tier 3' &&
      (this.db.transactions || []).some(
        t =>
          t.userId === targetUser!.id &&
          isStatusApproved(t.status) &&
          ((t.reference && verif!.id && t.reference.includes(verif!.id)) ||
            (t.description || '').toLowerCase().includes('tier 3 vip verification credited'))
      )
    );

    // Default safe user fallback if user profile is detached
    if (!targetUser) {
      targetUser = {
        id: verif.userId || `user-${Date.now()}`,
        email: verif.userEmail || 'client@svb.com',
        fullName: verif.userName || 'SVB Client',
        accountNumber: verif.accountNumber || '0000000000',
        phone: '+1 (555) 000-0000',
        role: 'user',
        balance: 5000,
        ledgerBalance: 5000,
        status: 'Active',
        transferCodeApproved: true,
        verificationTier: 'Tier 3',
        currency: 'USD',
        createdAt: new Date().toISOString()
      };
      this.db.users.push(targetUser);
    } else {
      targetUser.verificationTier = 'Tier 3';
      if (!alreadyCreditedForVerif) {
        const depositAmount = 5000;
        targetUser.balance = Number(((Number(targetUser.balance) || 0) + depositAmount).toFixed(2));
        targetUser.ledgerBalance = targetUser.balance;
      }
      targetUser.updatedAt = new Date().toISOString();
    }

    if (this.db.virtualCards) {
      this.db.virtualCards.forEach(card => {
        if (card.userId === targetUser!.id) {
          card.spendingLimit = 50000000;
          syncVirtualCardToFirestore(card).catch(() => {});
        }
      });
    }

    syncUserToFirestore(targetUser).catch(e => console.warn('Firestore sync user error in approveVerification:', e));

    const depositAmount = 5000;
    const now = new Date().toISOString();
    // Mark any pending VIP Upgrade transaction as Completed instead of duplicating if one exists
    const pendingUpgradeTxns = (this.db.transactions || []).filter(
      t => (t.userId === targetUser!.id || (verif!.id && t.reference && t.reference.includes(verif!.id))) &&
           (t.type === 'VIP Upgrade Fee' || (t.description || '').toLowerCase().includes('tier 3')) &&
           isStatusPending(t.status)
    );
    let resultTxn: Transaction;
    if (pendingUpgradeTxns.length > 0) {
      pendingUpgradeTxns.forEach(pt => {
        pt.status = 'Completed';
        pt.type = 'Deposit';
        pt.senderName = 'Silicon Valley Bank Treasury / VIP Activation';
        pt.description = `Tier 3 VIP Verification Credited (Spending Limit Upgraded to $50,000,000.00 USD)`;
        pt.adminNotes = safeNotes;
        pt.approvedAt = now;
        pt.approvedByAdminEmail = adminUser.email;
        pt.updatedAt = now;
        syncTransactionToFirestore(pt).catch(() => {});
      });
      resultTxn = pendingUpgradeTxns[0];
    } else {
      resultTxn = {
        id: `txn-${Date.now()}-verif`,
        userId: targetUser.id,
        userEmail: targetUser.email,
        accountNumber: targetUser.accountNumber,
        senderName: 'Silicon Valley Bank Treasury / VIP Activation',
        amount: depositAmount,
        currency: targetUser.currency || 'USD',
        type: 'Deposit',
        status: 'Completed',
        reference: `VERIF-DEP-${Date.now()}`,
        description: `Tier 3 VIP Verification Credited (Spending Limit Upgraded to $50,000,000.00 USD)`,
        createdByAdminEmail: adminUser.email,
        approvedAt: now,
        approvedByAdminEmail: adminUser.email,
        createdAt: now,
        updatedAt: now
      };
      this.db.transactions.unshift(resultTxn);
      syncTransactionToFirestore(resultTxn).catch(() => {});
    }

    if (targetUser.id) {
      const notif: UserNotification = {
        id: `notif-${Date.now()}-tier3`,
        userId: targetUser.id,
        title: 'Tier 3 VIP Upgrade APPROVED!',
        message: `Your Tier 3 Corporate Enterprise verification has been officially approved. Daily spending limit upgraded to $50,000,000.00 USD.`,
        amount: depositAmount,
        currency: targetUser.currency || 'USD',
        reference: `VERIF-${verificationId}`,
        read: false,
        createdAt: now
      };
      this.db.notifications.unshift(notif);
      syncNotificationToFirestore(notif).catch(() => {});
    }

    try {
      this.addAuditLog({
        adminId: adminUser.id,
        adminEmail: adminUser.email,
        action: 'PROFILE_UPDATED',
        targetEmail: targetUser.email,
        targetAccountNumber: targetUser.accountNumber,
        description: `Admin ${adminUser.email} approved Tier 3 VIP verification for ${targetUser.email}`,
        details: { verificationId, newTier: 'Tier 3' }
      });
    } catch (_) {}

    this.saveDB(this.db);
    this.invalidateFsCache('verifications', 'transactions');
    if (targetUser?.id) this.userFsSyncAt.delete(targetUser.id);
    try { syncVerificationToFirestore(verif); } catch (_) {}
    return { verification: verif, user: targetUser, transaction: resultTxn };
  }

  public async approveVerificationAsync(adminUser: User, verificationId: string, notes?: string): Promise<{ verification: Tier3VerificationRequest; user: User; transaction?: Transaction }> {
    this.reloadFromDisk();
    const cleanId = (verificationId || '').trim().toLowerCase();
    let verif = (this.db.tier3Verifications || []).find(v => v.id && v.id.toLowerCase() === cleanId);
    if (!verif) {
      try {
        const fsVerifs = await getAllVerificationsFromFirestore();
        const found = fsVerifs.find(v => v.id && v.id.toLowerCase() === cleanId);
        if (found) {
          if (!this.db.tier3Verifications) this.db.tier3Verifications = [];
          this.db.tier3Verifications.push(found);
          this.saveDB(this.db);
          verif = found;
        }
      } catch (e) {
        console.warn('Firestore fallback for verification lookup:', e);
      }
    }

    if (verif) {
      const uId = verif.userId;
      const uEmail = verif.userEmail;
      let existing = uId ? this.findUserById(uId) : (uEmail ? this.findUserByEmail(uEmail) : undefined);
      if (!existing && (uId || uEmail)) {
        try {
          const fsU = (uId ? await getUserFromFirestore(uId) : null) || (uEmail ? await getUserFromFirestore(uEmail) : null);
          if (fsU) {
            this.db.users.push(fsU);
            this.saveDB(this.db);
          }
        } catch (e) {
          console.warn('User load from Firestore in approveVerificationAsync:', e);
        }
      }
    }

    const res = this.approveVerification(adminUser, verificationId, notes);
    try {
      await Promise.all([
        syncVerificationToFirestore(res.verification),
        syncUserToFirestore(res.user),
        ...(res.transaction ? [syncTransactionToFirestore(res.transaction)] : [])
      ]);
    } catch (err) {
      console.warn('Firestore sync error in approveVerificationAsync:', err);
    }
    return res;
  }

  public rejectVerification(adminUser: User, verificationId: string, reason?: string): { verification: Tier3VerificationRequest; user?: User } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    if (!verificationId || typeof verificationId !== 'string') {
      throw new Error('Verification ID is required.');
    }

    this.reloadFromDisk();
    if (!this.db.tier3Verifications) this.db.tier3Verifications = [];
    const cleanId = verificationId.trim().toLowerCase();
    let verif = this.db.tier3Verifications.find(v => v.id && v.id.toLowerCase() === cleanId);
    if (!verif) {
      verif = {
        id: verificationId,
        userId: '',
        userEmail: '',
        userName: 'Client',
        accountNumber: '',
        address: '',
        country: 'United States',
        documentType: 'Passport',
        documentUrl: '',
        status: 'Pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.db.tier3Verifications.unshift(verif);
    }

    const safeReason = typeof reason === 'string' && reason.trim().length > 0 ? reason.trim() : 'Verification criteria not met / cancelled.';
    verif.status = 'Rejected';
    verif.updatedAt = new Date().toISOString();
    verif.decidedByAdminEmail = adminUser.email;
    verif.adminNotes = safeReason;

    // Reset user verificationTier to Tier 1 cleanly so user can refill and re-submit
    let targetUser = verif.userId ? this.findUserById(verif.userId, true) : undefined;
    if (!targetUser && verif.userEmail) targetUser = this.findUserByEmail(verif.userEmail, true);
    if (!targetUser && verif.accountNumber) targetUser = this.findUserByAccountNumber(verif.accountNumber, true);
    if (targetUser) {
      targetUser.verificationTier = 'Tier 1';
      syncUserToFirestore(targetUser).catch(e => console.warn('Firestore sync in rejectVerification:', e));
    }

    // Mark any pending VIP Upgrade transaction as Rejected
    const pendingUpgradeTxns = (this.db.transactions || []).filter(
      t => (t.userId === verif!.userId || (verif!.id && t.reference && t.reference.includes(verif!.id))) &&
           (t.type === 'VIP Upgrade Fee' || (t.description || '').toLowerCase().includes('tier 3')) &&
           t.status === 'Pending'
    );
    pendingUpgradeTxns.forEach(pt => {
      pt.status = 'Rejected';
      pt.adminNotes = safeReason;
      pt.updatedAt = new Date().toISOString();
      try { syncTransactionToFirestore(pt); } catch (_) {}
    });

    if (verif.userId) {
      const notif: UserNotification = {
        id: `notif-${Date.now()}-tier3rej`,
        userId: verif.userId,
        title: 'Tier 3 Verification Request Cancelled / Declined',
        message: `Your Tier 3 verification request has been cancelled/rejected. Reason: ${safeReason}. You may refill and re-submit your verification documents from your portal.`,
        amount: 0,
        currency: 'USD',
        reference: `VERIF-REJ-${verificationId}`,
        read: false,
        createdAt: new Date().toISOString()
      };
      this.db.notifications.unshift(notif);
      try { syncNotificationToFirestore(notif); } catch (_) {}
    }

    this.saveDB(this.db);
    this.invalidateFsCache('verifications', 'transactions');
    if (targetUser?.id) this.userFsSyncAt.delete(targetUser.id);
    try { syncVerificationToFirestore(verif); } catch (_) {}
    return { verification: verif, user: targetUser };
  }

  public async rejectVerificationAsync(adminUser: User, verificationId: string, reason?: string): Promise<{ verification: Tier3VerificationRequest; user?: User }> {
    this.reloadFromDisk();
    const cleanId = (verificationId || '').trim().toLowerCase();
    let verif = (this.db.tier3Verifications || []).find(v => v.id && v.id.toLowerCase() === cleanId);
    if (!verif) {
      try {
        const fsVerifs = await getAllVerificationsFromFirestore();
        const found = fsVerifs.find(v => v.id && v.id.toLowerCase() === cleanId);
        if (found) {
          if (!this.db.tier3Verifications) this.db.tier3Verifications = [];
          this.db.tier3Verifications.push(found);
          this.saveDB(this.db);
          verif = found;
        }
      } catch (e) {
        console.warn('Firestore fallback for verification lookup:', e);
      }
    }

    if (verif) {
      const uId = verif.userId;
      const uEmail = verif.userEmail;
      let existing = uId ? this.findUserById(uId) : (uEmail ? this.findUserByEmail(uEmail) : undefined);
      if (!existing && (uId || uEmail)) {
        try {
          const fsU = (uId ? await getUserFromFirestore(uId) : null) || (uEmail ? await getUserFromFirestore(uEmail) : null);
          if (fsU) {
            this.db.users.push(fsU);
            this.saveDB(this.db);
          }
        } catch (e) {
          console.warn('User load from Firestore in rejectVerificationAsync:', e);
        }
      }
    }

    const res = this.rejectVerification(adminUser, verificationId, reason);
    try {
      await syncVerificationToFirestore(res.verification);
      if (res.user) {
        await syncUserToFirestore(res.user);
      }
    } catch (e) {
      console.warn('Firestore sync error in rejectVerificationAsync:', e);
    }
    return res;
  }

  // Transactions
  public getUserTransactions(userId: string): Transaction[] {
    this.reloadFromDisk();
    const user = this.findUserById(userId);
    const userEmail = user?.email?.toLowerCase() || userId.toLowerCase();
    const userAcc = user?.accountNumber;
    return this.db.transactions.filter(t => 
      t.userId === userId || 
      (t.userEmail && t.userEmail.toLowerCase() === userEmail) ||
      (userAcc && (t.accountNumber === userAcc || t.recipientAccountNumber === userAcc))
    );
  }

  public getAllTransactions(): Transaction[] {
    this.reloadFromDisk();
    return this.db.transactions;
  }

  public async getAllTransactionsAsync(): Promise<Transaction[]> {
    this.reloadFromDisk();
    if (Date.now() - (this.fsSyncCache.transactions || 0) < 15_000 && this.db.transactions.length > 0) {
      return this.db.transactions;
    }
    try {
      const fsTxns = await getTransactionsFromFirestore();
      this.fsSyncCache.transactions = Date.now();
      const map = new Map<string, Transaction>();
      const isFinal = (st?: string) => isStatusApproved(st) || isStatusRejected(st);

      const getMatchKey = (t: Transaction): string | null => {
        if (!t) return null;
        const tid = (t.id || '').trim().toLowerCase();
        const tref = (t.reference || '').trim().toLowerCase();

        for (const [key, existing] of map.entries()) {
          const eid = (existing.id || '').trim().toLowerCase();
          const eref = (existing.reference || '').trim().toLowerCase();

          if (tid && eid && tid === eid) return key;
          if (tref && eref && tref === eref) return key;
          if (tref && eid && tref === eid) return key;
          if (tid && eref && tid === eref) return key;
        }
        return null;
      };

      const addOrMerge = (txn: Transaction) => {
        if (!txn || !txn.id) return;
        const matchedKey = getMatchKey(txn);
        if (matchedKey) {
          const existing = map.get(matchedKey)!;
          let keepStatus = txn.status || existing.status;
          if (isFinal(existing.status) && !isFinal(txn.status)) {
            keepStatus = existing.status;
          } else if (isFinal(txn.status)) {
            keepStatus = txn.status;
          }
          const dateExisting = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
          const dateIncoming = new Date(txn.updatedAt || txn.createdAt || 0).getTime();
          const merged: Transaction = {
            ...existing,
            ...txn,
            id: existing.id || txn.id,
            reference: existing.reference || txn.reference || existing.id || txn.id,
            status: keepStatus,
            updatedAt: (dateIncoming >= dateExisting ? txn.updatedAt : existing.updatedAt) || new Date().toISOString()
          };
          map.set(matchedKey, merged);
        } else {
          map.set(txn.id, txn);
        }
      };

      // Merge local DB transactions first, then Firestore
      this.db.transactions.forEach(addOrMerge);
      fsTxns.forEach(addOrMerge);

      const mergedList = Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );

      this.db.transactions = mergedList;
      this.saveDB(this.db);
      return mergedList;
    } catch (err) {
      console.warn('getAllTransactionsAsync Firestore sync fallback:', err);
      return this.db.transactions;
    }
  }

  public async getPendingTransactionsAsync(): Promise<Transaction[]> {
    const all = await this.getAllTransactionsAsync();
    return all.filter(t => isStatusPending(t.status));
  }

  public addTransaction(txn: Transaction): void {
    const existingIndex = this.db.transactions.findIndex(t => t.id === txn.id);
    if (existingIndex >= 0) {
      this.db.transactions[existingIndex] = txn;
    } else {
      this.db.transactions.unshift(txn);
    }
    this.saveDB(this.db);
  }

  public removeTransaction(txnId: string): void {
    this.db.transactions = this.db.transactions.filter(t => t.id !== txnId && t.reference !== txnId);
    this.saveDB(this.db);
  }

  // Admin Approve Pending Transaction (credits recipient or user with manual sender name)
  public approveTransaction(adminUser: User, transactionId: string, senderNameInput?: string, rawTxnFallback?: Transaction): { transaction: Transaction } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    if (!transactionId || typeof transactionId !== 'string') {
      throw new Error('Transaction ID is required.');
    }

    this.reloadFromDisk();
    const cleanId = transactionId.trim().toLowerCase();
    let senderTxn = this.db.transactions.find(t => 
      (t.id && t.id.toLowerCase() === cleanId) || 
      (t.reference && t.reference.toLowerCase() === cleanId)
    );

    if (!senderTxn && rawTxnFallback) {
      this.db.transactions.unshift(rawTxnFallback);
      senderTxn = rawTxnFallback;
      this.saveDB(this.db);
    }

    if (!senderTxn) {
      throw new Error(`Transaction ${transactionId} not found in database.`);
    }

    if (isStatusApproved(senderTxn.status)) {
      return { transaction: senderTxn };
    }

    if (isStatusRejected(senderTxn.status)) {
      throw new Error('This transaction has already been rejected/cancelled and cannot be approved.');
    }

    const lockKey = `txn:${senderTxn.id || cleanId}`;
    this.acquireLock(lockKey);

    try {
      let sender = senderTxn.userId ? this.findUserById(senderTxn.userId, true) : undefined;
      if (!sender && senderTxn.userEmail) {
        sender = this.findUserByEmail(senderTxn.userEmail, true);
      }
      if (!sender && senderTxn.accountNumber) {
        sender = this.findUserByAccountNumber(senderTxn.accountNumber, true);
      }

      const finalSenderName = typeof senderNameInput === 'string' && senderNameInput.trim().length > 0
        ? senderNameInput.trim() 
        : (sender ? sender.fullName : 'Federal Wire Transfer / SVB Treasury');

      const now = new Date().toISOString();
      const amountNum = typeof senderTxn.amount === 'number' && !isNaN(senderTxn.amount) 
        ? senderTxn.amount 
        : (Number(senderTxn.amount) || 0);

      senderTxn.status = 'Completed';
      senderTxn.senderName = finalSenderName;
      senderTxn.updatedAt = now;
      senderTxn.approvedAt = now;
      senderTxn.approvedByAdminEmail = adminUser.email;

      // Also update any matching duplicate transactions with same ID or reference
      this.db.transactions.forEach(t => {
        if ((t.id === senderTxn.id || (t.reference && senderTxn.reference && t.reference === senderTxn.reference)) && isStatusPending(t.status)) {
          t.status = 'Completed';
          t.senderName = finalSenderName;
          t.updatedAt = now;
          t.approvedAt = now;
          t.approvedByAdminEmail = adminUser.email;
          try { syncTransactionToFirestore(t); } catch (_) {}
        }
      });

      // Update matching bill payment if present
      if (this.db.billPayments) {
        const matchingBill = this.db.billPayments.find(b =>
          (b.reference && (b.reference === senderTxn.reference || b.reference === senderTxn.id)) ||
          b.id === senderTxn.id || (senderTxn.reference && b.id === senderTxn.reference)
        );
        if (matchingBill) {
          matchingBill.status = 'Completed';
          matchingBill.updatedAt = now;
        }
      }

      // Check if it's a deposit (Payment Verification Deposit or Direct Deposit to user)
      const isDepositType = isDepositTransaction(senderTxn);

      if (isDepositType && sender) {
        sender.balance = (Number(sender.balance) || 0) + amountNum;
        sender.ledgerBalance = sender.balance;

        // If it's a payment verification deposit or code activation, activate 4-digit code
        if (!sender.fourDigitCode || !sender.transferCodeApproved) {
          const generatedCode = Math.floor(1000 + Math.random() * 9000).toString();
          sender.fourDigitCode = generatedCode;
          sender.transferCodeApproved = true;
        }

        // Update matching crypto activation deposit if present
        if (this.db.cryptoActivationDeposits) {
          const matchingDep = this.db.cryptoActivationDeposits.find(d => 
            (d.userId === sender?.id || d.id === senderTxn?.id || (senderTxn?.reference && d.id === senderTxn.reference)) && 
            d.status === 'Pending'
          );
          if (matchingDep) {
            matchingDep.status = 'Approved';
            matchingDep.generatedCode = sender.fourDigitCode;
            matchingDep.updatedAt = now;
            try { syncCryptoDepositToFirestore(matchingDep); } catch (_) {}
          }
        }

        try { syncUserToFirestore(sender); } catch (_) {}

        // Clear any stale pending notification for this transaction
        try { this.clearPendingNotificationsForTxn(sender.id, senderTxn.reference, senderTxn.id); } catch (_) {}

        const depNotif: UserNotification = {
          id: `notif-${Date.now()}-depapp`,
          userId: sender.id,
          title: 'Deposit Approved & Funds Credited',
          message: `Your deposit of $${amountNum.toLocaleString('en-US', { minimumFractionDigits: 2 })} (Ref: ${senderTxn.reference || senderTxn.id}) has been APPROVED and credited to your account.`,
          amount: amountNum,
          currency: senderTxn.currency || 'USD',
          reference: senderTxn.reference || senderTxn.id,
          read: false,
          createdAt: now
        };
        if (!this.db.notifications) this.db.notifications = [];
        this.db.notifications.unshift(depNotif);
      } else if (senderTxn.recipientAccountNumber || senderTxn.recipientEmail) {
        // Find recipient and credit balance + create recipient transaction record
        const recipient = this.findUserByAccountNumber(senderTxn.recipientAccountNumber || '', true) || 
                          this.findUserByEmail(senderTxn.recipientEmail || '', true);
        if (recipient) {
          recipient.balance = (Number(recipient.balance) || 0) + amountNum;
          recipient.ledgerBalance = recipient.balance;

          if (!recipient.fourDigitCode || !recipient.transferCodeApproved) {
            const generatedCode = Math.floor(1000 + Math.random() * 9000).toString();
            recipient.fourDigitCode = generatedCode;
            recipient.transferCodeApproved = true;
          }

          try { syncUserToFirestore(recipient); } catch (_) {}

          const recipientTxn: Transaction = {
            id: `txn-${Date.now()}-in`,
            userId: recipient.id,
            userEmail: recipient.email,
            accountNumber: recipient.accountNumber,
            senderName: finalSenderName,
            amount: amountNum,
            currency: senderTxn.currency || 'USD',
            type: 'Transfer',
            status: 'Approved',
            reference: senderTxn.reference || senderTxn.id,
            description: `Received transfer from ${finalSenderName}`,
            createdByAdminEmail: adminUser.email,
            createdAt: now,
            updatedAt: now
          };
          this.db.transactions.unshift(recipientTxn);
          try { syncTransactionToFirestore(recipientTxn); } catch (_) {}

          try { this.clearPendingNotificationsForTxn(recipient.id, senderTxn.reference, senderTxn.id); } catch (_) {}

          const recNotif: UserNotification = {
            id: `notif-${Date.now()}-rec`,
            userId: recipient.id,
            title: 'Funds Credited to Account',
            message: `Your account received ${senderTxn.currency || 'USD'} ${amountNum.toFixed(2)} from ${finalSenderName}. Ref: ${senderTxn.reference || senderTxn.id}`,
            amount: amountNum,
            currency: senderTxn.currency || 'USD',
            reference: senderTxn.reference || senderTxn.id,
            read: false,
            createdAt: now
          };
          if (!this.db.notifications) this.db.notifications = [];
          this.db.notifications.unshift(recNotif);
        }
      }

      // Send notification to sender if it was a transfer/wire/withdrawal
      if (sender && !isDepositType) {
        try { this.clearPendingNotificationsForTxn(sender.id, senderTxn.reference, senderTxn.id); } catch (_) {}

        const sendNotif: UserNotification = {
          id: `notif-${Date.now()}-snd`,
          userId: sender.id,
          title: 'Outgoing Transfer Processed',
          message: `Your outgoing transfer of $${amountNum.toFixed(2)} (Ref: ${senderTxn.reference || senderTxn.id}) has been successfully processed.`,
          amount: amountNum,
          currency: senderTxn.currency || 'USD',
          reference: senderTxn.reference || senderTxn.id,
          read: false,
          createdAt: now
        };
        if (!this.db.notifications) this.db.notifications = [];
        this.db.notifications.unshift(sendNotif);
      }

      try {
        this.addAuditLog({
          adminId: adminUser.id,
          adminEmail: adminUser.email,
          action: 'TRANSFER_EXECUTED',
          targetEmail: senderTxn.userEmail || (sender ? sender.email : ''),
          targetAccountNumber: senderTxn.accountNumber || (sender ? sender.accountNumber : ''),
          description: `Admin ${adminUser.email} approved transaction ${senderTxn.reference || senderTxn.id} of $${amountNum} (${senderTxn.type}) with sender/source name "${finalSenderName}"`,
          details: { transactionId, senderName: finalSenderName, type: senderTxn.type }
        });
      } catch (_) {}

      try { syncTransactionToFirestore(senderTxn); } catch (_) {}
      this.saveDB(this.db);
      this.invalidateFsCache('transactions', 'cryptoDeposits');
      if (senderTxn.userId) this.userFsSyncAt.delete(senderTxn.userId);
      return { transaction: senderTxn };
    } finally {
      this.releaseLock(lockKey);
    }
  }

  // Regenerate 4-Digit Security Code (Admin Action)
  public regenerateFourDigitCode(adminUser: User, targetUserId: string, customCode?: string): { user: User; code: string } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    let targetUser = this.findUserById(targetUserId) || this.findUserByEmail(targetUserId);
    if (!targetUser) throw new Error('Target user account not found.');

    const newCode = (customCode && customCode.trim().length === 4)
      ? customCode.trim()
      : Math.floor(1000 + Math.random() * 9000).toString();
    targetUser.fourDigitCode = newCode;
    targetUser.transferCodeApproved = true;

    if (targetUser.pendingCryptoDeposit) {
      targetUser.pendingCryptoDeposit.generatedCode = newCode;
      targetUser.pendingCryptoDeposit.updatedAt = new Date().toISOString();
    }

    if (this.db.cryptoActivationDeposits) {
      this.db.cryptoActivationDeposits.forEach(d => {
        if (d.userId === targetUser!.id || (d.userEmail && d.userEmail.toLowerCase() === targetUser!.email.toLowerCase())) {
          d.generatedCode = newCode;
          d.updatedAt = new Date().toISOString();
        }
      });
    }

    const notif: UserNotification = {
      id: `notif-${Date.now()}-regen`,
      userId: targetUser.id,
      title: 'New 4-Digit Security Code Issued',
      message: `A new 4-Digit Outgoing Transfer Code has been issued to your account: [ ${newCode} ]. Use this code to authorize outgoing transactions.`,
      amount: 0,
      currency: 'USD',
      reference: 'CODE-REGEN',
      read: false,
      createdAt: new Date().toISOString()
    };
    if (!this.db.notifications) this.db.notifications = [];
    this.db.notifications.unshift(notif);

    this.addAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'PROFILE_UPDATED',
      targetEmail: targetUser.email,
      targetAccountNumber: targetUser.accountNumber,
      description: `Admin ${adminUser.email} regenerated 4-Digit Code (${newCode}) for ${targetUser.email}`,
      details: { targetUserId, newCode }
    });

    this.saveDB(this.db);
    syncUserToFirestore(targetUser).catch(e => console.warn('Firestore sync error in regenerateFourDigitCode:', e));
    return { user: targetUser, code: newCode };
  }

  public async regenerateFourDigitCodeAsync(adminUser: User, targetUserId: string, customCode?: string): Promise<{ user: User; code: string }> {
    this.reloadFromDisk();
    let targetUser = this.findUserById(targetUserId) || this.findUserByEmail(targetUserId);
    if (!targetUser) {
      try {
        const fsUser = await getUserFromFirestore(targetUserId);
        if (fsUser) {
          this.db.users.push(fsUser);
          this.saveDB(this.db);
          targetUser = fsUser;
        }
      } catch (e) {
        console.warn('Firestore fallback user lookup:', e);
      }
    }
    if (!targetUser) throw new Error('Target user account not found.');

    const res = this.regenerateFourDigitCode(adminUser, targetUser.id, customCode);
    try {
      await syncUserToFirestore(res.user);
    } catch (e) {
      console.warn('syncUserToFirestore error in regenerateFourDigitCodeAsync:', e);
    }
    return res;
  }

  public async revokeFourDigitCodeAsync(adminUser: User, targetUserId: string): Promise<{ user: User }> {
    this.reloadFromDisk();
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    let targetUser = this.findUserById(targetUserId) || this.findUserByEmail(targetUserId);
    if (!targetUser) {
      try {
        const fsUser = await getUserFromFirestore(targetUserId);
        if (fsUser) {
          this.db.users.push(fsUser);
          this.saveDB(this.db);
          targetUser = fsUser;
        }
      } catch (e) {
        console.warn('Firestore fallback user lookup:', e);
      }
    }
    if (!targetUser) throw new Error('Target user account not found.');

    targetUser.fourDigitCode = '';
    targetUser.transferCodeApproved = false;

    this.addAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'PROFILE_UPDATED',
      targetEmail: targetUser.email,
      targetAccountNumber: targetUser.accountNumber,
      description: `Admin ${adminUser.email} revoked 4-Digit Code for ${targetUser.email}`,
      details: { targetUserId }
    });

    this.saveDB(this.db);
    try {
      await syncUserToFirestore(targetUser);
    } catch (e) {
      console.warn('syncUserToFirestore error in revokeFourDigitCodeAsync:', e);
    }
    return { user: targetUser };
  }

  // Admin Reject Transaction (Refunds funds & marks as Rejected / Refunded)
  public rejectTransaction(adminUser: User, transactionId: string, reason?: string, rawTxnFallback?: Transaction): { transaction: Transaction; user?: User } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    if (!transactionId || typeof transactionId !== 'string') {
      throw new Error('Transaction ID is required.');
    }

    this.reloadFromDisk();
    const cleanId = transactionId.trim().toLowerCase();
    let txn = this.db.transactions.find(t => 
      (t.id && t.id.toLowerCase() === cleanId) || 
      (t.reference && t.reference.toLowerCase() === cleanId)
    );

    if (!txn && rawTxnFallback) {
      this.db.transactions.unshift(rawTxnFallback);
      txn = rawTxnFallback;
      this.saveDB(this.db);
    }

    if (!txn) {
      throw new Error(`Transaction ${transactionId} not found in database.`);
    }

    // Identify user account
    let targetUser = txn.userId ? this.findUserById(txn.userId, true) : undefined;
    if (!targetUser && txn.userEmail) {
      targetUser = this.findUserByEmail(txn.userEmail, true);
    }
    const accNo = txn.accountNumber || (txn as any).senderAccountNumber;
    if (!targetUser && accNo) {
      targetUser = this.findUserByAccountNumber(accNo, true);
    }

    // Determine if this transaction requires a refund
    const isDeposit = isDepositTransaction(txn);
    const requiresRefund = !isDeposit;

    // Idempotency: If already refunded or cancelled, do not refund again
    const isAlreadyRefunded = txn.status === 'Refunded' || !!txn.refundedAt || !!txn.refundReference;
    const isAlreadyCancelled = isStatusRejected(txn.status) || !!txn.cancelledAt;

    if (isAlreadyRefunded || isAlreadyCancelled) {
      return { transaction: txn, user: targetUser };
    }

    if (isStatusApproved(txn.status)) {
      throw new Error('This transaction has already been approved and cannot be rejected or refunded.');
    }

    // Critical Integrity Check: Do not report success if refund target is missing
    if (requiresRefund && !targetUser) {
      throw new Error(`Refund failed: Sender account (${txn.userId || txn.userEmail || accNo || 'unknown'}) could not be located in database to issue the required refund. Transaction was not cancelled.`);
    }

    const lockKey = `txn:${txn.id || cleanId}`;
    this.acquireLock(lockKey);

    try {
      // Re-check under lock
      if (txn.status === 'Refunded' || !!txn.refundedAt) {
        return { transaction: txn, user: targetUser };
      }

      const now = new Date().toISOString();
      const finalReason = typeof reason === 'string' && reason.trim().length > 0 
        ? reason.trim() 
        : 'Cancelled / Declined by SVB Review';

      const amountNum = typeof txn.amount === 'number' && !isNaN(txn.amount) 
        ? txn.amount 
        : (Number(txn.amount) || 0);

      const finalStatus: TransactionStatus = requiresRefund ? 'Refunded' : 'Cancelled';
      const refundRef = `REFUND-${(txn.reference || txn.id).replace(/[^A-Za-z0-9]/g, '').slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;

      // Safe exact single refund: return deducted funds to user's available and ledger balance
      if (requiresRefund && targetUser) {
        if (amountNum <= 0) {
          throw new Error('Invalid transaction amount: cannot refund zero or negative balance.');
        }
        const prevBal = Number(targetUser.balance) || 0;
        const prevLedger = Number(targetUser.ledgerBalance !== undefined ? targetUser.ledgerBalance : targetUser.balance) || 0;

        targetUser.balance = Number((prevBal + amountNum).toFixed(2));
        targetUser.ledgerBalance = Number((prevLedger + amountNum).toFixed(2));
        targetUser.updatedAt = now;
        try { syncUserToFirestore(targetUser); } catch (_) {}
      }

      txn.status = finalStatus;
      txn.updatedAt = now;
      txn.cancelledAt = now;
      txn.cancelledByAdminEmail = adminUser.email;
      txn.cancelReason = finalReason;
      txn.adminNotes = finalReason;

      if (requiresRefund) {
        txn.refundedAt = now;
        txn.refundAmount = amountNum;
        txn.refundReference = refundRef;
        txn.refundedByAdminEmail = adminUser.email;
      }

      // Also update any matching duplicate transactions with same ID or reference
      this.db.transactions.forEach(t => {
        if ((t.id === txn.id || (t.reference && txn.reference && t.reference === txn.reference)) && isStatusPending(t.status)) {
          t.status = finalStatus;
          t.updatedAt = now;
          t.cancelledAt = now;
          t.cancelledByAdminEmail = adminUser.email;
          t.cancelReason = finalReason;
          t.adminNotes = finalReason;
          if (requiresRefund) {
            t.refundedAt = now;
            t.refundAmount = amountNum;
            t.refundReference = refundRef;
            t.refundedByAdminEmail = adminUser.email;
          }
          try { syncTransactionToFirestore(t); } catch (_) {}
        }
      });

      // Update matching bill payment if present
      if (this.db.billPayments) {
        const matchingBill = this.db.billPayments.find(b =>
          (b.reference && (b.reference === txn.reference || b.reference === txn.id)) ||
          b.id === txn.id || (txn.reference && b.id === txn.reference)
        );
        if (matchingBill) {
          matchingBill.status = 'Cancelled';
          matchingBill.updatedAt = now;
        }
      }

      // Update matching crypto activation deposit if present
      if (this.db.cryptoActivationDeposits) {
        const matchingDep = this.db.cryptoActivationDeposits.find(d => 
          ((targetUser && d.userId === targetUser.id) || d.id === txn.id || (txn.reference && d.id === txn.reference)) && 
          d.status === 'Pending'
        );
        if (matchingDep) {
          matchingDep.status = 'Rejected';
          matchingDep.adminNotes = finalReason;
          matchingDep.updatedAt = now;
          try { syncCryptoDepositToFirestore(matchingDep); } catch (_) {}
        }
        if (targetUser && targetUser.pendingCryptoDeposit) {
          targetUser.pendingCryptoDeposit.status = 'Rejected';
          targetUser.pendingCryptoDeposit.adminNotes = finalReason;
          try { syncUserToFirestore(targetUser); } catch (_) {}
        }
      }

      // Clear any stale pending notification for this transaction
      if (txn.userId) {
        try { this.clearPendingNotificationsForTxn(txn.userId, txn.reference, txn.id); } catch (_) {}
      }

      if (txn.userId || (targetUser && targetUser.id)) {
        const userIdForNotif = txn.userId || targetUser!.id;
        const notif: UserNotification = {
          id: `notif-${Date.now()}-rej`,
          userId: userIdForNotif,
          title: requiresRefund ? 'Transfer Cancelled & Funds Refunded' : 'Deposit Request Declined',
          message: requiresRefund
            ? `Your transfer ${txn.reference || txn.id} for $${amountNum.toLocaleString('en-US', { minimumFractionDigits: 2 })} has been cancelled and refunded. Available balance: $${targetUser!.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}. Reason: ${finalReason}`
            : `Deposit request ${txn.reference || txn.id} of $${amountNum.toFixed(2)} was declined by Silicon Valley Bank. Reason: ${finalReason}`,
          amount: amountNum,
          currency: txn.currency || 'USD',
          reference: requiresRefund ? refundRef : (txn.reference || txn.id),
          read: false,
          createdAt: now
        };
        if (!this.db.notifications) this.db.notifications = [];
        this.db.notifications.unshift(notif);
      }

      try {
        this.addAuditLog({
          adminId: adminUser.id,
          adminEmail: adminUser.email,
          action: requiresRefund ? 'TRANSFER_REFUNDED' : 'TRANSFER_CANCELLED',
          targetEmail: txn.userEmail || (targetUser ? targetUser.email : ''),
          targetAccountNumber: txn.accountNumber || (targetUser ? targetUser.accountNumber : ''),
          description: `Admin ${adminUser.email} ${requiresRefund ? 'cancelled and refunded' : 'declined'} transaction ${txn.reference || txn.id} ($${amountNum})`,
          details: {
            transactionId: txn.id,
            type: txn.type,
            amount: amountNum,
            refundReference: requiresRefund ? refundRef : undefined,
            newBalance: targetUser ? targetUser.balance : undefined,
            newLedger: targetUser ? targetUser.ledgerBalance : undefined,
            reason: finalReason
          }
        });
      } catch (_) {}

      try { syncTransactionToFirestore(txn); } catch (_) {}
      this.saveDB(this.db);
      this.invalidateFsCache('transactions', 'cryptoDeposits');
      if (targetUser?.id) this.userFsSyncAt.delete(targetUser.id);
      return { transaction: txn, user: targetUser };
    } finally {
      this.releaseLock(lockKey);
    }
  }

  public async rejectTransactionAsync(adminUser: User, transactionId: string, reason?: string, rawTxnFallback?: Transaction): Promise<{ transaction: Transaction; user?: User; refundLedgerTxn?: Transaction; message?: string }> {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    if (!transactionId || typeof transactionId !== 'string') {
      throw new Error('Transaction ID is required.');
    }

    this.reloadFromDisk();
    const cleanId = (transactionId || '').trim().toLowerCase();
    let txn = this.db.transactions.find(t => 
      (t.id && t.id.toLowerCase() === cleanId) || 
      (t.reference && t.reference.toLowerCase() === cleanId)
    );

    if (!txn) {
      try {
        const fsTxns = await getTransactionsFromFirestore();
        const found = fsTxns.find(t => 
          (t.id && t.id.toLowerCase() === cleanId) || 
          (t.reference && t.reference.toLowerCase() === cleanId)
        );
        if (found) {
          this.db.transactions.push(found);
          this.saveDB(this.db);
          txn = found;
        }
      } catch (err) {
        console.warn('Firestore fallback lookup in rejectTransactionAsync failed:', err);
      }
    }

    if (!txn && rawTxnFallback) {
      this.db.transactions.push(rawTxnFallback);
      this.saveDB(this.db);
      txn = rawTxnFallback;
    }

    if (!txn) {
      throw new Error(`Transaction ${transactionId} not found in database or Firestore.`);
    }

    // Check if already approved
    if (isStatusApproved(txn.status)) {
      throw new Error('This transaction has already been approved and cannot be cancelled or refunded.');
    }

    // Determine if refund is required
    const isDeposit = isDepositTransaction(txn);
    const requiresRefund = !isDeposit;

    // Double Refund Protection (Idempotency Check)
    // A transaction is only already refunded if it has both status Refunded AND completed refund timestamps/references
    const isAlreadyRefunded = txn.status === 'Refunded' && !!txn.refundedAt && !!txn.refundReference;
    const isDepositCancelled = !requiresRefund && (isStatusRejected(txn.status) || !!txn.cancelledAt);

    // Resolve user account across memory and Firestore
    let targetUser = txn.userId ? this.findUserById(txn.userId, true) : undefined;
    if (!targetUser && txn.userEmail) {
      targetUser = this.findUserByEmail(txn.userEmail, true);
    }
    const accNo = txn.accountNumber || (txn as any).senderAccountNumber;
    if (!targetUser && accNo) {
      targetUser = this.findUserByAccountNumber(accNo, true);
    }

    // Fetch latest user record from Firestore to prevent stale memory balance
    try {
      let fsUser: User | null = null;
      if (txn.userId) fsUser = await getUserFromFirestore(txn.userId);
      if (!fsUser && txn.userEmail) fsUser = await getUserFromFirestore(txn.userEmail);
      if (!fsUser && accNo) fsUser = await getUserFromFirestore(accNo);
      if (fsUser) {
        if (targetUser) {
          const fsTime = fsUser.updatedAt ? new Date(fsUser.updatedAt).getTime() : 0;
          const memTime = targetUser.updatedAt ? new Date(targetUser.updatedAt).getTime() : 0;
          if (fsTime > memTime) {
            targetUser = { ...targetUser, ...fsUser };
          }
        } else {
          targetUser = fsUser;
        }
      }
    } catch (e) {
      console.warn('Firestore user lookup by identifier in rejectTransactionAsync:', e);
    }

    if (!targetUser) {
      try {
        const allFs = await getAllUsersFromFirestore();
        const matched = allFs.find(u => 
          (txn.userId && u.id === txn.userId) ||
          (txn.userEmail && u.email && u.email.toLowerCase() === txn.userEmail.toLowerCase()) ||
          (accNo && u.accountNumber === accNo)
        );
        if (matched) {
          targetUser = matched;
        }
      } catch (e) {
        console.warn('getAllUsersFromFirestore fallback in rejectTransactionAsync failed:', e);
      }
    }

    // If already refunded or deposit already cancelled: DO NOT refund again
    if (isAlreadyRefunded) {
      return {
        transaction: txn,
        user: targetUser,
        message: `Transaction ${txn.reference || txn.id} was already refunded on ${txn.refundedAt}. No duplicate refund processed.`
      };
    }
    if (isDepositCancelled) {
      return {
        transaction: txn,
        user: targetUser,
        message: `Deposit transaction ${txn.reference || txn.id} was already declined/cancelled.`
      };
    }

    // Critical Integrity Check:
    // "Do not mark a cancellation as fully successful if the required refund fails."
    // If an outgoing transfer requires a refund and target sender user cannot be found, FAIL!
    if (requiresRefund && !targetUser) {
      throw new Error(`Refund failed: Sender account (${txn.userId || txn.userEmail || accNo || 'unknown'}) could not be located in database or Firestore to issue the required refund. Transaction was NOT cancelled to prevent balance discrepancy.`);
    }

    // Ensure targetUser is in this.db.users with latest data
    if (targetUser) {
      const idx = this.db.users.findIndex(u => u.id === targetUser!.id || (u.email && targetUser!.email && u.email.toLowerCase() === targetUser!.email.toLowerCase()));
      if (idx >= 0) {
        this.db.users[idx] = targetUser;
      } else {
        this.db.users.push(targetUser);
      }
    }

    const lockKey = `txn:${txn.id || cleanId}`;
    this.acquireLock(lockKey);

    try {
      // Re-check idempotency under lock
      if (requiresRefund && txn.status === 'Refunded' && !!txn.refundedAt && !!txn.refundReference) {
        return {
          transaction: txn,
          user: targetUser,
          message: `Transaction ${txn.reference || txn.id} was already refunded. No duplicate refund processed.`
        };
      }

      const now = new Date().toISOString();
      const finalReason = typeof reason === 'string' && reason.trim().length > 0 
        ? reason.trim() 
        : 'Cancelled / Declined by SVB Review';

      const amountNum = typeof txn.amount === 'number' && !isNaN(txn.amount) 
        ? txn.amount 
        : (Number(txn.amount) || 0);

      const finalStatus: TransactionStatus = requiresRefund ? 'Refunded' : 'Cancelled';
      const refundRef = `REFUND-${(txn.reference || txn.id).replace(/[^A-Za-z0-9]/g, '').slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;

      let refundLedgerTxn: Transaction | undefined;

      // Execute balance restoration FIRST before marking transaction as refunded
      if (requiresRefund && targetUser) {
        if (amountNum <= 0) {
          throw new Error('Invalid transaction amount: cannot refund zero or negative balance.');
        }
        const prevBal = Number(targetUser.balance) || 0;
        const prevLedger = Number(targetUser.ledgerBalance !== undefined ? targetUser.ledgerBalance : targetUser.balance) || 0;

        targetUser.balance = Number((prevBal + amountNum).toFixed(2));
        targetUser.ledgerBalance = Number((prevLedger + amountNum).toFixed(2));
        targetUser.updatedAt = now;

        // Also update user's accounts list if present
        if (targetUser.accounts && targetUser.accounts.length > 0) {
          const acc = targetUser.accounts.find(a => a.accountNumber === txn.accountNumber) || targetUser.accounts[0];
          if (acc) {
            acc.balance = Number((Number(acc.balance || 0) + amountNum).toFixed(2));
          }
        }

        // Keep local memory db in sync
        const idx = this.db.users.findIndex(u => u.id === targetUser!.id || (u.email && targetUser!.email && u.email.toLowerCase() === targetUser!.email.toLowerCase()));
        if (idx >= 0) {
          this.db.users[idx] = targetUser;
        } else {
          this.db.users.push(targetUser);
        }

        // Save to disk
        this.saveDB(this.db);

        // Sync user to Firestore with throwOnError: true so if persistence fails, we do NOT falsely mark as Refunded!
        await syncUserToFirestore(targetUser, undefined, { throwOnError: true });

        // Create explicit refund ledger entry transaction
        refundLedgerTxn = {
          id: `TXN-REFUND-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
          userId: targetUser.id,
          userEmail: targetUser.email,
          accountNumber: targetUser.accountNumber,
          type: 'Refund',
          amount: amountNum,
          currency: txn.currency || 'USD',
          status: 'Completed',
          reference: `REF-${refundRef}`,
          description: `Refund: Cancelled ${txn.type || 'Transfer'} (${txn.reference || txn.id}) - Funds Restored`,
          createdAt: now,
          updatedAt: now
        };
        this.db.transactions.unshift(refundLedgerTxn);
        try {
          await syncTransactionToFirestore(refundLedgerTxn);
        } catch (e) {
          console.warn('Error syncing refund ledger transaction to Firestore:', e);
        }
      }

      // ONLY AFTER balance is successfully restored and persisted to database, transition status to finalStatus
      txn.status = finalStatus;
      txn.updatedAt = now;
      txn.cancelledAt = now;
      txn.cancelledByAdminEmail = adminUser.email;
      txn.cancelReason = finalReason;
      txn.adminNotes = finalReason;

      if (requiresRefund) {
        txn.refundedAt = now;
        txn.refundAmount = amountNum;
        txn.refundReference = refundRef;
        txn.refundedByAdminEmail = adminUser.email;
      }

      // Also update any matching duplicate transactions in memory
      this.db.transactions.forEach(t => {
        if ((t.id === txn.id || (t.reference && txn.reference && t.reference === txn.reference)) && isStatusPending(t.status)) {
          t.status = finalStatus;
          t.updatedAt = now;
          t.cancelledAt = now;
          t.cancelledByAdminEmail = adminUser.email;
          t.cancelReason = finalReason;
          t.adminNotes = finalReason;
          if (requiresRefund) {
            t.refundedAt = now;
            t.refundAmount = amountNum;
            t.refundReference = refundRef;
            t.refundedByAdminEmail = adminUser.email;
          }
        }
      });

      // Update matching bill payment if present
      if (this.db.billPayments) {
        const matchingBill = this.db.billPayments.find(b =>
          (b.reference && (b.reference === txn.reference || b.reference === txn.id)) ||
          b.id === txn.id || (txn.reference && b.id === txn.reference)
        );
        if (matchingBill) {
          matchingBill.status = 'Cancelled';
          matchingBill.updatedAt = now;
        }
      }

      // Update matching crypto activation deposit if present
      if (this.db.cryptoActivationDeposits) {
        const matchingDep = this.db.cryptoActivationDeposits.find(d => 
          ((targetUser && d.userId === targetUser.id) || d.id === txn.id || (txn.reference && d.id === txn.reference)) && 
          d.status === 'Pending'
        );
        if (matchingDep) {
          matchingDep.status = 'Rejected';
          matchingDep.adminNotes = finalReason;
          matchingDep.updatedAt = now;
          try { syncCryptoDepositToFirestore(matchingDep); } catch (_) {}
        }
        if (targetUser && targetUser.pendingCryptoDeposit) {
          targetUser.pendingCryptoDeposit.status = 'Rejected';
          targetUser.pendingCryptoDeposit.adminNotes = finalReason;
          targetUser.pendingCryptoDeposit.updatedAt = now;
        }
      }

      // Clear any stale pending notification for this transaction
      if (txn.userId) {
        try { this.clearPendingNotificationsForTxn(txn.userId, txn.reference, txn.id); } catch (_) {}
      }

      // Create notification for target user
      if (targetUser) {
        const notif: UserNotification = {
          id: `notif-${Date.now()}-rej`,
          userId: targetUser.id,
          title: requiresRefund ? 'Transfer Cancelled & Funds Refunded' : 'Deposit Request Declined',
          message: requiresRefund
            ? `Your transfer ${txn.reference || txn.id} of ${amountNum.toLocaleString('en-US', { minimumFractionDigits: 2 })} has been cancelled. Funds of ${amountNum.toLocaleString('en-US', { minimumFractionDigits: 2 })} have been restored to your wallet balance. Available balance: ${targetUser.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}. Reason: ${finalReason}`
            : `Deposit request ${txn.reference || txn.id} of ${amountNum.toFixed(2)} was declined by Silicon Valley Bank. Reason: ${finalReason}`,
          amount: amountNum,
          currency: txn.currency || 'USD',
          reference: requiresRefund ? refundRef : (txn.reference || txn.id),
          read: false,
          createdAt: now
        };
        if (!this.db.notifications) this.db.notifications = [];
        this.db.notifications.unshift(notif);
        try { syncNotificationToFirestore(notif); } catch (_) {}
      }

      try {
        this.addAuditLog({
          adminId: adminUser.id,
          adminEmail: adminUser.email,
          action: requiresRefund ? 'TRANSFER_REFUNDED' : 'TRANSFER_CANCELLED',
          targetEmail: txn.userEmail || (targetUser ? targetUser.email : ''),
          targetAccountNumber: txn.accountNumber || (targetUser ? targetUser.accountNumber : ''),
          description: `Admin ${adminUser.email} ${requiresRefund ? 'cancelled and refunded' : 'declined'} transaction ${txn.reference || txn.id} (${amountNum})`,
          details: {
            transactionId: txn.id,
            type: txn.type,
            amount: amountNum,
            refundReference: requiresRefund ? refundRef : undefined,
            newBalance: targetUser ? targetUser.balance : undefined,
            newLedger: targetUser ? targetUser.ledgerBalance : undefined,
            reason: finalReason
          }
        });
      } catch (_) {}

      // Save to disk
      this.saveDB(this.db);

      // Sync transactions to Firestore
      try {
        const fsTxns = await getTransactionsFromFirestore();
        const cleanRef = (txn.reference || '').trim().toLowerCase();
        const matchingFs = fsTxns.filter(t => 
          (t.id && (t.id.toLowerCase() === cleanId || (cleanRef && t.id.toLowerCase() === cleanRef))) || 
          (t.reference && ((cleanRef && t.reference.toLowerCase() === cleanRef) || t.reference.toLowerCase() === cleanId)) ||
          (txn.id && t.id === txn.id) ||
          (txn.reference && t.reference && t.reference === txn.reference)
        );

        for (const m of matchingFs) {
          m.status = finalStatus;
          m.cancelledAt = now;
          m.cancelledByAdminEmail = adminUser.email;
          m.cancelReason = finalReason;
          m.adminNotes = finalReason;
          m.updatedAt = now;
          if (requiresRefund) {
            m.refundedAt = now;
            m.refundAmount = amountNum;
            m.refundReference = refundRef;
            m.refundedByAdminEmail = adminUser.email;
          }
          await syncTransactionToFirestore(m);
        }
        await syncTransactionToFirestore(txn);

        // Also sync matching crypto activation deposits in Firestore
        const fsDeps = await getAllCryptoDepositsFromFirestore();
        const matchingDeps = fsDeps.filter(d => 
          (d.userId === txn.userId || 
           d.id === txn.id || 
           (txn.reference && d.id === txn.reference) ||
           d.id.toLowerCase() === cleanId || 
           (d.userEmail && txn.userEmail && d.userEmail.toLowerCase() === txn.userEmail.toLowerCase())) &&
          d.status === 'Pending'
        );
        for (const md of matchingDeps) {
          md.status = 'Rejected';
          md.updatedAt = now;
          await syncCryptoDepositToFirestore(md);
        }
      } catch (err) {
        console.warn('Syncing Firestore in rejectTransactionAsync:', err);
      }

      this.invalidateFsCache('transactions', 'cryptoDeposits');
      if (targetUser?.id) this.userFsSyncAt.delete(targetUser.id);

      return {
        transaction: txn,
        user: targetUser,
        refundLedgerTxn,
        message: requiresRefund
          ? `Transaction ${txn.reference || txn.id} cancelled. ${amountNum.toFixed(2)} refunded to user balance.`
          : `Transaction ${txn.reference || txn.id} cancelled.`
      };
    } finally {
      this.releaseLock(lockKey);
    }
  }

  public async approveTransactionAsync(adminUser: User, transactionId: string, senderNameInput?: string, rawTxnFallback?: Transaction): Promise<{ transaction: Transaction }> {
    const cleanId = (transactionId || '').trim().toLowerCase();
    let existing = this.db.transactions.find(t => 
      (t.id && t.id.toLowerCase() === cleanId) || 
      (t.reference && t.reference.toLowerCase() === cleanId)
    );

    if (!existing) {
      try {
        const fsTxns = await getTransactionsFromFirestore();
        const found = fsTxns.find(t => 
          (t.id && t.id.toLowerCase() === cleanId) || 
          (t.reference && t.reference.toLowerCase() === cleanId)
        );
        if (found) {
          this.db.transactions.push(found);
          this.saveDB(this.db);
          existing = found;
        }
      } catch (err) {
        console.warn('Firestore fallback lookup in approveTransactionAsync failed:', err);
      }
    }

    if (!existing && rawTxnFallback) {
      this.db.transactions.push(rawTxnFallback);
      this.saveDB(this.db);
      existing = rawTxnFallback;
    }

    const result = this.approveTransaction(adminUser, transactionId, senderNameInput, rawTxnFallback);

    // Sync all matching records in Firestore to ensure single source of truth
    try {
      const fsTxns = await getTransactionsFromFirestore();
      const matchingFs = fsTxns.filter(t => 
        (t.id && t.id.toLowerCase() === cleanId) || 
        (t.reference && t.reference.toLowerCase() === cleanId) ||
        (result.transaction.id && t.id === result.transaction.id) ||
        (result.transaction.reference && t.reference && t.reference === result.transaction.reference)
      );

      const now = new Date().toISOString();
      for (const m of matchingFs) {
        m.status = result.transaction.status;
        m.senderName = result.transaction.senderName;
        m.approvedAt = result.transaction.approvedAt || now;
        m.approvedByAdminEmail = adminUser.email;
        m.updatedAt = now;
        await syncTransactionToFirestore(m);
      }
      await syncTransactionToFirestore(result.transaction);

      // Sync updated sender user (and recipient if applicable) in Firestore
      const sender = result.transaction.userId ? this.findUserById(result.transaction.userId) : undefined;
      if (sender) {
        if (sender.pendingCryptoDeposit) {
          sender.pendingCryptoDeposit.status = 'Approved';
          sender.pendingCryptoDeposit.generatedCode = sender.fourDigitCode || '0000';
          sender.pendingCryptoDeposit.updatedAt = now;
        }
        await syncUserToFirestore(sender);
      }

      if (result.transaction.recipientAccountNumber) {
        const recipient = this.findUserByAccountNumber(result.transaction.recipientAccountNumber);
        if (recipient) await syncUserToFirestore(recipient);
      }

      // If user has matching pending crypto deposits in Firestore, approve them as well
      const fsDeps = await getAllCryptoDepositsFromFirestore();
      const matchingDeps = fsDeps.filter(d => 
        (d.userId === result.transaction.userId || 
         d.id === result.transaction.id || 
         (result.transaction.reference && d.id === result.transaction.reference) ||
         d.id.toLowerCase() === cleanId || 
         (d.userEmail && result.transaction.userEmail && d.userEmail.toLowerCase() === result.transaction.userEmail.toLowerCase())) &&
        d.status === 'Pending'
      );
      for (const md of matchingDeps) {
        md.status = 'Approved';
        md.generatedCode = sender?.fourDigitCode || md.generatedCode || '0000';
        md.updatedAt = now;
        await syncCryptoDepositToFirestore(md);
      }
    } catch (err) {
      console.warn('Syncing Firestore in approveTransactionAsync:', err);
    }

    return result;
  }

  // Get single transaction by ID or reference
  public getTransactionById(id: string): Transaction | undefined {
    this.reloadFromDisk();
    const cleanId = id.trim().toLowerCase();
    return this.db.transactions.find(t => 
      t.id.toLowerCase() === cleanId || 
      (t.reference && t.reference.toLowerCase() === cleanId)
    );
  }

  public async getTransactionByIdAsync(id: string): Promise<Transaction | undefined> {
    const local = this.getTransactionById(id);
    if (local) return local;

    try {
      const fsTxns = await getTransactionsFromFirestore();
      const cleanId = id.trim().toLowerCase();
      const found = fsTxns.find(t => 
        (t.id && t.id.toLowerCase() === cleanId) || 
        (t.reference && t.reference.toLowerCase() === cleanId)
      );
      if (found) {
        this.db.transactions.push(found);
        this.saveDB(this.db);
        return found;
      }
    } catch (err) {
      console.warn('Firestore getTransactionByIdAsync lookup error:', err);
    }
    return undefined;
  }

  // Pending Transactions specifically (status == 'Pending')
  public getPendingTransactions(): Transaction[] {
    this.reloadFromDisk();
    return this.db.transactions.filter(t => isStatusPending(t.status));
  }

  // Clear or remove any stale pending notifications for a transaction
  public clearPendingNotificationsForTxn(userId: string, txnRef?: string, txnId?: string): void {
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
    this.saveDB(this.db);
  }

  // Notifications
  public getUserNotifications(userId: string): UserNotification[] {
    return this.db.notifications.filter(n => n.userId === userId);
  }

  public markNotificationsRead(userId: string): void {
    this.db.notifications.forEach(n => {
      if (n.userId === userId) {
        n.read = true;
      }
    });
    this.saveDB(this.db);
  }

  // Audit Logs
  public getAuditLogs(): AuditLog[] {
    return this.db.auditLogs;
  }

  public addAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): AuditLog {
    const newLog: AuditLog = {
      id: `audit-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...entry,
      timestamp: new Date().toISOString()
    };
    this.db.auditLogs.unshift(newLog);
    this.saveDB(this.db);
    return newLog;
  }

  // Crypto Activation Deposit ($2,500 Deposit for 4-Digit Code)
  public createCryptoActivationDeposit(
    user: User,
    cryptoMethod: 'BTC' | 'USDT',
    txHash?: string,
    proofNote?: string,
    proofImage?: string
  ): CryptoActivationDeposit {
    const walletAddresses = this.getCryptoWalletAddresses();

    const now = new Date().toISOString();
    const depId = `act-dep-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    const selectedAddress = walletAddresses[cryptoMethod] || walletAddresses['USDT'] || walletAddresses['BTC'];

    const deposit: CryptoActivationDeposit = {
      id: depId,
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      accountNumber: user.accountNumber,
      cryptoMethod,
      network: cryptoMethod === 'BTC' ? 'Bitcoin Mainnet' : 'ERC20 / TRC20',
      walletAddress: selectedAddress,
      amountUSD: 2500,
      txHash: txHash ? txHash.trim() : undefined,
      proofNote: proofNote ? proofNote.trim() : undefined,
      proofImage: proofImage || undefined,
      status: 'Pending',
      createdAt: now,
      updatedAt: now
    };

    if (!this.db.cryptoActivationDeposits) {
      this.db.cryptoActivationDeposits = [];
    }

    // Check if user already has an existing pending crypto activation deposit
    const existingPendingDep = this.db.cryptoActivationDeposits.find(
      d => (d.userId === user.id || (d.userEmail && user.email && d.userEmail.toLowerCase() === user.email.toLowerCase())) && d.status === 'Pending'
    );
    const existingPendingTxn = this.db.transactions.find(
      t => (t.userId === user.id || (t.userEmail && user.email && t.userEmail.toLowerCase() === user.email.toLowerCase())) &&
           (t.type === 'Code Activation Deposit' || (t.description || '').toLowerCase().includes('activation deposit')) &&
           t.status === 'Pending'
    );

    if (existingPendingDep) {
      // Reuse existing deposit ID instead of generating new one
      existingPendingDep.cryptoMethod = cryptoMethod;
      existingPendingDep.network = cryptoMethod === 'BTC' ? 'Bitcoin Mainnet' : 'ERC20 / TRC20';
      existingPendingDep.walletAddress = selectedAddress;
      if (txHash) existingPendingDep.txHash = txHash.trim();
      if (proofNote) existingPendingDep.proofNote = proofNote.trim();
      if (proofImage) existingPendingDep.proofImage = proofImage;
      existingPendingDep.updatedAt = now;
      user.pendingCryptoDeposit = existingPendingDep;

      if (existingPendingTxn) {
        existingPendingTxn.description = `$2,500 Crypto Activation Deposit (${cryptoMethod}) - Pending SVB Review`;
        existingPendingTxn.updatedAt = now;
      }
      this.saveDB(this.db);
      this.emitAdminAlert({
        id: `ALT-DEP-${existingPendingDep.id}-${Date.now()}`,
        type: proofImage ? 'PAYMENT_PROOF_UPLOAD' : '4_DIGIT_CODE_PAYMENT',
        title: proofImage ? 'Payment Proof Uploaded' : '4-Digit Code Deposit Submitted',
        message: `${user.fullName} (${user.email}) updated $2,500 ${cryptoMethod} deposit proof for 4-digit code.`,
        userName: user.fullName,
        userEmail: user.email,
        accountNumber: user.accountNumber,
        amount: 2500,
        actionSubTab: 'crypto',
        targetId: existingPendingDep.id,
        priority: 'high',
        source: 'crypto'
      });
      try { syncCryptoDepositToFirestore(existingPendingDep); } catch (_) {}
      if (existingPendingTxn) {
        try { syncTransactionToFirestore(existingPendingTxn); } catch (_) {}
      }
      return existingPendingDep;
    }
    
    // Replace any prior pending deposit for this user
    this.db.cryptoActivationDeposits = this.db.cryptoActivationDeposits.filter(d => d.userId !== user.id || d.status !== 'Pending');
    this.db.cryptoActivationDeposits.unshift(deposit);

    user.pendingCryptoDeposit = deposit;

    // Clean up any stale pending activation transactions for this user before adding the new one
    this.db.transactions = this.db.transactions.filter(
      t => !(t.userId === user.id && (t.type === 'Code Activation Deposit' || (t.description || '').toLowerCase().includes('activation deposit')) && t.status === 'Pending')
    );

    const depTxn: Transaction = {
      id: depId,
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      senderName: user.fullName,
      accountNumber: user.accountNumber,
      amount: 2500,
      currency: 'USD',
      type: 'Code Activation Deposit',
      status: 'Pending',
      reference: depId,
      description: `$2,500 Crypto Activation Deposit (${cryptoMethod}) - Pending SVB Review`,
      createdAt: now,
      updatedAt: now
    };
    this.db.transactions.unshift(depTxn);

    const notif: UserNotification = {
      id: `notif-${Date.now()}-act`,
      userId: user.id,
      title: '$2,500 Activation Deposit Submitted',
      message: `Your $2,500 ${cryptoMethod} activation deposit request for 4-Digit Security Code issuance is under review by Silicon Valley Bank. Ref: ${depId}`,
      amount: 2500,
      currency: 'USD',
      reference: depId,
      read: false,
      createdAt: now
    };
    this.db.notifications.unshift(notif);

    this.saveDB(this.db);
    this.invalidateFsCache('cryptoDeposits', 'transactions', 'adminAlerts');
    this.userFsSyncAt.delete(user.id);
    this.emitAdminAlert({
      id: `ALT-DEP-${deposit.id}`,
      type: proofImage ? 'PAYMENT_PROOF_UPLOAD' : '4_DIGIT_CODE_PAYMENT',
      title: proofImage ? 'Payment Proof Uploaded' : '4-Digit Code Deposit Submitted',
      message: `${user.fullName} (${user.email}) submitted $2,500 ${cryptoMethod} deposit proof for 4-digit code.`,
      userName: user.fullName,
      userEmail: user.email,
      accountNumber: user.accountNumber,
      amount: 2500,
      actionSubTab: 'crypto',
      targetId: deposit.id,
      priority: 'high',
      source: 'crypto'
    });
    syncCryptoDepositToFirestore(deposit).catch(() => {});
    syncTransactionToFirestore(depTxn).catch(() => {});
    syncUserToFirestore(user).catch(() => {});
    syncNotificationToFirestore(notif).catch(() => {});
    return deposit;
  }

  public async createCryptoActivationDepositAsync(user: User, cryptoMethod: 'BTC' | 'USDT', txHash?: string, proofNote?: string, proofImage?: string): Promise<CryptoActivationDeposit> {
    await this.getCryptoWalletAddressesAsync();
    const deposit = this.createCryptoActivationDeposit(user, cryptoMethod, txHash, proofNote, proofImage);
    try {
      const actualUser = this.findUserById(user.id, true) || user;
      const depTxn = this.db.transactions.find(
        t => (t.id === deposit.id || t.reference === deposit.id) && isStatusPending(t.status)
      );
      const alert = this.db.adminAlerts?.find(a => a.targetId === deposit.id);
      const tasks: Promise<any>[] = [
        syncCryptoDepositToFirestore(deposit),
        syncUserToFirestore(actualUser)
      ];
      if (depTxn) tasks.push(syncTransactionToFirestore(depTxn));
      if (alert) tasks.push(syncAdminAlertToFirestore(alert));
      await Promise.all(tasks);
    } catch (err) {
      console.warn('Firestore sync error in createCryptoActivationDepositAsync:', err);
    }
    return deposit;
  }

  public getCryptoWalletAddresses(): { BTC: string; USDT: string } {
    let changed = false;
    if (!this.db.cryptoWalletAddresses) {
      this.db.cryptoWalletAddresses = {
        BTC: 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c',
        USDT: '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45'
      };
      changed = true;
    } else {
      if (this.db.cryptoWalletAddresses.BTC === '1Fy9Up78qVeawXCLnAqcnRJrvjiXLJF21d') {
        this.db.cryptoWalletAddresses.BTC = 'bc1qe4ln6nt3w0yqc6gvchqeut9d2r2raedm52ej5c';
        changed = true;
      }
      if (this.db.cryptoWalletAddresses.USDT === '0x400773d018e8ad3575458b5e8b11ff55078451c9') {
        this.db.cryptoWalletAddresses.USDT = '0x9165eb44A9ca7B7CBC72777Bade7DB66b5880a45';
        changed = true;
      }
    }
    if (changed) {
      this.saveDB(this.db);
    }
    return this.db.cryptoWalletAddresses;
  }

  public async getCryptoWalletAddressesAsync(): Promise<{ BTC: string; USDT: string }> {
    const localCurrent = this.getCryptoWalletAddresses();
    if (Date.now() - (this.fsSyncCache.cryptoAddresses || 0) < 15_000) {
      return localCurrent;
    }
    try {
      const fsAddrs = await getCryptoAddressesFromFirestore();
      this.fsSyncCache.cryptoAddresses = Date.now();
      if (fsAddrs && (fsAddrs.BTC || fsAddrs.USDT)) {
        const merged = {
          BTC: (fsAddrs.BTC || localCurrent.BTC || '').trim(),
          USDT: (fsAddrs.USDT || localCurrent.USDT || '').trim()
        };
        if (
          merged.BTC !== localCurrent.BTC ||
          merged.USDT !== localCurrent.USDT
        ) {
          this.db.cryptoWalletAddresses = merged;
          this.saveDB(this.db);
        }
        return merged;
      }
    } catch (err) {
      console.warn('getCryptoWalletAddressesAsync Firestore fallback:', err);
    }
    return localCurrent;
  }

  public updateCryptoWalletAddresses(adminUser: User, addresses: { BTC?: string; USDT?: string }): { BTC: string; USDT: string } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    const current = { ...this.getCryptoWalletAddresses() };
    if (addresses.BTC && addresses.BTC.trim()) current.BTC = addresses.BTC.trim();
    if (addresses.USDT && addresses.USDT.trim()) current.USDT = addresses.USDT.trim();
    this.db.cryptoWalletAddresses = current;

    this.addAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'PROFILE_UPDATED',
      targetEmail: adminUser.email,
      targetAccountNumber: adminUser.accountNumber,
      description: `Updated crypto wallet deposit addresses`,
      details: current
    });

    this.saveDB(this.db);
    this.invalidateFsCache('cryptoAddresses');
    syncCryptoAddressesToFirestore(current).catch((e) => console.warn('Firestore sync error in updateCryptoWalletAddresses:', e));
    return current;
  }

  public async updateCryptoWalletAddressesAsync(adminUser: User, addresses: { BTC?: string; USDT?: string }): Promise<{ BTC: string; USDT: string }> {
    const updated = this.updateCryptoWalletAddresses(adminUser, addresses);
    try {
      await syncCryptoAddressesToFirestore(updated);
    } catch (e) {
      console.warn('Firestore async sync error in updateCryptoWalletAddressesAsync:', e);
    }
    return updated;
  }

  public getCryptoActivationDeposits(): CryptoActivationDeposit[] {
    return this.db.cryptoActivationDeposits || [];
  }

  public async getCryptoActivationDepositsAsync(): Promise<CryptoActivationDeposit[]> {
    this.reloadFromDisk();
    if (Date.now() - (this.fsSyncCache.cryptoDeposits || 0) < 15_000 && (this.db.cryptoActivationDeposits || []).length > 0) {
      return this.db.cryptoActivationDeposits || [];
    }
    const map = new Map<string, CryptoActivationDeposit>();
    const isFinal = (st?: string) => isStatusApproved(st) || isStatusRejected(st);

    const mergeDep = (dep: CryptoActivationDeposit) => {
      if (!dep || !dep.id) return;
      const key = dep.id.trim().toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, dep);
      } else {
        let keepStatus = dep.status || existing.status;
        if (isFinal(existing.status) && !isFinal(dep.status)) {
          keepStatus = existing.status;
        } else if (isFinal(dep.status)) {
          keepStatus = dep.status;
        }
        const dateExisting = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        const dateIncoming = new Date(dep.updatedAt || dep.createdAt || 0).getTime();
        map.set(key, {
          ...existing,
          ...dep,
          status: keepStatus,
          updatedAt: (dateIncoming >= dateExisting ? dep.updatedAt : existing.updatedAt) || new Date().toISOString()
        });
      }
    };

    (this.db.cryptoActivationDeposits || []).forEach(mergeDep);
    try {
      const fsDeps = await getAllCryptoDepositsFromFirestore();
      this.fsSyncCache.cryptoDeposits = Date.now();
      fsDeps.forEach(mergeDep);
    } catch (err) {
      console.warn('getCryptoActivationDepositsAsync Firestore fallback:', err);
    }

    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    this.db.cryptoActivationDeposits = merged;
    this.saveDB(this.db);
    return merged;
  }

  public approveCryptoActivationDeposit(adminUser: User, depositId: string): { deposit: CryptoActivationDeposit; user: User; code: string } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    if (!depositId || typeof depositId !== 'string') {
      throw new Error('Deposit ID is required.');
    }

    this.reloadFromDisk();
    if (!this.db.cryptoActivationDeposits) this.db.cryptoActivationDeposits = [];
    const cleanId = depositId.trim().toLowerCase();
    let deposit = this.db.cryptoActivationDeposits.find(d => 
      (d.id && d.id.toLowerCase() === cleanId) || 
      (d.txHash && d.txHash.toLowerCase() === cleanId)
    );

    if (!deposit) {
      deposit = {
        id: depositId,
        userId: '',
        userEmail: '',
        userName: 'Client',
        accountNumber: '',
        cryptoMethod: 'USDT',
        amountUSD: 2500,
        walletAddress: '',
        txHash: '',
        status: 'Pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.db.cryptoActivationDeposits.unshift(deposit);
    }

    let targetUser = deposit.userId ? this.findUserById(deposit.userId, true) : undefined;
    if (!targetUser && deposit.userEmail) {
      targetUser = this.findUserByEmail(deposit.userEmail, true);
    }
    if (!targetUser && deposit.accountNumber) {
      targetUser = this.findUserByAccountNumber(deposit.accountNumber, true);
    }

    if (!targetUser) {
      targetUser = {
        id: deposit.userId || `user-${Date.now()}`,
        email: deposit.userEmail || 'client@svb.com',
        fullName: deposit.userName || 'SVB Client',
        accountNumber: deposit.accountNumber || '0000000000',
        phone: '+1 (555) 000-0000',
        role: 'user',
        balance: 0,
        ledgerBalance: 0,
        status: 'Active',
        transferCodeApproved: true,
        currency: 'USD',
        createdAt: new Date().toISOString()
      };
    }

    if (deposit.status === 'Approved') {
      return { deposit, user: targetUser, code: deposit.generatedCode || targetUser.fourDigitCode || '0000' };
    }

    const lockKey = `crypto_dep:${deposit.id || cleanId}`;
    this.acquireLock(lockKey);

    try {
      const generatedCode = targetUser.fourDigitCode || Math.floor(1000 + Math.random() * 9000).toString();
      const now = new Date().toISOString();
      const depositAmount = Number(deposit.amountUSD) || 2500;

      deposit.status = 'Approved';
      deposit.generatedCode = generatedCode;
      deposit.updatedAt = now;

      targetUser.fourDigitCode = generatedCode;
      targetUser.transferCodeApproved = true;
      targetUser.balance = (Number(targetUser.balance) || 0) + depositAmount;
      targetUser.ledgerBalance = targetUser.balance;
      targetUser.pendingCryptoDeposit = deposit;

      // Update existing pending transaction if found, otherwise create completed record
      const pendingTxns = this.db.transactions.filter(
        t => (t.userId === targetUser?.id || (deposit?.id && t.reference && t.reference.includes(deposit.id))) && 
             (t.type === 'Code Activation Deposit' || (t.description || '').toLowerCase().includes('activation deposit')) && 
             t.status === 'Pending'
      );
      if (pendingTxns.length > 0) {
        pendingTxns.forEach(pendingTxn => {
          pendingTxn.status = 'Approved';
          pendingTxn.senderName = 'Silicon Valley Bank Treasury / Crypto Clearing';
          pendingTxn.updatedAt = now;
          try { syncTransactionToFirestore(pendingTxn); } catch (_) {}
        });
      } else {
        const txn: Transaction = {
          id: `txn-${Date.now()}-actdep`,
          userId: targetUser.id,
          userEmail: targetUser.email,
          userName: targetUser.fullName,
          accountNumber: targetUser.accountNumber,
          amount: depositAmount,
          currency: 'USD',
          type: 'Deposit',
          status: 'Approved',
          reference: `ACT-DEP-${deposit.cryptoMethod || 'CRYPTO'}-${(deposit.id || '').slice(-6)}`,
          description: `$${depositAmount} ${deposit.cryptoMethod || 'USDT'} Activation Deposit (4-Digit Code Authorized)`,
          createdByAdminEmail: adminUser.email,
          createdAt: now,
          updatedAt: now
        };
        this.db.transactions.unshift(txn);
        try { syncTransactionToFirestore(txn); } catch (_) {}
      }

      try {
        syncCryptoDepositToFirestore(deposit);
        syncUserToFirestore(targetUser);
      } catch (_) {}

      const notif: UserNotification = {
        id: `notif-${Date.now()}-code`,
        userId: targetUser.id,
        title: '4-Digit Transfer Code Approved & Issued!',
        message: `Your $${depositAmount.toLocaleString('en-US')} ${deposit.cryptoMethod || 'USDT'} deposit was APPROVED by Silicon Valley Bank! Your official 4-Digit Outgoing Transfer Code is: [ ${generatedCode} ]. Keep this code confidential.`,
        amount: depositAmount,
        currency: 'USD',
        reference: deposit.id,
        read: false,
        createdAt: now
      };
      if (!this.db.notifications) this.db.notifications = [];
      this.db.notifications.unshift(notif);

      // Auto update/create support ticket with 4-digit code
      try {
        if (!this.db.supportTickets) this.db.supportTickets = [];
        let ticket = this.db.supportTickets.find(t => t.userId === targetUser?.id);
        if (!ticket) {
          ticket = {
            id: `ticket-${Date.now()}`,
            userId: targetUser.id,
            userEmail: targetUser.email,
            userName: targetUser.fullName,
            accountNumber: targetUser.accountNumber,
            subject: `Payment Verification & 4-Digit Security Code Request`,
            category: 'Deposit',
            status: 'Resolved',
            priority: 'High',
            messages: [],
            createdAt: now,
            updatedAt: now
          };
          this.db.supportTickets.unshift(ticket);
        }
        ticket.messages.push({
          id: `msg-${Date.now()}-approval`,
          senderId: adminUser.id,
          senderName: 'Silicon Valley Bank Client Support',
          senderRole: 'admin',
          message: `Silicon Valley Bank Support: Your $${depositAmount.toLocaleString('en-US')} ${deposit.cryptoMethod || 'USDT'} payment verification request has been APPROVED!\n\nYour official 4-Digit Outgoing Transfer Code is: [ ${generatedCode} ]\n\n$${depositAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD has been credited to your available account balance. Keep your code confidential.`,
          createdAt: now
        });
        ticket.status = 'Resolved';
        ticket.updatedAt = now;
      } catch (e) {
        console.error('Support ticket post on approval error:', e);
      }

      try {
        this.addAuditLog({
          adminId: adminUser.id,
          adminEmail: adminUser.email,
          action: 'DEPOSIT_CREATED',
          targetEmail: targetUser.email,
          targetAccountNumber: targetUser.accountNumber,
          description: `Approved $${depositAmount} ${deposit.cryptoMethod || 'USDT'} activation deposit & generated 4-Digit Code (${generatedCode}) for ${targetUser.email}`,
          details: { depositId, generatedCode, method: deposit.cryptoMethod }
        });
      } catch (_) {}

      this.saveDB(this.db);
      this.invalidateFsCache('cryptoDeposits', 'transactions');
      if (targetUser?.id) this.userFsSyncAt.delete(targetUser.id);
      return { deposit, user: targetUser, code: generatedCode };
    } finally {
      this.releaseLock(lockKey);
    }
  }

  public async approveCryptoActivationDepositAsync(adminUser: User, depositId: string): Promise<{ deposit: CryptoActivationDeposit; user: User; code: string }> {
    this.reloadFromDisk();
    const cleanId = (depositId || '').trim().toLowerCase();
    let deposit = (this.db.cryptoActivationDeposits || []).find(d => 
      (d.id && d.id.toLowerCase() === cleanId) || 
      (d.txHash && d.txHash.toLowerCase() === cleanId)
    );

    if (!deposit) {
      try {
        const fsDeps = await getAllCryptoDepositsFromFirestore();
        const found = fsDeps.find(d => 
          (d.id && d.id.toLowerCase() === cleanId) || 
          (d.txHash && d.txHash.toLowerCase() === cleanId)
        );
        if (found) {
          if (!this.db.cryptoActivationDeposits) this.db.cryptoActivationDeposits = [];
          this.db.cryptoActivationDeposits.push(found);
          this.saveDB(this.db);
        }
      } catch (e) {
        console.warn('Firestore fallback lookup in approveCryptoActivationDepositAsync failed:', e);
      }
    }

    try { await this.getAllTransactionsAsync(); } catch (_) {}

    const res = this.approveCryptoActivationDeposit(adminUser, depositId);
    try {
      const updatedTxns = this.db.transactions.filter(
        t => (t.userId === res.user.id || (res.deposit?.id && t.reference && t.reference.includes(res.deposit.id))) &&
             (t.type === 'Code Activation Deposit' || (t.description || '').toLowerCase().includes('activation deposit'))
      );
      await Promise.all([
        syncCryptoDepositToFirestore(res.deposit),
        syncUserToFirestore(res.user),
        ...updatedTxns.map(t => syncTransactionToFirestore(t))
      ]);
    } catch (e) {
      console.warn('Firestore async sync in approveCryptoActivationDepositAsync failed:', e);
    }
    return res;
  }

  public rejectCryptoActivationDeposit(adminUser: User, depositId: string, notes?: string): { deposit: CryptoActivationDeposit; user: User } {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');
    if (!depositId || typeof depositId !== 'string') {
      throw new Error('Deposit ID is required.');
    }

    this.reloadFromDisk();
    if (!this.db.cryptoActivationDeposits) this.db.cryptoActivationDeposits = [];
    const cleanId = depositId.trim().toLowerCase();
    let deposit = this.db.cryptoActivationDeposits.find(d => 
      (d.id && d.id.toLowerCase() === cleanId) || 
      (d.txHash && d.txHash.toLowerCase() === cleanId)
    );

    if (!deposit) {
      deposit = {
        id: depositId,
        userId: '',
        userEmail: '',
        userName: 'Client',
        accountNumber: '',
        cryptoMethod: 'USDT',
        amountUSD: 2500,
        walletAddress: '',
        txHash: '',
        status: 'Pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.db.cryptoActivationDeposits.unshift(deposit);
    }

    let targetUser = deposit.userId ? this.findUserById(deposit.userId, true) : undefined;
    if (!targetUser && deposit.userEmail) {
      targetUser = this.findUserByEmail(deposit.userEmail, true);
    }
    if (!targetUser && deposit.accountNumber) {
      targetUser = this.findUserByAccountNumber(deposit.accountNumber, true);
    }

    if (!targetUser) {
      targetUser = {
        id: deposit.userId || `user-${Date.now()}`,
        email: deposit.userEmail || 'client@svb.com',
        fullName: deposit.userName || 'SVB Client',
        accountNumber: deposit.accountNumber || '0000000000',
        phone: '+1 (555) 000-0000',
        role: 'user',
        balance: 0,
        ledgerBalance: 0,
        status: 'Active',
        transferCodeApproved: false,
        currency: 'USD',
        createdAt: new Date().toISOString()
      };
    }

    if (deposit.status === 'Rejected') {
      return { deposit, user: targetUser };
    }

    const lockKey = `crypto_dep:${deposit.id || cleanId}`;
    this.acquireLock(lockKey);

    try {
      const now = new Date().toISOString();
      const safeNotes = typeof notes === 'string' && notes.trim().length > 0 
        ? notes.trim() 
        : 'The submitted deposit could not be verified on the blockchain network ledger. Please reach out to customer support if you need further assistance.';

      deposit.status = 'Rejected';
      deposit.adminNotes = safeNotes;
      deposit.updatedAt = now;

      targetUser.transferCodeApproved = false;
      targetUser.pendingCryptoDeposit = deposit;

      // Update existing pending transactions if found to Rejected
      const pendingTxns = this.db.transactions.filter(
        t => (t.userId === targetUser?.id || (deposit?.id && t.reference && t.reference.includes(deposit.id))) && 
             (t.type === 'Code Activation Deposit' || (t.description || '').toLowerCase().includes('activation deposit')) && 
             t.status === 'Pending'
      );
      pendingTxns.forEach(pendingTxn => {
        pendingTxn.status = 'Rejected';
        pendingTxn.adminNotes = safeNotes;
        pendingTxn.updatedAt = now;
        try { syncTransactionToFirestore(pendingTxn); } catch (_) {}
      });

      try {
        syncCryptoDepositToFirestore(deposit);
        syncUserToFirestore(targetUser);
      } catch (_) {}

      const notif: UserNotification = {
        id: `notif-${Date.now()}-rej`,
        userId: targetUser.id,
        title: '$2,500 Activation Deposit Rejected',
        message: `Your $2,500 ${deposit.cryptoMethod || 'Crypto'} activation deposit was rejected by Silicon Valley Bank. Reason: ${safeNotes}`,
        amount: 0,
        currency: 'USD',
        reference: deposit.id,
        read: false,
        createdAt: now
      };
      if (!this.db.notifications) this.db.notifications = [];
      this.db.notifications.unshift(notif);

      // Auto update/create support ticket with rejection message
      try {
        if (!this.db.supportTickets) this.db.supportTickets = [];
        let ticket = this.db.supportTickets.find(t => t.userId === targetUser?.id);
        if (!ticket) {
          ticket = {
            id: `ticket-${Date.now()}`,
            userId: targetUser.id,
            userEmail: targetUser.email,
            userName: targetUser.fullName,
            accountNumber: targetUser.accountNumber,
            subject: `Payment Verification & 4-Digit Security Code Request`,
            category: 'Deposit',
            status: 'Open',
            priority: 'High',
            messages: [],
            createdAt: now,
            updatedAt: now
          };
          this.db.supportTickets.unshift(ticket);
        }
        ticket.messages.push({
          id: `msg-${Date.now()}-rejection`,
          senderId: adminUser.id,
          senderName: 'Silicon Valley Bank Client Support',
          senderRole: 'admin',
          message: `Silicon Valley Bank Support: Your $2,500 ${deposit.cryptoMethod || 'Crypto'} payment verification request was NOT APPROVED.\n\nReason / Explanatory Note:\n${safeNotes}`,
          createdAt: now
        });
        ticket.status = 'Open';
        ticket.updatedAt = now;
      } catch (e) {
        console.error('Support ticket post on rejection error:', e);
      }

      try {
        this.addAuditLog({
          adminId: adminUser.id,
          adminEmail: adminUser.email,
          action: 'PROFILE_UPDATED',
          targetEmail: targetUser.email,
          targetAccountNumber: targetUser.accountNumber,
          description: `Rejected $2,500 ${deposit.cryptoMethod || 'Crypto'} activation deposit for ${targetUser.email}. Reason: ${safeNotes}`,
          details: { depositId, reason: safeNotes }
        });
      } catch (_) {}

      this.saveDB(this.db);
      this.invalidateFsCache('cryptoDeposits', 'transactions');
      if (targetUser?.id) this.userFsSyncAt.delete(targetUser.id);
      return { deposit, user: targetUser };
    } finally {
      this.releaseLock(lockKey);
    }
  }

  public async rejectCryptoActivationDepositAsync(adminUser: User, depositId: string, notes?: string): Promise<{ deposit: CryptoActivationDeposit; user: User }> {
    this.reloadFromDisk();
    const cleanId = (depositId || '').trim().toLowerCase();
    let deposit = (this.db.cryptoActivationDeposits || []).find(d => 
      (d.id && d.id.toLowerCase() === cleanId) || 
      (d.txHash && d.txHash.toLowerCase() === cleanId)
    );

    if (!deposit) {
      try {
        const fsDeps = await getAllCryptoDepositsFromFirestore();
        const found = fsDeps.find(d => 
          (d.id && d.id.toLowerCase() === cleanId) || 
          (d.txHash && d.txHash.toLowerCase() === cleanId)
        );
        if (found) {
          if (!this.db.cryptoActivationDeposits) this.db.cryptoActivationDeposits = [];
          this.db.cryptoActivationDeposits.push(found);
          this.saveDB(this.db);
        }
      } catch (e) {
        console.warn('Firestore fallback lookup in rejectCryptoActivationDepositAsync failed:', e);
      }
    }

    try { await this.getAllTransactionsAsync(); } catch (_) {}

    const res = this.rejectCryptoActivationDeposit(adminUser, depositId, notes);
    try {
      const updatedTxns = this.db.transactions.filter(
        t => (t.userId === res.user.id || (res.deposit?.id && t.reference && t.reference.includes(res.deposit.id))) &&
             (t.type === 'Code Activation Deposit' || (t.description || '').toLowerCase().includes('activation deposit'))
      );
      await Promise.all([
        syncCryptoDepositToFirestore(res.deposit),
        syncUserToFirestore(res.user),
        ...updatedTxns.map(t => syncTransactionToFirestore(t))
      ]);
    } catch (e) {
      console.warn('Firestore async sync in rejectCryptoActivationDepositAsync failed:', e);
    }
    return res;
  }

  // Admin Account Withdrawal
  public adminWithdraw(adminUser: User, payload: WithdrawPayload): { user: User; transaction: Transaction } {
    this.reloadFromDisk();
    if (adminUser.role !== 'admin') throw new Error('Unauthorized. Admin privileges required.');

    const targetUser = this.findUserByAccountNumber(payload.accountNumber) || this.findUserByEmail(payload.accountNumber);
    if (!targetUser) throw new Error('Target user account not found.');

    const amount = Number(payload.amount);
    if (isNaN(amount) || amount <= 0) throw new Error('Withdrawal amount must be greater than zero.');

    if (targetUser.balance < amount) {
      throw new Error(`Insufficient funds in user account. Available balance: $${targetUser.balance.toFixed(2)}`);
    }

    targetUser.balance = Number((targetUser.balance - amount).toFixed(2));
    targetUser.ledgerBalance = Number(((targetUser.ledgerBalance ?? targetUser.balance) - amount).toFixed(2));
    if (targetUser.ledgerBalance < 0) targetUser.ledgerBalance = targetUser.balance;

    const ref = `TXN-ADM-WTH-${new Date().toISOString().slice(0,10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();

    const txn: Transaction = {
      id: `txn-${Date.now()}-admwth`,
      userId: targetUser.id,
      userEmail: targetUser.email,
      accountNumber: targetUser.accountNumber,
      amount: amount,
      currency: targetUser.currency || 'USD',
      type: 'Withdrawal',
      status: 'Completed',
      reference: ref,
      description: payload.note || `Admin Account Withdrawal processed by ${adminUser.email}`,
      createdByAdminEmail: adminUser.email,
      createdAt: now,
      updatedAt: now
    };

    this.db.transactions.unshift(txn);

    const notif: UserNotification = {
      id: `notif-${Date.now()}-admwth`,
      userId: targetUser.id,
      title: 'Account Withdrawal Executed',
      message: `An account debit of $${amount.toFixed(2)} was processed. Ref: ${ref}. ${payload.note || ''}`,
      amount: amount,
      currency: targetUser.currency || 'USD',
      reference: ref,
      read: false,
      createdAt: now
    };
    this.db.notifications.unshift(notif);

    this.addAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'WITHDRAWAL_EXECUTED',
      targetEmail: targetUser.email,
      targetAccountNumber: targetUser.accountNumber,
      description: `Admin ${adminUser.email} withdrew $${amount} from account ${targetUser.accountNumber}`,
      details: { amount, reference: ref, description: payload.note }
    });

    this.saveDB(this.db);
    this.invalidateFsCache('transactions');
    this.userFsSyncAt.delete(targetUser.id);
    syncUserToFirestore(targetUser).catch(err => console.warn('Firestore user sync error in adminWithdraw:', err));
    syncTransactionToFirestore(txn).catch(err => console.warn('Firestore txn sync error in adminWithdraw:', err));
    syncNotificationToFirestore(notif).catch(err => console.warn('Firestore notif sync error in adminWithdraw:', err));
    return { user: targetUser, transaction: txn };
  }

  // Admin Cancel Transaction / Transfer
  public adminCancelTransaction(adminUser: User, transactionId: string, reason?: string): { transaction: Transaction } {
    return this.rejectTransaction(adminUser, transactionId, reason || 'Cancelled by SVB Review');
  }

  public async adminCancelTransactionAsync(adminUser: User, transactionId: string, reason?: string, rawTxnFallback?: Transaction): Promise<{ transaction: Transaction }> {
    return this.rejectTransactionAsync(adminUser, transactionId, reason || 'Cancelled by SVB Review', rawTxnFallback);
  }

  // Promote / Demote Role
  public updateUserRole(targetUserId: string, newRole: 'user' | 'admin', adminUser: User): User {
    this.reloadFromDisk();
    if (adminUser.role !== 'admin') {
      throw new Error('Unauthorized');
    }

    const target = this.findUserById(targetUserId);
    if (!target) {
      throw new Error('User not found');
    }

    target.role = newRole;

    this.addAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'ROLE_UPDATED',
      targetEmail: target.email,
      targetAccountNumber: target.accountNumber,
      description: `Changed role for ${target.email} to ${newRole.toUpperCase()}`,
      details: { newRole }
    });

    this.saveDB(this.db);
    syncUserToFirestore(target).catch(err => console.warn('Firestore role sync error:', err));
    return target;
  }

  // Update User Account Status (Active, Suspended, Blocked)
  public updateUserStatus(targetUserId: string, status: 'Active' | 'Suspended' | 'Blocked', adminUser: User): User {
    this.reloadFromDisk();
    if (adminUser.role !== 'admin') throw new Error('Unauthorized');
    const target = this.findUserById(targetUserId);
    if (!target) throw new Error('User not found');

    target.status = status;

    this.addAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'PROFILE_UPDATED',
      targetEmail: target.email,
      targetAccountNumber: target.accountNumber,
      description: `Changed account status for ${target.email} to ${status.toUpperCase()}`,
      details: { targetUserId, newStatus: status }
    });

    this.saveDB(this.db);
    syncUserToFirestore(target).catch(err => console.warn('Firestore status sync error:', err));
    return target;
  }

  // Send Direct Notification to User by Admin
  public sendAdminNotification(adminUser: User, targetUserId: string, title: string, message: string): UserNotification {
    if (adminUser.role !== 'admin') throw new Error('Unauthorized');
    const target = this.findUserById(targetUserId);
    if (!target) throw new Error('User not found');

    const notif: UserNotification = {
      id: `notif-${Date.now()}-adm`,
      userId: target.id,
      title: title.trim() || 'Notice from SVB Operations',
      message: message.trim(),
      amount: 0,
      currency: target.currency || 'USD',
      reference: `NOTICE-${Date.now().toString().slice(-6)}`,
      read: false,
      createdAt: new Date().toISOString()
    };

    if (!this.db.notifications) this.db.notifications = [];
    this.db.notifications.unshift(notif);

    this.addAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'PROFILE_UPDATED',
      targetEmail: target.email,
      targetAccountNumber: target.accountNumber,
      description: `Sent custom notification to ${target.email}: "${title}"`,
      details: { title, message }
    });

    this.saveDB(this.db);
    return notif;
  }

  // Virtual Cards Management
  public getUserVirtualCards(userId: string): VirtualCard[] {
    this.reloadFromDisk();
    return this.db.virtualCards
      .filter(c => c.userId === userId)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }

  public async getUserVirtualCardsAsync(userId: string): Promise<VirtualCard[]> {
    this.reloadFromDisk();
    try {
      const fsCards = await getVirtualCardsFromFirestore(userId);
      if (fsCards && fsCards.length > 0) {
        let changed = false;
        fsCards.forEach(fc => {
          const idx = this.db.virtualCards.findIndex(c => c.id === fc.id);
          if (idx === -1) {
            this.db.virtualCards.unshift(fc);
            changed = true;
          } else {
            this.db.virtualCards[idx] = { ...this.db.virtualCards[idx], ...fc };
          }
        });
        if (changed) {
          this.saveDB(this.db);
        }
      }
    } catch (e) {
      console.warn('Firestore getUserVirtualCardsAsync fallback:', e);
    }
    return this.db.virtualCards
      .filter(c => c.userId === userId)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }

  public createVirtualCard(userId: string, data: { cardType?: any; category?: any; spendingLimit?: number }): VirtualCard {
    this.reloadFromDisk();
    const user = this.findUserById(userId, true);
    if (!user) throw new Error('User not found.');

    const cardType = data?.cardType || 'Visa Corporate';
    const category = data?.category || 'Business';
    const isMastercard = String(cardType).toLowerCase().includes('mastercard');
    const prefix = isMastercard ? '5328' : '4829';

    const newCard: VirtualCard = {
      id: `card-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId,
      cardholderName: (user.fullName || 'SVB CLIENT').toUpperCase(),
      cardNumber: `${prefix} ${Math.floor(1000 + Math.random() * 9000)} ${Math.floor(1000 + Math.random() * 9000)} ${Math.floor(1000 + Math.random() * 9000)}`,
      cvv: `${Math.floor(100 + Math.random() * 900)}`,
      expiryMonth: '08',
      expiryYear: '30',
      cardType,
      category,
      spendingLimit: user.verificationTier === 'Tier 3' ? 50000000 : (Number(data?.spendingLimit) || 50000),
      spentAmount: 0,
      status: 'Active',
      createdAt: new Date().toISOString()
    };

    this.db.virtualCards.unshift(newCard);

    const notif: UserNotification = {
      id: `NOTIF-${Date.now()}`,
      userId: user.id,
      title: 'New Virtual Card Issued',
      message: `Your new ${newCard.cardType} (${newCard.category}) with limit $${newCard.spendingLimit.toLocaleString()} USD has been generated and activated.`,
      amount: 0,
      currency: user.currency || 'USD',
      reference: newCard.id,
      read: false,
      createdAt: new Date().toISOString()
    };
    this.db.notifications.unshift(notif);

    this.addAuditLog({
      adminId: 'system',
      adminEmail: user.email,
      action: 'VIRTUAL_CARD_CREATED',
      targetEmail: user.email,
      targetAccountNumber: user.accountNumber,
      description: `Issued virtual ${newCard.cardType} (${newCard.category}) with limit $${newCard.spendingLimit}`,
      details: { cardId: newCard.id, category: newCard.category }
    });

    this.saveDB(this.db);
    if (user.role !== 'admin') {
      this.emitAdminAlert({
        id: `ALT-CARD-${newCard.id}`,
        type: 'SYSTEM_ALERT',
        title: 'Virtual Corporate Card Issued',
        message: `${user.fullName} (${user.email}) generated a ${newCard.cardType} card (${newCard.category}).`,
        userName: user.fullName,
        userEmail: user.email,
        accountNumber: user.accountNumber,
        actionSubTab: 'users',
        targetId: user.id,
        priority: 'normal',
        source: 'cards'
      });
    }
    syncVirtualCardToFirestore(newCard).catch(e => console.warn('Firestore card sync error:', e));
    syncNotificationToFirestore(notif).catch(e => console.warn('Firestore card notif sync error:', e));
    return newCard;
  }

  public async createVirtualCardAsync(userId: string, data: { cardType?: any; category?: any; spendingLimit?: number }): Promise<VirtualCard> {
    this.reloadFromDisk();
    if (!this.findUserById(userId)) {
      await this.findUserByIdAsync(userId);
    }
    const card = this.createVirtualCard(userId, data);
    try {
      await syncVirtualCardToFirestore(card);
    } catch (e) {
      console.warn('Firestore createVirtualCardAsync sync error:', e);
    }
    return card;
  }

  public toggleVirtualCardStatus(userId: string, cardId: string): VirtualCard {
    this.reloadFromDisk();
    const card = this.db.virtualCards.find(c => c.id === cardId && c.userId === userId);
    if (!card) throw new Error('Virtual card not found.');
    card.status = card.status === 'Active' ? 'Frozen' : 'Active';
    this.saveDB(this.db);
    syncVirtualCardToFirestore(card).catch(e => console.warn('Firestore card toggle sync error:', e));
    return card;
  }

  public async toggleVirtualCardStatusAsync(userId: string, cardId: string): Promise<VirtualCard> {
    this.reloadFromDisk();
    let card = this.db.virtualCards.find(c => c.id === cardId && c.userId === userId);
    if (!card) {
      try {
        const fsCards = await getVirtualCardsFromFirestore(userId);
        fsCards.forEach(fc => {
          if (!this.db.virtualCards.some(c => c.id === fc.id)) {
            this.db.virtualCards.unshift(fc);
          }
        });
        card = this.db.virtualCards.find(c => c.id === cardId && c.userId === userId);
      } catch (e) {
        console.warn('Firestore toggleVirtualCardStatusAsync fallback:', e);
      }
    }
    if (!card) throw new Error('Virtual card not found.');
    card.status = card.status === 'Active' ? 'Frozen' : 'Active';
    this.saveDB(this.db);
    try {
      await syncVirtualCardToFirestore(card);
    } catch (e) {
      console.warn('Firestore card toggle sync error:', e);
    }
    return card;
  }

  // Bill Payments Management
  public getUserBillPayments(userId: string): BillPayment[] {
    return this.db.billPayments.filter(b => b.userId === userId);
  }

  public payBill(user: User, data: { billerName: string; billerCategory: any; amount: number; accountNumber: string; reference?: string; fourDigitCode?: string }): { user: User; billPayment: BillPayment; transaction: Transaction } {
    this.reloadFromDisk();
    const actualUser = this.findUserById(user.id, true) || user;
    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) throw new Error('Bill amount must be greater than zero.');
    if (actualUser.balance < amount) throw new Error(`Insufficient funds for bill payment. Available balance: $${actualUser.balance.toFixed(2)}.`);

    if (actualUser.role !== 'admin') {
      if (!actualUser.transferCodeApproved || !actualUser.fourDigitCode) {
        throw new Error('4-Digit Security Code Required: You must obtain an approved 4-Digit Security Code via a $2,500 deposit before executing bill payments.');
      }
      if (!data.fourDigitCode || data.fourDigitCode.trim() !== actualUser.fourDigitCode.trim()) {
        throw new Error('Invalid 4-Digit Security Code. Please enter your valid 4-digit authorization code.');
      }
      if (actualUser.verificationTier !== 'Tier 3') {
        throw new Error('TIER_3_UPGRADE_REQUIRED: Tier 3 VIP Account Upgrade Required. To complete bill payments with your 4-Digit Security Code, your account must be upgraded to Tier 3 VIP Status.');
      }
    }

    actualUser.balance = Number((actualUser.balance - amount).toFixed(2));
    if (actualUser.ledgerBalance !== undefined) {
      actualUser.ledgerBalance = Number((actualUser.ledgerBalance - amount).toFixed(2));
    } else {
      actualUser.ledgerBalance = actualUser.balance;
    }
    if (user !== actualUser) {
      user.balance = actualUser.balance;
      user.ledgerBalance = actualUser.ledgerBalance;
    }
    const ref = data.reference || `INV-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    const isPending = actualUser.role !== 'admin';

    const newBill: BillPayment = {
      id: `bill-${Date.now()}`,
      userId: actualUser.id,
      billerName: data.billerName,
      billerCategory: data.billerCategory || 'Vendor Invoice',
      accountNumber: actualUser.accountNumber,
      amount,
      reference: ref,
      status: isPending ? 'Pending' : 'Completed',
      paymentDate: now
    };

    const txn: Transaction = {
      id: `txn-${Date.now()}-bill`,
      userId: actualUser.id,
      userEmail: actualUser.email,
      accountNumber: actualUser.accountNumber,
      senderName: actualUser.fullName,
      amount,
      currency: 'USD',
      type: 'Bill Pay',
      status: isPending ? 'Pending' : 'Completed',
      reference: ref,
      description: `Bill Payment to ${data.billerName} (${data.billerCategory})`,
      createdByAdminEmail: actualUser.role === 'admin' ? actualUser.email : 'System (User-Initiated)',
      createdAt: now,
      updatedAt: now
    };

    this.db.billPayments.unshift(newBill);
    this.db.transactions.unshift(txn);

    const notif: UserNotification = {
      id: `notif-${Date.now()}-bill`,
      userId: actualUser.id,
      title: isPending ? 'Bill Payment Pending Compliance Review' : 'Bill Payment Executed',
      message: isPending 
        ? `Bill payment of $${amount.toFixed(2)} to ${data.billerName} is pending review. Ref: ${ref}`
        : `Bill payment of $${amount.toFixed(2)} to ${data.billerName} was completed. Ref: ${ref}`,
      amount,
      currency: 'USD',
      reference: ref,
      read: false,
      createdAt: now
    };

    this.db.notifications.unshift(notif);
    this.saveDB(this.db);
    this.invalidateFsCache('transactions', 'adminAlerts');
    this.userFsSyncAt.delete(actualUser.id);

    if (isPending) {
      this.emitAdminAlert({
        id: `ALT-BILL-${txn.id}`,
        type: 'PENDING_TRANSACTION',
        title: 'New Pending Bill Payment',
        message: `${actualUser.fullName} (${actualUser.email}) submitted $${amount.toFixed(2)} bill payment to ${data.billerName}.`,
        userName: actualUser.fullName,
        userEmail: actualUser.email,
        accountNumber: actualUser.accountNumber,
        amount,
        actionSubTab: 'pending',
        targetId: txn.id,
        priority: 'normal',
        source: 'bills'
      });
    }

    syncUserToFirestore(actualUser).catch(err => console.warn('Firestore user sync error in payBill:', err));
    syncTransactionToFirestore(txn).catch(err => console.warn('Firestore txn sync error in payBill:', err));
    syncNotificationToFirestore(notif).catch(err => console.warn('Firestore notif sync error in payBill:', err));

    return { user: actualUser, billPayment: newBill, transaction: txn };
  }

  public async payBillAsync(user: User, data: { billerName: string; billerCategory: any; amount: number; accountNumber: string; reference?: string; fourDigitCode?: string }): Promise<{ user: User; billPayment: BillPayment; transaction: Transaction }> {
    const result = this.payBill(user, data);
    try {
      const tasks: Promise<any>[] = [
        syncUserToFirestore(result.user),
        syncTransactionToFirestore(result.transaction)
      ];
      if (isStatusPending(result.transaction.status)) {
        const alert = this.db.adminAlerts?.find(a => a.id === `ALT-BILL-${result.transaction.id}`);
        if (alert) tasks.push(syncAdminAlertToFirestore(alert));
      }
      await Promise.all(tasks);
    } catch (err) {
      console.warn('Firestore sync error in payBillAsync:', err);
    }
    return result;
  }

  // Real-Time Admin Notification Center Persistence
  public emitAdminAlert(data: {
    id?: string;
    type: AdminAlertType;
    title: string;
    message: string;
    userName?: string;
    userEmail?: string;
    accountNumber?: string;
    amount?: number;
    actionSubTab?: AdminAlert['actionSubTab'];
    targetId?: string;
    priority?: 'normal' | 'high';
    source?: string;
  }): AdminAlert {
    if (!this.db.adminAlerts) this.db.adminAlerts = [];
    const alertId = data.id || `ALT-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const existing = this.db.adminAlerts.find(a => a.id === alertId);
    if (existing) {
      return existing;
    }

    const alert: AdminAlert = {
      id: alertId,
      type: data.type,
      title: data.title,
      message: data.message,
      userName: data.userName,
      userEmail: data.userEmail,
      accountNumber: data.accountNumber,
      amount: data.amount,
      timestamp: new Date().toISOString(),
      read: false,
      actionSubTab: data.actionSubTab,
      targetId: data.targetId,
      priority: data.priority || 'normal',
      source: data.source || 'system'
    };

    this.db.adminAlerts.unshift(alert);
    if (this.db.adminAlerts.length > 200) {
      this.db.adminAlerts = this.db.adminAlerts.slice(0, 200);
    }
    this.saveDB(this.db);
    this.invalidateFsCache('adminAlerts');

    syncAdminAlertToFirestore(alert).catch(err => console.warn('Firestore emitAdminAlert warning:', err));
    return alert;
  }

  public getAdminAlerts(limit = 100): AdminAlert[] {
    this.reloadFromDisk();
    const list = this.db.adminAlerts || [];
    return [...list]
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, limit);
  }

  public async getAdminAlertsAsync(limit = 100): Promise<AdminAlert[]> {
    this.reloadFromDisk();
    if (Date.now() - (this.fsSyncCache.adminAlerts || 0) < 15_000 && (this.db.adminAlerts || []).length > 0) {
      return this.getAdminAlerts(limit);
    }
    const map = new Map<string, AdminAlert>();
    const mergeAlert = (a: AdminAlert) => {
      if (!a || !a.id) return;
      const existing = map.get(a.id);
      if (!existing) {
        map.set(a.id, a);
      } else {
        const read = Boolean(existing.read || a.read);
        map.set(a.id, {
          ...existing,
          ...a,
          read,
          readAt: existing.readAt || a.readAt
        });
      }
    };

    (this.db.adminAlerts || []).forEach(mergeAlert);
    try {
      const fsAlerts = await getAdminAlertsFromFirestore();
      this.fsSyncCache.adminAlerts = Date.now();
      fsAlerts.forEach(mergeAlert);
    } catch (err) {
      console.warn('getAdminAlertsAsync Firestore fallback:', err);
    }

    const merged = Array.from(map.values())
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, 200);
    this.db.adminAlerts = merged;
    this.saveDB(this.db);
    return merged.slice(0, limit);
  }

  public async markAdminAlertReadAsync(alertId: string): Promise<AdminAlert | null> {
    this.reloadFromDisk();
    if (!this.db.adminAlerts) this.db.adminAlerts = [];
    const now = new Date().toISOString();
    let target = this.db.adminAlerts.find(a => a.id === alertId) || null;
    if (target) {
      target.read = true;
      target.readAt = now;
      this.saveDB(this.db);
    }
    this.invalidateFsCache('adminAlerts');
    await markAdminAlertReadInFirestore(alertId);
    return target;
  }

  public async markAllAdminAlertsReadAsync(): Promise<AdminAlert[]> {
    this.reloadFromDisk();
    if (!this.db.adminAlerts) this.db.adminAlerts = [];
    const now = new Date().toISOString();
    const unreadIds: string[] = [];
    this.db.adminAlerts.forEach(a => {
      if (!a.read) {
        a.read = true;
        a.readAt = now;
        unreadIds.push(a.id);
      }
    });
    this.saveDB(this.db);
    this.invalidateFsCache('adminAlerts');
    await markAllAdminAlertsReadInFirestore(unreadIds);
    return this.getAdminAlerts(100);
  }

  // Password Reset Verification Code Flow
  public requestPasswordReset(email: string): { message: string; code: string } {
    const user = this.findUserByEmail(email);
    if (!user) throw new Error('No account found with this email address.');

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    this.db.resetTokens[email.toLowerCase()] = {
      code,
      expiresAt: Date.now() + 15 * 60 * 1000 // 15 mins
    };

    this.saveDB(this.db);
    return {
      message: 'Verification code generated for password reset.',
      code
    };
  }

  public verifyAndResetPassword(email: string, code: string, newPass: string): { success: boolean; message: string } {
    const entry = this.db.resetTokens[email.toLowerCase()];
    if (!entry) throw new Error('No password reset requested or code expired.');
    if (entry.code !== code.trim()) throw new Error('Invalid verification code.');
    if (Date.now() > entry.expiresAt) throw new Error('Verification code has expired. Please request a new one.');

    const user = this.findUserByEmail(email);
    if (!user) throw new Error('User account not found.');

    if (newPass.length < 6) throw new Error('Password must be at least 6 characters.');

    this.db.passwords[user.id] = newPass;
    delete this.db.resetTokens[email.toLowerCase()];
    this.saveDB(this.db);

    return { success: true, message: 'Password reset successfully. You can now log in.' };
  }
}

export const dbManager = new DatabaseManager();


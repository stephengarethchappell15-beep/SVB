import React, { useState, useEffect, useMemo, useRef } from 'react';
import { User, Transaction, AuditLog, DepositPayload, CryptoActivationDeposit, Tier3VerificationRequest, isStatusPending, isStatusApproved, isStatusRejected, isDepositTransaction } from '../types';
import { api } from '../services/api';
import { AdminDepositPanel } from './AdminDepositPanel';
import { AdminAuditLogs } from './AdminAuditLogs';
import { CustomerSupportPanel } from './CustomerSupportPanel';
import { 
  subscribeCryptoAddressesFromFirestore,
  subscribeAllUsersFromFirestore,
  subscribeCryptoDepositsFromFirestore,
  subscribeVerificationsFromFirestore,
  subscribeTransactionsFromFirestore
} from '../lib/firebase';
import { dbStore } from '../services/dbStore';
import { subscribeRealtimeUpdates } from '../services/realtimeBus';
import { 
  AdminAlert, 
  subscribeAdminAlerts, 
  playAdminAlertChime, 
  requestAdminNotificationPermission,
  isAdminAlertMuted,
  setAdminAlertMuted
} from '../services/adminAlerts';
import { ShieldAlert, Users, Sparkles, FileText, Headphones, Search, UserCheck, Shield, DollarSign, ArrowUpRight, CheckCircle2, XCircle, Clock, Key, ArrowDownRight, Ban, ShieldCheck, UserPlus, X, Plus, Bell, Volume2, VolumeX, Radio, Zap, Check, AlertCircle, Eye } from 'lucide-react';
import { BackButton } from './BackButton';
import { useNavigation } from '../context/NavigationContext';

interface AdminPanelProps {
  adminUser: User;
  onDepositSuccess: (updatedUser: User, transaction: Transaction) => void;
  adminAlerts?: AdminAlert[];
  unreadMessagesCount?: number;
  soundMuted?: boolean;
  onToggleMute?: () => void;
  onOpenNotificationsCenter?: () => void;
  onSelectAdminAlert?: (alert: AdminAlert) => void;
  onOpenReceipt?: (txn: Transaction) => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  adminUser,
  onDepositSuccess,
  adminAlerts: propAdminAlerts,
  unreadMessagesCount = 0,
  soundMuted: propSoundMuted,
  onToggleMute,
  onOpenNotificationsCenter,
  onSelectAdminAlert,
  onOpenReceipt
}) => {
  const { currentSubTab, currentData, setSubTab: navSetSubTab } = useNavigation();
  const [subTab, setSubTabState] = useState<'pending' | 'users' | 'funding' | 'crypto' | 'withdraw' | 'audit' | 'support' | 'verifications'>('pending');
  const [selectedSupportTicketId, setSelectedSupportTicketId] = useState<string | null>(null);

  const setSubTab = (newTab: 'pending' | 'users' | 'funding' | 'crypto' | 'withdraw' | 'audit' | 'support' | 'verifications') => {
    setSubTabState(newTab);
    navSetSubTab(newTab);
  };

  useEffect(() => {
    if (currentSubTab && ['pending', 'users', 'funding', 'crypto', 'withdraw', 'audit', 'support', 'verifications'].includes(currentSubTab)) {
      setSubTabState(currentSubTab as any);
    }
  }, [currentSubTab]);

  useEffect(() => {
    if (currentData && (currentData.ticketId || currentData.targetId)) {
      setSelectedSupportTicketId(currentData.ticketId || currentData.targetId);
    }
  }, [currentData]);
  const [allUsers, setAllUsers] = useState<User[]>(() => dbStore.getUsers());
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUserForDeposit, setSelectedUserForDeposit] = useState<User | null>(null);
  const isFirstSearchMount = useRef(true);

  // Create User Account Modal State
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newAccountPin, setNewAccountPin] = useState('1234');
  const [createUserLoading, setCreateUserLoading] = useState(false);
  const [createUserError, setCreateUserError] = useState<string | null>(null);
  const [createUserSuccess, setCreateUserSuccess] = useState<string | null>(null);

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateUserError(null);
    setCreateUserSuccess(null);
    setCreateUserLoading(true);

    try {
      const res = await api.register({
        fullName: newFullName,
        email: newEmail,
        phone: newPhone,
        password: newPassword || 'password123',
        accountPin: newAccountPin || '1234'
      });
      setCreateUserSuccess(`User account created successfully! Generated Account Number: ${res.user.accountNumber}`);
      setNewFullName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewAccountPin('1234');
      fetchUsers(searchQuery);
    } catch (err: any) {
      setCreateUserError(err.message || 'Failed to create user account.');
    } finally {
      setCreateUserLoading(false);
    }
  };

  // Tier 3 Verifications State
  const [verifications, setVerifications] = useState<Tier3VerificationRequest[]>([]);
  const [loadingVerifs, setLoadingVerifs] = useState(false);

  // Crypto Deposits State
  const [cryptoDeposits, setCryptoDeposits] = useState<CryptoActivationDeposit[]>([]);
  const [loadingCrypto, setLoadingCrypto] = useState(false);
  const [btcAddress, setBtcAddress] = useState('');
  const [usdtAddress, setUsdtAddress] = useState('');
  const [loadingWallets, setLoadingWallets] = useState(true);
  const [updatingWallets, setUpdatingWallets] = useState(false);
  const [walletMsg, setWalletMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchCryptoAddresses = async () => {
    setLoadingWallets(true);
    try {
      const res = await api.getCryptoAddresses();
      if (res.addresses) {
        setBtcAddress(res.addresses.BTC || '');
        setUsdtAddress(res.addresses.USDT || '');
      }
    } catch (err) {
      console.error(err);
      setWalletMsg({ type: 'error', text: 'Unable to load global treasury wallet addresses. Please refresh.' });
    } finally {
      setLoadingWallets(false);
    }
  };

  useEffect(() => {
    fetchCryptoAddresses();

    // Subscribe to live Firestore updates
    const unsub = subscribeCryptoAddressesFromFirestore((addrs) => {
      dbStore.updateCryptoAddresses(addrs);
      if (typeof addrs.BTC === 'string') setBtcAddress(addrs.BTC);
      if (typeof addrs.USDT === 'string') setUsdtAddress(addrs.USDT);
      setLoadingWallets(false);
    });

    const handleWindowUpdate = (e: any) => {
      if (e.detail) {
        if (typeof e.detail.BTC === 'string') setBtcAddress(e.detail.BTC);
        if (typeof e.detail.USDT === 'string') setUsdtAddress(e.detail.USDT);
      }
    };
    window.addEventListener('crypto-addresses-updated', handleWindowUpdate);

    const unsubBus = subscribeRealtimeUpdates((event) => {
      if (event.type === 'CRYPTO_ADDRESSES_UPDATED' && event.data) {
        if (typeof event.data.BTC === 'string') setBtcAddress(event.data.BTC);
        if (typeof event.data.USDT === 'string') setUsdtAddress(event.data.USDT);
      }
    });

    return () => {
      unsub();
      unsubBus();
      window.removeEventListener('crypto-addresses-updated', handleWindowUpdate);
    };
  }, []);

  const handleUpdateWallets = async (e: React.FormEvent) => {
    e.preventDefault();
    setWalletMsg(null);
    const cleanBtc = btcAddress.trim();
    const cleanUsdt = usdtAddress.trim();
    if (!cleanBtc || !cleanUsdt) {
      setWalletMsg({ type: 'error', text: 'Both BTC and USDT treasury addresses are required.' });
      return;
    }
    setUpdatingWallets(true);
    try {
      const res = await api.updateCryptoAddresses({ BTC: cleanBtc, USDT: cleanUsdt });
      if (res.addresses) {
        setBtcAddress(res.addresses.BTC || cleanBtc);
        setUsdtAddress(res.addresses.USDT || cleanUsdt);
      }
      setWalletMsg({ type: 'success', text: 'Crypto deposit wallet addresses updated successfully globally!' });
    } catch (err: any) {
      setWalletMsg({ type: 'error', text: err.message || 'Failed to update wallet addresses.' });
    } finally {
      setUpdatingWallets(false);
    }
  };

  // Admin Withdraw Form State
  const [withdrawTarget, setWithdrawTarget] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawNote, setWithdrawNote] = useState('');
  const [withdrawLoading, setWithdrawLoading] = useState(false);
  const [withdrawMsg, setWithdrawMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // All System Transactions for Admin Cancel
  const [sysTxns, setSysTxns] = useState<Transaction[]>([]);
  const [loadingTxns, setLoadingTxns] = useState(false);
  const [pendingQueueSearch, setPendingQueueSearch] = useState('');

  // Workflow Protection & Confirmation State
  const [processingIds, setProcessingIds] = useState<Record<string, boolean>>({});
  const [actionCompleteMsg, setActionCompleteMsg] = useState<{ id: string; text: string; type: 'success' | 'error' } | null>(null);

  // Status Filter for Pending Queue
  const [pendingFilter, setPendingFilter] = useState<'Pending' | 'Approved' | 'Rejected' | 'All'>('Pending');

  // Status Filter for Crypto Deposits
  const [cryptoFilter, setCryptoFilter] = useState<'Pending' | 'Approved' | 'Rejected' | 'All'>('Pending');

  // Status Filter for Tier 3 Verifications
  const [verifFilter, setVerifFilter] = useState<'Pending' | 'Approved' | 'Rejected' | 'All'>('Pending');

  // Real-Time Admin Alerts & Sound State
  const [liveAlerts, setLiveAlerts] = useState<AdminAlert[]>([]);
  const [localSoundMuted, setLocalSoundMuted] = useState(() => isAdminAlertMuted());
  const effectiveMuted = typeof propSoundMuted === 'boolean' ? propSoundMuted : localSoundMuted;
  const effectiveAlerts = useMemo(() => {
    const map = new Map<string, AdminAlert>();
    [...(propAdminAlerts || []), ...liveAlerts].forEach(a => {
      if (!a || !a.id) return;
      const existing = map.get(a.id);
      map.set(a.id, existing ? { ...existing, ...a, read: Boolean(existing.read || a.read) } : a);
    });
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );
  }, [propAdminAlerts, liveAlerts]);
  const unreadAlertsCount = effectiveAlerts.filter(a => !a.read).length;

  const handleMuteToggle = () => {
    if (onToggleMute) {
      onToggleMute();
    } else {
      const next = !localSoundMuted;
      setLocalSoundMuted(next);
      setAdminAlertMuted(next);
      if (!next) playAdminAlertChime(true);
    }
  };

  const mergeUsersIntoMaster = (incoming: User[]) => {
    if (!incoming || incoming.length === 0) return;
    setAllUsers(prev => {
      const map = new Map<string, User>();
      prev.forEach(u => {
        if (u && (u.email || u.id)) {
          map.set((u.email || u.id).trim().toLowerCase(), u);
        }
      });
      incoming.forEach(u => {
        if (u && (u.email || u.id)) {
          const key = (u.email || u.id).trim().toLowerCase();
          const existing = map.get(key);
          map.set(key, existing ? { ...existing, ...u } : u);
        }
      });
      return Array.from(map.values()).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    });
  };

  const setUsers = (updater: User[] | ((prev: User[]) => User[])) => {
    if (typeof updater === 'function') {
      setAllUsers(updater);
    } else {
      mergeUsersIntoMaster(updater);
    }
  };

  const users = useMemo(() => {
    const rawQ = searchQuery.trim().toLowerCase();
    if (!rawQ) return allUsers;
    const cleanQ = rawQ.replace(/[^a-z0-9]/g, '');
    return allUsers.filter(u => {
      if (!u) return false;
      const email = (u.email || '').toLowerCase();
      const name = (u.fullName || '').toLowerCase();
      const id = (u.id || '').toLowerCase();
      const rawAcc = (u.accountNumber || '').toLowerCase();
      const accClean = rawAcc.replace(/[^a-z0-9]/g, '');
      const phone = (u.phone || '').toLowerCase();
      const phoneClean = phone.replace(/[^a-z0-9]/g, '');
      return (
        email.includes(rawQ) ||
        name.includes(rawQ) ||
        id.includes(rawQ) ||
        rawAcc.includes(rawQ) ||
        phone.includes(rawQ) ||
        (cleanQ.length > 0 && accClean.includes(cleanQ)) ||
        (cleanQ.length > 0 && phoneClean.includes(cleanQ))
      );
    });
  }, [allUsers, searchQuery]);

  const fetchUsers = async (query = '') => {
    try {
      setLoadingUsers(true);
      const res = await api.searchUsers(query);
      mergeUsersIntoMaster(res.users || []);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchCryptoDeposits = async () => {
    try {
      setLoadingCrypto(true);
      const res = await api.getCryptoActivationDeposits();
      setCryptoDeposits(res.deposits);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingCrypto(false);
    }
  };

  const fetchVerifications = async () => {
    try {
      setLoadingVerifs(true);
      const res = await api.getVerifications();
      setVerifications(res.verifications);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingVerifs(false);
    }
  };

  const fetchSysTxns = async (background = false) => {
    try {
      if (!background) setLoadingTxns(true);
      const res = await api.getAllTransactions();
      setSysTxns(res.transactions || []);
    } catch (err: any) {
      console.error(err);
    } finally {
      if (!background) setLoadingTxns(false);
    }
  };

  useEffect(() => {
    fetchUsers('');
    fetchSysTxns();
    fetchCryptoDeposits();
    fetchVerifications();
    requestAdminNotificationPermission();

    // 1. Subscribe to Live Firestore Users (merge without wiping server-only users or active search)
    const unsubUsers = subscribeAllUsersFromFirestore((liveUsers) => {
      if (liveUsers && liveUsers.length > 0) {
        liveUsers.forEach(u => dbStore.saveUser(u));
        mergeUsersIntoMaster(liveUsers);
      }
    });

    // 2. Subscribe to Live Crypto Activation Deposits ($2,500 deposit for 4-digit code)
    const unsubCrypto = subscribeCryptoDepositsFromFirestore((liveDeposits) => {
      if (liveDeposits) {
        liveDeposits.forEach(d => dbStore.addCryptoDeposit(d));
      }
      const local = dbStore.getCryptoDeposits();
      const map = new Map<string, CryptoActivationDeposit>();
      const isFinal = (st?: string) => isStatusApproved(st) || isStatusRejected(st);

      const addOrMerge = (dep: CryptoActivationDeposit) => {
        if (!dep || !dep.id) return;
        const key = dep.id.trim().toLowerCase();
        const existing = map.get(key);
        if (existing) {
          let keepStatus = dep.status || existing.status;
          if (isFinal(existing.status) && !isFinal(dep.status)) {
            keepStatus = existing.status;
          } else if (isFinal(dep.status)) {
            keepStatus = dep.status;
          }
          const merged: CryptoActivationDeposit = {
            ...existing,
            ...dep,
            status: keepStatus,
            updatedAt: dep.updatedAt || existing.updatedAt || new Date().toISOString()
          };
          map.set(key, merged);
        } else {
          map.set(key, dep);
        }
      };

      local.forEach(addOrMerge);
      if (liveDeposits) liveDeposits.forEach(addOrMerge);
      const merged = Array.from(map.values()).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setCryptoDeposits(merged);
    });

    // 3. Subscribe to Live Tier 3 Verifications
    const unsubVerifs = subscribeVerificationsFromFirestore((liveVerifs) => {
      if (liveVerifs) {
        liveVerifs.forEach(v => dbStore.addVerification(v));
      }
      const local = dbStore.getVerifications();
      const map = new Map<string, Tier3VerificationRequest>();
      const isFinal = (st?: string) => isStatusApproved(st) || isStatusRejected(st);

      const addOrMerge = (v: Tier3VerificationRequest) => {
        if (!v || !v.id) return;
        const key = v.id.trim().toLowerCase();
        const existing = map.get(key);
        if (existing) {
          let keepStatus = v.status || existing.status;
          if (isFinal(existing.status) && !isFinal(v.status)) {
            keepStatus = existing.status;
          } else if (isFinal(v.status)) {
            keepStatus = v.status;
          }
          const merged: Tier3VerificationRequest = {
            ...existing,
            ...v,
            status: keepStatus,
            updatedAt: v.updatedAt || existing.updatedAt || new Date().toISOString()
          };
          map.set(key, merged);
        } else {
          map.set(key, v);
        }
      };

      local.forEach(addOrMerge);
      if (liveVerifs) liveVerifs.forEach(addOrMerge);
      const merged = Array.from(map.values()).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setVerifications(merged);
    });

    // 4. Subscribe to Live Transactions
    const unsubTxns = subscribeTransactionsFromFirestore(null, (liveTxns) => {
      if (liveTxns) {
        liveTxns.forEach(t => dbStore.addTransaction(t));
      }
      const local = dbStore.getTransactions();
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

      local.forEach(addOrMerge);
      if (liveTxns) liveTxns.forEach(addOrMerge);
      const merged = Array.from(map.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setSysTxns(merged);
    });

    let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleBgRefresh = (includeCrypto = false) => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      realtimeTimer = setTimeout(() => {
        fetchSysTxns(true);
        if (includeCrypto) fetchCryptoDeposits();
      }, 350);
    };

    // 5. Subscribe to Instant Admin Alerts
    const unsubAlerts = subscribeAdminAlerts((newAlert) => {
      setLiveAlerts(prev => [newAlert, ...prev.filter(a => a.id !== newAlert.id).slice(0, 29)]);
      if (newAlert.type === 'PENDING_TRANSACTION' || newAlert.type === '4_DIGIT_CODE_PAYMENT' || newAlert.type === 'PAYMENT_PROOF_UPLOAD') {
        scheduleBgRefresh(true);
      }
    });

    // 6. Subscribe to cross-tab / same-tab Realtime Bus updates
    const unsubRealtime = subscribeRealtimeUpdates((event) => {
      if (event.type === 'TRANSACTION_UPDATED' || event.type === 'DEPOSIT_UPDATED' || event.type === 'USER_UPDATED') {
        scheduleBgRefresh(event.type === 'DEPOSIT_UPDATED');
      }
    });

    return () => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      unsubUsers();
      unsubCrypto();
      unsubVerifs();
      unsubTxns();
      unsubAlerts();
      unsubRealtime();
    };
  }, []);

  useEffect(() => {
    if (isFirstSearchMount.current) {
      isFirstSearchMount.current = false;
      return;
    }
    const timer = setTimeout(() => {
      fetchUsers(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if ((subTab === 'pending' || subTab === 'withdraw') && sysTxns.length === 0) fetchSysTxns(false);
    if (subTab === 'crypto' && cryptoDeposits.length === 0) fetchCryptoDeposits();
    if (subTab === 'verifications' && verifications.length === 0) fetchVerifications();
    if (subTab === 'users' && allUsers.length === 0) fetchUsers(searchQuery);
  }, [subTab]);

  const handleApproveVerif = async (verifId: string) => {
    if (processingIds[verifId]) return;

    const target = verifications.find(v => v.id === verifId);
    if (target && isStatusApproved(target.status)) {
      setActionCompleteMsg({ id: verifId, text: 'This Tier 3 verification has already been approved.', type: 'error' });
      return;
    }
    if (target && isStatusRejected(target.status)) {
      setActionCompleteMsg({ id: verifId, text: 'This Tier 3 verification has already been rejected.', type: 'error' });
      return;
    }

    const notes = 'Approved by SVB Compliance Review';

    setProcessingIds(prev => ({ ...prev, [verifId]: true }));
    setVerifications(prev => prev.map(v => v.id === verifId ? { ...v, status: 'Approved', updatedAt: new Date().toISOString() } : v));

    try {
      await api.approveVerification(verifId, notes);
      setActionCompleteMsg({
        id: verifId,
        text: `Action Complete: Tier 3 VIP Upgrade Approved for ${target?.userName || 'client'}.`,
        type: 'success'
      });
      await Promise.all([
        fetchVerifications(),
        fetchUsers(searchQuery)
      ]);
    } catch (err: any) {
      console.error('Approval failed:', err);
      await fetchVerifications();
    } finally {
      setProcessingIds(prev => {
        const next = { ...prev };
        delete next[verifId];
        return next;
      });
    }
  };

  const handleRejectVerif = async (verifId: string) => {
    if (processingIds[verifId]) return;

    const target = verifications.find(v => v.id === verifId);
    if (target && (isStatusApproved(target.status) || isStatusRejected(target.status))) {
      return;
    }

    const notes = 'Declined by SVB Compliance Review - Criteria not met';

    setProcessingIds(prev => ({ ...prev, [verifId]: true }));
    setVerifications(prev => prev.map(v => v.id === verifId ? { ...v, status: 'Rejected', updatedAt: new Date().toISOString() } : v));

    try {
      await api.rejectVerification(verifId, notes);
      setActionCompleteMsg({
        id: verifId,
        text: `Action Complete: Tier 3 Verification Rejected and reset for client refill.`,
        type: 'success'
      });
      await Promise.all([
        fetchVerifications(),
        fetchUsers(searchQuery)
      ]);
    } catch (err: any) {
      console.error('Rejection failed:', err);
      await fetchVerifications();
    } finally {
      setProcessingIds(prev => {
        const next = { ...prev };
        delete next[verifId];
        return next;
      });
    }
  };

  const handleToggleRole = async (userId: string, currentRole: 'user' | 'admin') => {
    const nextRole = currentRole === 'admin' ? 'user' : 'admin';

    try {
      await api.toggleRole(userId, nextRole);
      setActionCompleteMsg({
        id: `role-${userId}`,
        text: `Role updated to ${nextRole === 'admin' ? 'SVB Review' : 'User'}.`,
        type: 'success'
      });
      fetchUsers(searchQuery);
    } catch (err: any) {
      console.error('Failed to update role:', err);
      setActionCompleteMsg({
        id: `role-${userId}`,
        text: err?.message || 'Failed to update user role.',
        type: 'error'
      });
    }
  };

  const handleApproveCrypto = async (depId: string) => {
    if (processingIds[depId]) return;

    const target = cryptoDeposits.find(d => d.id === depId);
    if (target && isStatusApproved(target.status)) {
      setActionCompleteMsg({ id: depId, text: 'This crypto deposit has already been approved.', type: 'error' });
      return;
    }
    if (target && isStatusRejected(target.status)) {
      setActionCompleteMsg({ id: depId, text: 'This crypto deposit has already been rejected.', type: 'error' });
      return;
    }

    setProcessingIds(prev => ({ ...prev, [depId]: true }));
    // Optimistically update crypto deposits state
    setCryptoDeposits(prev => prev.map(d => d.id === depId ? { ...d, status: 'Approved', updatedAt: new Date().toISOString() } : d));

    try {
      const res = await api.approveCryptoActivationDeposit(depId);
      const recipientName = res?.user?.fullName || target?.userName || 'Client';
      const issuedCode = res?.code || res?.deposit?.generatedCode || '0000';
      setActionCompleteMsg({
        id: depId,
        text: `Action Complete: Approved & Issued 4-Digit Code [ ${issuedCode} ] to ${recipientName}. $2,500 credited to balance.`,
        type: 'success'
      });
      await Promise.all([
        fetchCryptoDeposits(),
        fetchSysTxns(),
        fetchUsers(searchQuery)
      ]);
    } catch (err: any) {
      setActionCompleteMsg({ id: depId, text: err?.message || 'Crypto activation approval failed.', type: 'error' });
      await fetchCryptoDeposits();
    } finally {
      setProcessingIds(prev => {
        const next = { ...prev };
        delete next[depId];
        return next;
      });
    }
  };

  const handleRejectCrypto = async (depId: string) => {
    if (processingIds[depId]) return;

    const target = cryptoDeposits.find(d => d.id === depId);
    if (target && (isStatusApproved(target.status) || isStatusRejected(target.status))) {
      setActionCompleteMsg({ id: depId, text: 'This deposit has already been processed.', type: 'error' });
      return;
    }

    const reason = 'Crypto activation deposit rejected by SVB Treasury Review';

    setProcessingIds(prev => ({ ...prev, [depId]: true }));
    setCryptoDeposits(prev => prev.map(d => d.id === depId ? { ...d, status: 'Rejected', updatedAt: new Date().toISOString() } : d));

    try {
      await api.rejectCryptoActivationDeposit(depId, reason || undefined);
      setActionCompleteMsg({
        id: depId,
        text: `Action Complete: Crypto activation deposit rejected. Notice dispatched to client.`,
        type: 'success'
      });
      await Promise.all([
        fetchCryptoDeposits(),
        fetchSysTxns()
      ]);
    } catch (err: any) {
      setActionCompleteMsg({ id: depId, text: err?.message || 'Crypto activation rejection failed.', type: 'error' });
      await fetchCryptoDeposits();
    } finally {
      setProcessingIds(prev => {
        const next = { ...prev };
        delete next[depId];
        return next;
      });
    }
  };

  const handleExecuteAdminWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawMsg(null);
    setWithdrawLoading(true);

    try {
      const res = await api.adminWithdraw({
        bankName: 'Silicon Valley Bank SVB Review Direct',
        routingNumber: '121000358',
        accountNumber: withdrawTarget.trim(),
        accountHolderName: 'SVB Review Withdrawal',
        amount: Number(withdrawAmount),
        note: withdrawNote.trim() || 'SVB Review initiated debit'
      });
      setWithdrawMsg({ type: 'success', text: `Successfully debited $${Number(withdrawAmount).toFixed(2)} from user ${res.updatedUser.fullName}.` });
      setWithdrawAmount('');
      setWithdrawNote('');
      fetchUsers(searchQuery);
    } catch (err: any) {
      setWithdrawMsg({ type: 'error', text: err.message || 'Withdrawal failed.' });
    } finally {
      setWithdrawLoading(false);
    }
  };

  const handleApproveTxn = async (txnId: string, defaultSenderName?: string) => {
    if (processingIds[txnId]) return;

    const txn = sysTxns.find(t => t.id === txnId || (t.reference && t.reference === txnId));
    if (txn && isStatusApproved(txn.status)) {
      setActionCompleteMsg({ id: txnId, text: 'This transaction has already been approved.', type: 'error' });
      return;
    }
    if (txn && isStatusRejected(txn.status)) {
      setActionCompleteMsg({ id: txnId, text: 'This transaction has already been rejected/cancelled.', type: 'error' });
      return;
    }

    const isDeposit = txn && (((txn.type || '').toLowerCase().includes('deposit')) || ((txn.description || '').toLowerCase().includes('deposit')) || ((txn.description || '').toLowerCase().includes('verification')));
    
    const senderName = defaultSenderName || txn?.senderName || (isDeposit ? "Silicon Valley Bank Treasury / Crypto Clearing" : "Federal Wire Transfer / SVB Treasury");

    setProcessingIds(prev => ({ ...prev, [txnId]: true }));

    // Optimistically update local sysTxns status to Completed for all matching records immediately
    const matchesTxn = (t: Transaction) => t.id === txnId || (t.reference && t.reference === txnId) || (txn && t.reference && txn.reference && t.reference === txn.reference);
    setSysTxns(prev => prev.map(t => matchesTxn(t) ? { ...t, status: 'Completed', senderName, updatedAt: new Date().toISOString() } : t));

    try {
      await api.approveTransaction(txnId, senderName);
      setActionCompleteMsg({
        id: txnId,
        text: `Action Complete: Reference ${txn?.reference || txnId} Approved & Credited successfully!`,
        type: 'success'
      });
      await Promise.all([
        fetchSysTxns(true),
        fetchUsers(searchQuery),
        fetchCryptoDeposits()
      ]);
    } catch (err: any) {
      console.error('Approval failed:', err);
      setActionCompleteMsg({
        id: txnId,
        text: `Approval failed: ${err?.message || 'Database update failed'}`,
        type: 'error'
      });
      await fetchSysTxns(true);
    } finally {
      setProcessingIds(prev => {
        const next = { ...prev };
        delete next[txnId];
        return next;
      });
    }
  };

  const handleCancelTxn = async (txnId: string) => {
    if (processingIds[txnId]) return;
    
    const txn = sysTxns.find(t => t.id === txnId || (t.reference && t.reference === txnId));
    if (txn && isStatusApproved(txn.status)) {
      setActionCompleteMsg({ id: txnId, text: 'This transaction has already been approved and cannot be cancelled.', type: 'error' });
      return;
    }
    if (txn && isStatusRejected(txn.status)) {
      setActionCompleteMsg({ id: txnId, text: 'This transaction has already been cancelled.', type: 'error' });
      return;
    }

    const reason = 'Cancelled by SVB Review';

    setProcessingIds(prev => ({ ...prev, [txnId]: true }));
    const isDeposit = txn ? isDepositTransaction(txn) : false;
    const finalStatus = isDeposit ? 'Cancelled' : 'Refunded';

    try {
      const result = await api.rejectTransaction(txnId, reason);
      
      // Update sysTxns only after successful execution
      const updatedTxn = result?.transaction;
      const refundLedger = result?.refundLedgerTxn;
      const matchesTxn = (t: Transaction) => t.id === txnId || (t.reference && t.reference === txnId) || (txn && t.reference && txn.reference && t.reference === txn.reference);

      setSysTxns(prev => {
        const next = prev.map(t => matchesTxn(t) ? (updatedTxn || { ...t, status: finalStatus, updatedAt: new Date().toISOString() }) : t);
        if (refundLedger && !next.some(t => t.id === refundLedger.id)) {
          return [refundLedger, ...next];
        }
        return next;
      });

      // Update users list if updatedUser returned
      if (result?.updatedUser) {
        setUsers(prev => prev.map(u => u.id === result.updatedUser?.id ? result.updatedUser! : u));
      }

      setActionCompleteMsg({
        id: txnId,
        text: `Action Complete: Transaction ${txn?.reference || txnId} ${finalStatus}. ${finalStatus === 'Refunded' ? 'Wallet balance restored.' : ''}`,
        type: 'success'
      });
      await Promise.all([
        fetchSysTxns(true),
        fetchUsers(searchQuery),
        fetchCryptoDeposits()
      ]);
    } catch (err: any) {
      console.error('Cancellation failed:', err);
      setActionCompleteMsg({
        id: txnId,
        text: `Cancellation failed: ${err?.message || 'Database update failed'}`,
        type: 'error'
      });
      await fetchSysTxns(true);
    } finally {
      setProcessingIds(prev => {
        const next = { ...prev };
        delete next[txnId];
        return next;
      });
    }
  };

  const handleRejectTxn = async (txnId: string) => {
    if (processingIds[txnId]) return;

    const txn = sysTxns.find(t => t.id === txnId || (t.reference && t.reference === txnId));
    if (txn && isStatusApproved(txn.status)) {
      setActionCompleteMsg({ id: txnId, text: 'This transaction has already been approved and cannot be rejected.', type: 'error' });
      return;
    }
    if (txn && isStatusRejected(txn.status)) {
      setActionCompleteMsg({ id: txnId, text: 'This transaction has already been rejected/cancelled.', type: 'error' });
      return;
    }

    const reason = 'Cancelled / Declined by SVB Review';

    setProcessingIds(prev => ({ ...prev, [txnId]: true }));

    const isDeposit = txn ? isDepositTransaction(txn) : false;
    const finalStatus = isDeposit ? 'Cancelled' : 'Refunded';

    try {
      const result = await api.rejectTransaction(txnId, reason);

      // Update sysTxns only after successful execution
      const updatedTxn = result?.transaction;
      const refundLedger = result?.refundLedgerTxn;
      const matchesTxn = (t: Transaction) => t.id === txnId || (t.reference && t.reference === txnId) || (txn && t.reference && txn.reference && t.reference === txn.reference);

      setSysTxns(prev => {
        const next = prev.map(t => matchesTxn(t) ? (updatedTxn || { ...t, status: finalStatus, updatedAt: new Date().toISOString() }) : t);
        if (refundLedger && !next.some(t => t.id === refundLedger.id)) {
          return [refundLedger, ...next];
        }
        return next;
      });

      // Update users list if updatedUser returned
      if (result?.updatedUser) {
        setUsers(prev => prev.map(u => u.id === result.updatedUser?.id ? result.updatedUser! : u));
      }

      setActionCompleteMsg({
        id: txnId,
        text: `Action Complete: Reference ${txn?.reference || txnId} ${finalStatus}. ${finalStatus === 'Refunded' ? 'Wallet balance restored.' : ''}`,
        type: 'success'
      });
      await Promise.all([
        fetchSysTxns(true),
        fetchUsers(searchQuery),
        fetchCryptoDeposits()
      ]);
    } catch (err: any) {
      console.error('Rejection failed:', err);
      setActionCompleteMsg({
        id: txnId,
        text: `Rejection failed: ${err?.message || 'Database update failed'}`,
        type: 'error'
      });
      await fetchSysTxns(true);
    } finally {
      setProcessingIds(prev => {
        const next = { ...prev };
        delete next[txnId];
        return next;
      });
    }
  };

  const handleRegenerateCode = async (userId: string, userName: string) => {
    try {
      const res = await api.regenerateFourDigitCode(userId);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, fourDigitCode: res.code, transferCodeApproved: true } : u));
      setActionCompleteMsg({
        id: `code-${userId}`,
        text: `New 4-Digit Code [ ${res.code} ] generated & saved for ${userName}.`,
        type: 'success'
      });
      await fetchUsers(searchQuery);
    } catch (err: any) {
      console.error('Regeneration failed:', err);
      setActionCompleteMsg({
        id: `code-${userId}`,
        text: err?.message || 'Failed to regenerate 4-digit security code.',
        type: 'error'
      });
    }
  };

  const handleRevokeCode = async (userId: string, userName: string) => {
    try {
      await api.revokeFourDigitCode(userId);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, fourDigitCode: '', transferCodeApproved: false } : u));
      setActionCompleteMsg({
        id: `revoke-${userId}`,
        text: `4-Digit Security Code for ${userName} has been cancelled and revoked.`,
        type: 'success'
      });
      await fetchUsers(searchQuery);
    } catch (err: any) {
      console.error('Revocation failed:', err);
      setActionCompleteMsg({
        id: `revoke-${userId}`,
        text: err?.message || 'Failed to revoke 4-digit security code.',
        type: 'error'
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Navigation Row */}
      <div className="flex items-center justify-between">
        <BackButton variant="admin" />
      </div>

      {/* Admin Top Banner */}
      <div className="bg-slate-900 border border-amber-500/30 rounded-3xl p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0 shadow-lg shadow-amber-500/10">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-white tracking-tight">System SVB Review Operation Portal</h2>
                <span className="bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border border-amber-500/30">
                  Restricted Access
                </span>
                {/* Real-time sync badge */}
                <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Real-Time Sync Active</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Logged in as <span className="text-slate-200 font-semibold">{adminUser.fullName}</span> ({adminUser.email})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenNotificationsCenter && (
              <button
                type="button"
                onClick={onOpenNotificationsCenter}
                className="relative px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-200 hover:text-white hover:border-amber-500/40 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Bell className="w-4 h-4 text-amber-400" />
                <span>Alert History</span>
                {unreadAlertsCount > 0 && (
                  <span className="bg-amber-500 text-slate-950 font-extrabold text-[10px] px-1.5 py-0.5 rounded-full tabular-nums">
                    {unreadAlertsCount}
                  </span>
                )}
              </button>
            )}

            {/* Audio Alert Chime Toggle */}
            <button
              type="button"
              onClick={handleMuteToggle}
              title={effectiveMuted ? 'Unmute Audio Alert Chime' : 'Mute Audio Alert Chime'}
              className={`p-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${
                effectiveMuted 
                  ? 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white' 
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
              }`}
            >
              {effectiveMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{effectiveMuted ? 'Muted' : 'Chime On'}</span>
            </button>

            {/* Test Sound Chime */}
            <button
              type="button"
              onClick={() => playAdminAlertChime(true)}
              className="px-2.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-600 transition-all flex items-center gap-1 cursor-pointer"
              title="Test Instant Audio Alert"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Test Alert</span>
            </button>
          </div>
        </div>

        {/* Real-Time Live Alert Banner / Toast */}
        {effectiveAlerts.filter(a => !a.read).length > 0 && (
          <div className="mt-4 bg-gradient-to-r from-amber-950/80 via-slate-900 to-slate-950 border border-amber-500/50 rounded-2xl p-4 shadow-2xl relative overflow-hidden">
            {(() => {
              const latestUnread = effectiveAlerts.find(a => !a.read) || effectiveAlerts[0];
              if (!latestUnread) return null;
              return (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 bg-amber-500/20 rounded-xl text-amber-400 shrink-0 border border-amber-500/30">
                      <Bell className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/30">
                          Instant Admin Alert
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {new Date(latestUnread.timestamp).toLocaleTimeString()}
                        </span>
                        {unreadAlertsCount > 1 && (
                          <span className="text-[10px] text-amber-300 font-semibold tabular-nums">
                            +{unreadAlertsCount - 1} more unread
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-white mt-1">{latestUnread.title}</h4>
                      <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{latestUnread.message}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (onSelectAdminAlert) {
                          onSelectAdminAlert(latestUnread);
                        } else {
                          if (latestUnread.targetId && latestUnread.type === 'LIVE_SUPPORT_MESSAGE') {
                            setSelectedSupportTicketId(latestUnread.targetId);
                          }
                          if (latestUnread.actionSubTab) setSubTab(latestUnread.actionSubTab);
                        }
                      }}
                      className="px-3 py-1.5 bg-amber-500 text-slate-950 rounded-xl text-xs font-black hover:bg-amber-400 transition-all shadow-md flex items-center gap-1 cursor-pointer"
                    >
                      <span>Open Now</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                    {onOpenNotificationsCenter && (
                      <button
                        type="button"
                        onClick={onOpenNotificationsCenter}
                        className="px-2.5 py-1.5 bg-slate-800 text-slate-200 rounded-xl text-xs font-semibold hover:bg-slate-700 transition-all cursor-pointer"
                      >
                        History
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Admin Navigation Pills */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1.5 rounded-2xl border border-slate-800">
            <button
              onClick={() => setSubTab('pending')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all relative ${
                subTab === 'pending' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Pending Queue</span>
              {sysTxns.filter(t => isStatusPending(t.status)).length > 0 && (
                <span className="bg-rose-500 text-white font-extrabold text-[10px] px-1.5 py-0.2 rounded-full ml-0.5 tabular-nums">
                  {sysTxns.filter(t => isStatusPending(t.status)).length}
                </span>
              )}
            </button>

            <button
              onClick={() => setSubTab('users')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                subTab === 'users' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>User Directory</span>
            </button>

            <button
              onClick={() => setSubTab('funding')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                subTab === 'funding' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>SVB Review Deposit</span>
            </button>

            <button
              onClick={() => setSubTab('crypto')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all relative ${
                subTab === 'crypto' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              <span>Crypto 4-Digit Approvals</span>
              {cryptoDeposits.filter(d => isStatusPending(d.status)).length > 0 && (
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
              )}
            </button>

            <button
              onClick={() => setSubTab('verifications')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all relative ${
                subTab === 'verifications' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Tier 3 Identity Reviews</span>
              {verifications.filter(v => isStatusPending(v.status)).length > 0 && (
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
              )}
            </button>

            <button
              onClick={() => setSubTab('withdraw')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                subTab === 'withdraw' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>Withdraw / Cancel</span>
            </button>

            <button
              onClick={() => setSubTab('audit')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                subTab === 'audit' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Audit Logs</span>
            </button>

            <button
              onClick={() => setSubTab('support')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                subTab === 'support' ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Support Helpdesk</span>
              {unreadMessagesCount > 0 && (
                <span className="bg-cyan-500 text-slate-950 font-extrabold text-[10px] px-1.5 py-0.2 rounded-full tabular-nums">
                  {unreadMessagesCount}
                </span>
              )}
            </button>
          </div>
        </div>

      {actionCompleteMsg && (
        <div className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
          actionCompleteMsg.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
        }`}>
          <div className="flex items-center gap-2.5">
            {actionCompleteMsg.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            )}
            <span className="text-xs font-semibold">{actionCompleteMsg.text}</span>
          </div>
          <button
            onClick={() => setActionCompleteMsg(null)}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors"
            title="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-Tab 0: Pending Transactions SVB Review Queue */}
      {subTab === 'pending' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-5">

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base font-bold text-white">
                    Transaction Queue & Compliance Review
                  </h3>
                </div>
                <div className="bg-amber-500/20 text-amber-300 text-xs font-black uppercase px-3 py-1 rounded-full border border-amber-500/40 flex items-center gap-1.5 shadow-sm">
                  <span className="text-sm font-black">{sysTxns.filter(t => isStatusPending(t.status)).length}</span>
                  <span>PENDING</span>
                </div>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Review and manage all pending user transfers, wire withdrawals, bill payments, and code authorizations requiring compliance clearance.
              </p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  value={pendingQueueSearch}
                  onChange={(e) => setPendingQueueSearch(e.target.value)}
                  placeholder="Filter by ref, user, acc #..."
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none transition-colors"
                />
              </div>

              <button
                onClick={() => fetchSysTxns(false)}
                disabled={loadingTxns}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer shrink-0"
              >
                <Clock className={`w-3.5 h-3.5 ${loadingTxns ? 'animate-spin text-amber-400' : ''}`} />
                <span>Refresh Queue</span>
              </button>
            </div>
          </div>

          {/* Workflow Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-3">
            <button
              onClick={() => setPendingFilter('Pending')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                pendingFilter === 'Pending'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Pending Review</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                pendingFilter === 'Pending' ? 'bg-slate-950 text-amber-400' : 'bg-amber-500/20 text-amber-400'
              }`}>
                {sysTxns.filter(t => isStatusPending(t.status)).length}
              </span>
            </button>

            <button
              onClick={() => setPendingFilter('Approved')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                pendingFilter === 'Approved'
                  ? 'bg-emerald-500 text-slate-950 shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approved History</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                pendingFilter === 'Approved' ? 'bg-slate-950 text-emerald-400' : 'bg-emerald-500/20 text-emerald-400'
              }`}>
                {sysTxns.filter(t => isStatusApproved(t.status)).length}
              </span>
            </button>

            <button
              onClick={() => setPendingFilter('Rejected')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                pendingFilter === 'Rejected'
                  ? 'bg-rose-500 text-white shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Rejected History</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                pendingFilter === 'Rejected' ? 'bg-white text-rose-600' : 'bg-rose-500/20 text-rose-400'
              }`}>
                {sysTxns.filter(t => isStatusRejected(t.status)).length}
              </span>
            </button>

            <button
              onClick={() => setPendingFilter('All')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                pendingFilter === 'All'
                  ? 'bg-slate-700 text-white shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <span>All Records</span>
              <span className="bg-slate-800 text-slate-300 px-1.5 py-0.2 rounded-full text-[10px] font-black">
                {sysTxns.length}
              </span>
            </button>
          </div>

          {loadingTxns ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              Loading transactions queue...
            </div>
          ) : (() => {
            const filtered = sysTxns.filter(t => {
              // Status filter
              if (pendingFilter === 'Pending' && !isStatusPending(t.status)) return false;
              if (pendingFilter === 'Approved' && !isStatusApproved(t.status)) return false;
              if (pendingFilter === 'Rejected' && !isStatusRejected(t.status)) return false;

              // Search query
              if (!pendingQueueSearch.trim()) return true;
              const q = pendingQueueSearch.toLowerCase().trim();
              return (
                (t.reference && t.reference.toLowerCase().includes(q)) ||
                (t.id && t.id.toLowerCase().includes(q)) ||
                (t.senderName && t.senderName.toLowerCase().includes(q)) ||
                (t.userEmail && t.userEmail.toLowerCase().includes(q)) ||
                (t.accountNumber && t.accountNumber.toLowerCase().includes(q)) ||
                (t.type && t.type.toLowerCase().includes(q)) ||
                (t.description && t.description.toLowerCase().includes(q)) ||
                (t.recipientName && t.recipientName.toLowerCase().includes(q)) ||
                (t.recipientAccountNumber && t.recipientAccountNumber.toLowerCase().includes(q))
              );
            });

            if (filtered.length === 0) {
              return (
                <div className="text-center py-12 text-slate-400">
                  <div className="flex flex-col items-center justify-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 opacity-60" />
                    <p className="font-semibold text-slate-300 text-sm">
                      {pendingFilter === 'Pending'
                        ? 'All caught up! No pending transactions in the review queue.'
                        : `No transactions found in ${pendingFilter} view.`}
                    </p>
                    <p className="text-xs text-slate-500">Items move automatically between tabs upon admin action.</p>
                  </div>
                </div>
              );
            }

            return (
              <>
                {/* Mobile View: Clean Card Layout */}
                <div className="block md:hidden space-y-4">
                  {filtered.map((t) => {
                    const isPending = isStatusPending(t.status);
                    const isApproved = isStatusApproved(t.status);
                    const isRejected = isStatusRejected(t.status);
                    const isBusy = processingIds[t.id];

                    return (
                      <div key={t.id} className="bg-slate-950/80 border border-slate-800/90 rounded-2xl p-4 space-y-3 shadow-md">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                          <span className="font-mono text-xs text-amber-400 font-bold">{t.reference}</span>
                          {isPending && (
                            <span className="bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1">
                              <Clock className="w-3 h-3 animate-spin text-amber-400" /> Pending Review
                            </span>
                          )}
                          {isApproved && (
                            <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Approved
                            </span>
                          )}
                          {isRejected && (
                            <span className="bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1">
                              <XCircle className="w-3 h-3 text-rose-400" /> Rejected / Cancelled
                            </span>
                          )}
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-white">{t.senderName || t.userEmail}</p>
                            <p className="text-[11px] text-slate-400">Acc #{t.accountNumber} ({t.userEmail})</p>
                          </div>
                          <div className="text-right">
                            <span className="text-base font-black font-mono text-emerald-400">
                              ${(Number(t.amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>

                        <div className="bg-slate-900/60 rounded-xl p-2.5 text-[11px] space-y-1 border border-slate-800/50">
                          <div className="text-slate-200 font-semibold">{t.type} • {t.description}</div>
                          {t.recipientAccountNumber && (
                            <div className="text-emerald-400 font-mono text-[10px]">
                              Recipient Acc: {t.recipientAccountNumber} {t.recipientName ? `(${t.recipientName})` : ''}
                            </div>
                          )}
                          {t.destinationBank && (
                            <div className="text-cyan-400 text-[10px]">
                              Bank: {t.destinationBank} ({t.destinationCountry || 'US'})
                            </div>
                          )}
                          <div className="text-slate-500 text-[10px]">
                            Submitted: {new Date(t.createdAt).toLocaleDateString()} {new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>

                        <div className="space-y-2 pt-1">
                          {isPending ? (
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                onClick={() => handleApproveTxn(t.id, t.senderName)}
                                disabled={isBusy}
                                className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 shadow-md shadow-emerald-500/10 cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                {isBusy ? 'Processing...' : 'Approve & Credit'}
                              </button>

                              <button
                                onClick={() => handleRejectTxn(t.id)}
                                disabled={isBusy}
                                className="w-full bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-rose-300 border border-rose-500/30 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <XCircle className="w-4 h-4" />
                                {isBusy ? 'Processing...' : 'Reject / Cancel'}
                              </button>
                            </div>
                          ) : isApproved ? (
                            <span className="w-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4" /> Action Complete: Approved
                            </span>
                          ) : (
                            <span className="w-full bg-rose-500/15 text-rose-400 border border-rose-500/30 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
                              <XCircle className="w-4 h-4" /> Action Complete: Rejected
                            </span>
                          )}
                          {onOpenReceipt && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(t)}
                              className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-cyan-400" />
                              <span>View Transaction Details</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop View: Full Width Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[850px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                        <th className="py-3 px-3">Submission Date</th>
                        <th className="py-3 px-3">Reference / ID</th>
                        <th className="py-3 px-3">Client User</th>
                        <th className="py-3 px-3">Type & Details</th>
                        <th className="py-3 px-3">Amount</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3 text-right">Review Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-200">
                      {filtered.map((t) => {
                        const isPending = isStatusPending(t.status);
                        const isApproved = isStatusApproved(t.status);
                        const isRejected = isStatusRejected(t.status);
                        const isBusy = processingIds[t.id];

                        return (
                          <tr key={t.id} className="hover:bg-slate-950/50 transition-colors">
                            <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                              {new Date(t.createdAt).toLocaleDateString()} {new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </td>

                            <td className="py-3 px-3 font-mono text-amber-400 font-semibold whitespace-nowrap">
                              {t.reference}
                            </td>

                            <td className="py-3 px-3 font-medium">
                              <div className="font-semibold text-white">{t.senderName || t.userEmail}</div>
                              <div className="text-[11px] text-slate-400">Acc #{t.accountNumber} ({t.userEmail})</div>
                            </td>

                            <td className="py-3 px-3">
                              <div className="font-semibold text-white">{t.type}</div>
                              <div className="text-[11px] text-slate-400">{t.description}</div>
                              {t.recipientAccountNumber && (
                                <div className="text-[10px] text-emerald-400 font-mono mt-0.5">Recipient Acc: {t.recipientAccountNumber} {t.recipientName ? `(${t.recipientName})` : ''}</div>
                              )}
                              {t.destinationBank && (
                                <div className="text-[10px] text-cyan-400 mt-0.5">Bank: {t.destinationBank} ({t.destinationCountry || 'US'})</div>
                              )}
                            </td>

                            <td className="py-3 px-3 font-mono font-bold text-emerald-400 text-sm whitespace-nowrap">
                              ${(Number(t.amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              {isPending && (
                                <span className="bg-amber-500/10 text-amber-400 border border-amber-500/30 text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase flex items-center gap-1.5 w-fit">
                                  <Clock className="w-3 h-3 animate-spin text-amber-400" /> Pending Review
                                </span>
                              )}
                              {isApproved && (
                                <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase flex items-center gap-1.5 w-fit">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Approved
                                </span>
                              )}
                              {isRejected && (
                                <span className="bg-rose-500/10 text-rose-400 border border-rose-500/30 text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase flex items-center gap-1.5 w-fit">
                                  <XCircle className="w-3 h-3 text-rose-400" /> Rejected / Cancelled
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-3 text-right whitespace-nowrap space-x-2">
                              {onOpenReceipt && (
                                <button
                                  type="button"
                                  onClick={() => onOpenReceipt(t)}
                                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1 cursor-pointer"
                                  title="Open full transaction details"
                                >
                                  <Eye className="w-3.5 h-3.5 text-cyan-400" />
                                  <span>Details</span>
                                </button>
                              )}
                              {isPending ? (
                                <>
                                  <button
                                    onClick={() => handleApproveTxn(t.id, t.senderName)}
                                    disabled={isBusy}
                                    className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 px-3 py-1.5 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1 shadow-md shadow-emerald-500/10 cursor-pointer"
                                    title="Approve transaction and credit recipient account"
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                    {isBusy ? 'Processing...' : 'Approve & Credit'}
                                  </button>

                                  <button
                                    onClick={() => handleRejectTxn(t.id)}
                                    disabled={isBusy}
                                    className="bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-rose-300 border border-rose-500/30 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1 cursor-pointer"
                                    title="Reject transaction and refund user balance"
                                  >
                                    <XCircle className="w-4 h-4" />
                                    {isBusy ? 'Processing...' : 'Reject / Cancel'}
                                  </button>
                                </>
                              ) : isApproved ? (
                                <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-3 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Action Complete: Approved
                                </span>
                              ) : (
                                <span className="bg-rose-500/15 text-rose-400 border border-rose-500/30 px-3 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1">
                                  <XCircle className="w-3.5 h-3.5" /> Action Complete: Rejected
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Sub-Tab 1: User Directory & Search */}
      {subTab === 'users' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-400" />
                Registered User Directory & Accounts
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Search clients by email, 10-digit account number, or name.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search email, account #..."
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 outline-none"
                />
              </div>
              <button
                onClick={() => {
                  setCreateUserError(null);
                  setCreateUserSuccess(null);
                  setShowCreateUserModal(true);
                }}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md shrink-0 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Create Account</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-3 px-3">User Client</th>
                  <th className="py-3 px-3">Account #</th>
                  <th className="py-3 px-3">Balance</th>
                  <th className="py-3 px-3">4-Digit Code</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-200">
                {loadingUsers ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-500">
                      Loading users...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-500">
                      No matching user accounts found.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-950/50 transition-colors">
                      <td className="py-3 px-3 font-medium">
                        <div className="font-semibold text-white">{u.fullName}</div>
                        <div className="text-[11px] text-slate-400">{u.email}</div>
                      </td>

                      <td className="py-3 px-3 font-mono text-emerald-400 font-semibold">
                        {u.accountNumber}
                      </td>

                      <td className="py-3 px-3 font-mono font-bold text-white">
                        ${(Number(u.balance) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>

                      <td className="py-3 px-3 font-mono">
                        {u.transferCodeApproved && u.fourDigitCode ? (
                          <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[11px] font-bold px-2 py-0.5 rounded">
                            {u.fourDigitCode}
                          </span>
                        ) : (
                          <span className="text-slate-500 italic text-[11px]">Not Issued (Activation Req)</span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        {u.role === 'admin' ? (
                          <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                            SVB Review
                          </span>
                        ) : (
                          <span className="bg-slate-800 text-slate-300 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                            User
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right space-x-2">
                        <button
                          onClick={() => {
                            setSelectedUserForDeposit(u);
                            setSubTab('funding');
                          }}
                          className="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                        >
                          <DollarSign className="w-3 h-3" /> Deposit
                        </button>

                        <button
                          onClick={() => {
                            setWithdrawTarget(u.accountNumber);
                            setSubTab('withdraw');
                          }}
                          className="bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                        >
                          <ArrowDownRight className="w-3 h-3" /> Withdraw
                        </button>

                        <button
                          onClick={() => handleRegenerateCode(u.id, u.fullName)}
                          className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                          title="Regenerate 4-Digit Security Code"
                        >
                          <Key className="w-3 h-3" /> Code
                        </button>

                        <button
                          onClick={() => handleRevokeCode(u.id, u.fullName)}
                          className="bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                          title="Cancel and Revoke 4-Digit Security Code"
                        >
                          <XCircle className="w-3 h-3" /> Revoke
                        </button>

                        <button
                          onClick={() => handleToggleRole(u.id, u.role)}
                          className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors"
                        >
                          Toggle Role
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Deposit Funding Panel */}
      {subTab === 'funding' && (
        <AdminDepositPanel
          currentUser={adminUser}
          preselectedUser={selectedUserForDeposit}
          onDepositSuccess={onDepositSuccess}
        />
      )}

      {/* Sub-Tab 3: Crypto Activation Deposit Approvals */}
      {subTab === 'crypto' && (
        <div className="space-y-6">
          {/* Admin Managed Wallet Addresses */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Shield className="w-5 h-5 text-amber-400" />
                  Manage Official Crypto Deposit Wallet Addresses (SVB Review Only)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Update the Bitcoin (BTC) and Tether (USDT) treasury wallet addresses displayed to clients during deposit.
                </p>
              </div>
            </div>

            {walletMsg && (
              <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                walletMsg.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
              }`}>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{walletMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleUpdateWallets} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Bitcoin (BTC) Treasury Wallet Address</label>
                <input
                  type="text"
                  value={btcAddress}
                  onChange={(e) => setBtcAddress(e.target.value)}
                  placeholder={loadingWallets ? 'Loading current BTC address...' : 'Enter BTC treasury wallet address'}
                  disabled={loadingWallets}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 font-mono text-amber-400 outline-none focus:border-amber-500 disabled:opacity-60"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Tether (USDT) Treasury Wallet Address</label>
                <input
                  type="text"
                  value={usdtAddress}
                  onChange={(e) => setUsdtAddress(e.target.value)}
                  placeholder={loadingWallets ? 'Loading current USDT address...' : 'Enter USDT treasury wallet address'}
                  disabled={loadingWallets}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 font-mono text-amber-400 outline-none focus:border-amber-500 disabled:opacity-60"
                  required
                />
              </div>

              <div className="md:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={updatingWallets || loadingWallets}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-xs transition-all shadow-lg shadow-amber-500/20 disabled:opacity-60"
                >
                  {updatingWallets ? 'Saving Addresses...' : 'Save Deposit Wallet Addresses'}
                </button>
              </div>
            </form>
          </div>

          {/* Crypto Activation Deposit Approvals */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6">
            <div className="border-b border-slate-800 pb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Key className="w-5 h-5 text-amber-400" />
                $2,500 Crypto Activation Deposit Requests & 4-Digit Security Code Authorization
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Review BTC / USDT deposit proof submitted by users to issue 4-Digit Security Codes for outgoing transfers.
              </p>
            </div>

            {/* Crypto Workflow Filter Tabs */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-3">
              <button
                onClick={() => setCryptoFilter('Pending')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  cryptoFilter === 'Pending'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Pending Review</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  cryptoFilter === 'Pending' ? 'bg-slate-950 text-amber-400' : 'bg-amber-500/20 text-amber-400'
                }`}>
                  {cryptoDeposits.filter(d => isStatusPending(d.status)).length}
                </span>
              </button>

              <button
                onClick={() => setCryptoFilter('Approved')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  cryptoFilter === 'Approved'
                    ? 'bg-emerald-500 text-slate-950 shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approved History</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  cryptoFilter === 'Approved' ? 'bg-slate-950 text-emerald-400' : 'bg-emerald-500/20 text-emerald-400'
                }`}>
                  {cryptoDeposits.filter(d => isStatusApproved(d.status)).length}
                </span>
              </button>

              <button
                onClick={() => setCryptoFilter('Rejected')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  cryptoFilter === 'Rejected'
                    ? 'bg-rose-500 text-white shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Rejected History</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  cryptoFilter === 'Rejected' ? 'bg-white text-rose-600' : 'bg-rose-500/20 text-rose-400'
                }`}>
                  {cryptoDeposits.filter(d => isStatusRejected(d.status)).length}
                </span>
              </button>

              <button
                onClick={() => setCryptoFilter('All')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  cryptoFilter === 'All'
                    ? 'bg-slate-700 text-white shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <span>All Requests</span>
                <span className="bg-slate-800 text-slate-300 px-1.5 py-0.2 rounded-full text-[10px] font-black">
                  {cryptoDeposits.length}
                </span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                    <th className="py-3 px-3">Client</th>
                    <th className="py-3 px-3">Account #</th>
                    <th className="py-3 px-3">Crypto Method</th>
                    <th className="py-3 px-3">Amount</th>
                    <th className="py-3 px-3">Proof Screenshot & Tx Hash</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">SVB Review Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-200">
                  {loadingCrypto ? (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-slate-500">Loading activation deposit requests...</td>
                    </tr>
                  ) : (() => {
                    const filteredCrypto = cryptoDeposits.filter(dep => {
                      if (cryptoFilter === 'Pending') return isStatusPending(dep.status);
                      if (cryptoFilter === 'Approved') return isStatusApproved(dep.status);
                      if (cryptoFilter === 'Rejected') return isStatusRejected(dep.status);
                      return true;
                    });

                    if (filteredCrypto.length === 0) {
                      return (
                        <tr>
                          <td colSpan={7} className="text-center py-8 text-slate-500">
                            No {cryptoFilter.toLowerCase()} crypto activation deposit requests found.
                          </td>
                        </tr>
                      );
                    }

                    return filteredCrypto.map((dep) => {
                      const isPending = isStatusPending(dep.status);
                      const isApproved = isStatusApproved(dep.status);
                      const isRejected = isStatusRejected(dep.status);
                      const isBusy = processingIds[dep.id];

                      return (
                        <tr key={dep.id} className="hover:bg-slate-950/50 transition-colors">
                          <td className="py-3 px-3">
                            <div className="font-semibold text-white">{dep.userName}</div>
                            <div className="text-[11px] text-slate-400">{dep.userEmail}</div>
                          </td>

                          <td className="py-3 px-3 font-mono text-emerald-400 font-semibold">
                            {dep.accountNumber}
                          </td>

                          <td className="py-3 px-3 font-semibold text-amber-400">
                            {dep.cryptoMethod} ({dep.network || 'Mainnet'})
                          </td>

                          <td className="py-3 px-3 font-bold text-white">
                            ${dep.amountUSD}.00 USD
                          </td>

                          <td className="py-3 px-3 max-w-xs space-y-1">
                            {dep.proofImage && (
                              <a href={dep.proofImage} target="_blank" rel="noreferrer" className="block">
                                <img src={dep.proofImage} alt="Payment Proof" className="w-16 h-12 object-cover rounded border border-slate-700 hover:border-amber-400 transition-all" />
                              </a>
                            )}
                            <div className="font-mono text-[11px] truncate text-slate-400">
                              {dep.txHash || dep.proofNote || 'No Tx hash provided'}
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            {isPending && (
                              <span className="bg-amber-500/10 text-amber-400 border border-amber-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
                                <Clock className="w-3 h-3 animate-spin" /> Pending Review
                              </span>
                            )}
                            {isApproved && (
                              <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
                                <CheckCircle2 className="w-3 h-3" /> Approved ({dep.generatedCode})
                              </span>
                            )}
                            {isRejected && (
                              <span className="bg-rose-500/10 text-rose-400 border border-rose-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
                                <XCircle className="w-3 h-3" /> Rejected
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 text-right space-x-2">
                            {isPending ? (
                              <>
                                <button
                                  onClick={() => handleApproveCrypto(dep.id)}
                                  disabled={isBusy}
                                  className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 px-3 py-1 rounded-xl text-[11px] font-bold transition-all inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {isBusy ? 'Processing...' : 'Approve & Issue Code'}
                                </button>
                                <button
                                  onClick={() => handleRejectCrypto(dep.id)}
                                  disabled={isBusy}
                                  className="bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-rose-300 border border-rose-500/30 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  {isBusy ? 'Processing...' : 'Reject / Cancel'}
                                </button>
                              </>
                            ) : isApproved ? (
                              <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold px-2.5 py-1 rounded-xl inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Action Complete: Code Issued
                              </span>
                            ) : (
                              <span className="bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[11px] font-bold px-2.5 py-1 rounded-xl inline-flex items-center gap-1">
                                <XCircle className="w-3 h-3" /> Action Complete: Rejected
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
      </div>
      )}

      {/* Sub-Tab 4: Admin Withdrawal & Transaction Cancellation */}
      {subTab === 'withdraw' && (
        <div className="space-y-6">
          {/* Admin Withdrawal Form */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4 max-w-2xl">
            <h3 className="text-base font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
              <ArrowDownRight className="w-5 h-5 text-rose-400" />
              SVB Review Account Debit / Withdrawal Tool
            </h3>
            <p className="text-xs text-slate-400">
              Only SVB Review team members are authorized to execute manual debit/withdrawals from client bank accounts.
            </p>

            {withdrawMsg && (
              <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                withdrawMsg.type === 'success' ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400' : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
              }`}>
                {withdrawMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                <span>{withdrawMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleExecuteAdminWithdraw} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Target Account Number or Email</label>
                <input
                  type="text"
                  required
                  value={withdrawTarget}
                  onChange={(e) => setWithdrawTarget(e.target.value)}
                  placeholder="e.g. 1084920148 or alex.wright@svb.com"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Debit Amount (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-bold outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Debit Memo / Audit Note</label>
                <input
                  type="text"
                  value={withdrawNote}
                  onChange={(e) => setWithdrawNote(e.target.value)}
                  placeholder="e.g. Fee adjustment, system correction"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white outline-none focus:border-rose-500"
                />
              </div>

              <button
                type="submit"
                disabled={withdrawLoading}
                className="w-full bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold py-3 rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20"
              >
                {withdrawLoading ? 'Processing Account Debit...' : 'Execute SVB Review Account Debit'}
              </button>
            </form>
          </div>

          {/* Admin Cancel Transaction Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
              <Ban className="w-5 h-5 text-amber-400" />
              Cancel Outgoing Transfers & Transactions
            </h3>
            <p className="text-xs text-slate-400">
              Only SVB Review team members can cancel executed or pending transfers across the bank network.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Reference</th>
                    <th className="py-3 px-3">User</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Amount</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-200">
                  {loadingTxns ? (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-slate-500">Loading system transactions...</td>
                    </tr>
                  ) : sysTxns.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-slate-500">No transactions recorded.</td>
                    </tr>
                  ) : (
                    sysTxns.map((t) => {
                      const isBusy = processingIds[t.id];
                      return (
                      <tr key={t.id} className="hover:bg-slate-950/50 transition-colors">
                        <td className="py-3 px-3 text-slate-400">{new Date(t.createdAt).toLocaleDateString()}</td>
                        <td className="py-3 px-3 font-mono text-amber-400">{t.reference}</td>
                        <td className="py-3 px-3">{t.userEmail}</td>
                        <td className="py-3 px-3 font-semibold">{t.type}</td>
                        <td className="py-3 px-3 font-bold text-white">${(Number(t.amount) || 0).toFixed(2)}</td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isStatusApproved(t.status) ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                            isStatusRejected(t.status) ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-amber-500/10 text-amber-400'
                          }`}>
                            {t.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                          {onOpenReceipt && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(t)}
                              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer"
                              title="Open full transaction details"
                            >
                              <Eye className="w-3 h-3 text-cyan-400" /> Details
                            </button>
                          )}
                          {isStatusPending(t.status) ? (
                            <>
                              <button
                                onClick={() => handleApproveTxn(t.id, t.senderName)}
                                disabled={isBusy}
                                className="bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors inline-flex items-center gap-1 shadow-sm"
                                title="Approve & Credit Recipient (Requires Sender Name)"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> {isBusy ? 'Processing...' : 'Approve & Credit'}
                              </button>
                              <button
                                onClick={() => handleRejectTxn(t.id)}
                                disabled={isBusy}
                                className="bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-rose-300 border border-rose-500/30 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                                title="Reject & Refund Sender"
                              >
                                <XCircle className="w-3 h-3" /> {isBusy ? 'Processing...' : 'Reject & Refund'}
                              </button>
                            </>
                          ) : t.status !== 'Cancelled' && t.status !== 'Rejected' ? (
                            <>
                              <button
                                onClick={() => handleRejectTxn(t.id)}
                                disabled={isBusy}
                                className="bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-rose-300 border border-rose-500/30 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                                title="Reject & Refund User"
                              >
                                <XCircle className="w-3 h-3" /> Reject & Refund
                              </button>
                              <button
                                onClick={() => handleCancelTxn(t.id)}
                                disabled={isBusy}
                                className="bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-colors"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] text-slate-500 italic">{t.status}</span>
                          )}
                        </td>
                      </tr>
                    );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 5: Tier 3 Identity Verification Requests */}
      {subTab === 'verifications' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6">
          <div className="border-b border-slate-800 pb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-cyan-400" />
                Tier 3 VIP Identity Verification Requests
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Review submitted identity verification documents and approve or reject client Tier 3 upgrades.
              </p>
            </div>
            <button
              onClick={fetchVerifications}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs px-3 py-1.5 rounded-xl transition-colors border border-slate-700"
            >
              Refresh List
            </button>
          </div>

          {/* Verifications Workflow Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-3">
            <button
              onClick={() => setVerifFilter('Pending')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                verifFilter === 'Pending'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Pending Review</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                verifFilter === 'Pending' ? 'bg-slate-950 text-amber-400' : 'bg-amber-500/20 text-amber-400'
              }`}>
                {verifications.filter(v => isStatusPending(v.status)).length}
              </span>
            </button>

            <button
              onClick={() => setVerifFilter('Approved')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                verifFilter === 'Approved'
                  ? 'bg-emerald-500 text-slate-950 shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approved History</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                verifFilter === 'Approved' ? 'bg-slate-950 text-emerald-400' : 'bg-emerald-500/20 text-emerald-400'
              }`}>
                {verifications.filter(v => isStatusApproved(v.status)).length}
              </span>
            </button>

            <button
              onClick={() => setVerifFilter('Rejected')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                verifFilter === 'Rejected'
                  ? 'bg-rose-500 text-white shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Rejected History</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                verifFilter === 'Rejected' ? 'bg-white text-rose-600' : 'bg-rose-500/20 text-rose-400'
              }`}>
                {verifications.filter(v => isStatusRejected(v.status)).length}
              </span>
            </button>

            <button
              onClick={() => setVerifFilter('All')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                verifFilter === 'All'
                  ? 'bg-slate-700 text-white shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <span>All Requests</span>
              <span className="bg-slate-800 text-slate-300 px-1.5 py-0.2 rounded-full text-[10px] font-black">
                {verifications.length}
              </span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Client</th>
                  <th className="py-3 px-3">Account #</th>
                  <th className="py-3 px-3">Document Type</th>
                  <th className="py-3 px-3">Location</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-200">
                {loadingVerifs ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-slate-500">Loading verification requests...</td>
                  </tr>
                ) : (() => {
                  const filteredVerifs = verifications.filter(v => {
                    if (verifFilter === 'Pending') return isStatusPending(v.status);
                    if (verifFilter === 'Approved') return isStatusApproved(v.status);
                    if (verifFilter === 'Rejected') return isStatusRejected(v.status);
                    return true;
                  });

                  if (filteredVerifs.length === 0) {
                    return (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-slate-500">
                          No {verifFilter.toLowerCase()} Tier 3 verification requests found.
                        </td>
                      </tr>
                    );
                  }

                  return filteredVerifs.map((v) => {
                    const isPending = isStatusPending(v.status);
                    const isApproved = isStatusApproved(v.status);
                    const isRejected = isStatusRejected(v.status);
                    const isBusy = processingIds[v.id];

                    return (
                      <tr key={v.id} className="hover:bg-slate-950/50 transition-colors">
                        <td className="py-3 px-3 text-slate-400">{new Date(v.createdAt).toLocaleDateString()}</td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-white">{v.userName}</div>
                          <div className="text-[11px] text-slate-400">{v.userEmail}</div>
                        </td>
                        <td className="py-3 px-3 font-mono text-emerald-400 font-semibold">{v.accountNumber}</td>
                        <td className="py-3 px-3 font-semibold text-cyan-400">{v.documentType}</td>
                        <td className="py-3 px-3 text-slate-300">{v.country}</td>
                        <td className="py-3 px-3">
                          {isPending && (
                            <span className="bg-amber-500/10 text-amber-400 border border-amber-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
                              <Clock className="w-3 h-3 animate-spin" /> Pending Review
                            </span>
                          )}
                          {isApproved && (
                            <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
                              <CheckCircle2 className="w-3 h-3" /> Approved Tier 3
                            </span>
                          )}
                          {isRejected && (
                            <span className="bg-rose-500/10 text-rose-400 border border-rose-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
                              <XCircle className="w-3 h-3" /> Rejected
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right space-x-2">
                          <div className="flex items-center justify-end gap-1.5 mb-1.5">
                            {v.documentUrl && (
                              <a
                                href={v.documentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                                title="View Identity Document"
                              >
                                <FileText className="w-3 h-3 text-cyan-400" /> ID Card
                              </a>
                            )}
                            {v.paymentSlipUrl && (
                              <a
                                href={v.paymentSlipUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors inline-flex items-center gap-1 shadow-sm"
                                title="View $5,000 Payment Slip"
                              >
                                <DollarSign className="w-3 h-3 text-emerald-400" /> $5k Slip
                              </a>
                            )}
                          </div>
                          {isPending ? (
                            <>
                              <button
                                onClick={() => handleApproveVerif(v.id)}
                                disabled={isBusy}
                                className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 px-3 py-1 rounded-xl text-[11px] font-bold transition-all inline-flex items-center gap-1 shadow-sm"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isBusy ? 'Processing...' : 'Upgrade Approval'}
                              </button>
                              <button
                                onClick={() => handleRejectVerif(v.id)}
                                disabled={isBusy}
                                className="bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 disabled:cursor-not-allowed text-rose-300 border border-rose-500/30 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                {isBusy ? 'Processing...' : 'Reject / Cancel'}
                              </button>
                            </>
                          ) : isApproved ? (
                            <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold px-2.5 py-1 rounded-xl inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Action Complete: Approved
                            </span>
                          ) : (
                            <span className="bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[11px] font-bold px-2.5 py-1 rounded-xl inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" /> Action Complete: Rejected
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-Tab 6: Audit Logs */}
      {subTab === 'audit' && (
        <AdminAuditLogs adminUser={adminUser} />
      )}

      {/* Sub-Tab 6: Global Support Ticket Manager */}
      {subTab === 'support' && (
        <CustomerSupportPanel user={adminUser} initialTicketId={selectedSupportTicketId} />
      )}

      {/* Create User Account Modal */}
      {showCreateUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">Create New User Account</h3>
              </div>
              <button
                onClick={() => setShowCreateUserModal(false)}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createUserError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 font-medium flex items-start gap-2">
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{createUserError}</span>
              </div>
            )}

            {createUserSuccess && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 font-medium flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{createUserSuccess}</span>
              </div>
            )}

            <form onSubmit={handleCreateUserSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Full Legal Name *</label>
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="e.g. Eleanor Vance"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="e.g. eleanor@techcorp.io"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+1 (555) 019-2834"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="password123"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">4-Digit Account PIN</label>
                  <input
                    type="text"
                    maxLength={4}
                    value={newAccountPin}
                    onChange={(e) => setNewAccountPin(e.target.value)}
                    placeholder="1234"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateUserModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={createUserLoading}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition-all shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {createUserLoading ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

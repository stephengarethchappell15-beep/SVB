import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { SidebarNav } from './components/SidebarNav';
import { MobileNav } from './components/MobileNav';
import { AuthModal } from './components/AuthModal';
import { UserDashboard } from './components/UserDashboard';
import { SendPanel } from './components/SendPanel';
import { WithdrawPanel } from './components/WithdrawPanel';
import { ReceivePanel } from './components/ReceivePanel';
import { ProfilePanel } from './components/ProfilePanel';
import { SettingsPanel } from './components/SettingsPanel';
import { CustomerSupportPanel } from './components/CustomerSupportPanel';
import { AdminPanel } from './components/AdminPanel';
import { TransactionHistory } from './components/TransactionHistory';
import { ReceiptModal } from './components/ReceiptModal';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { AdminNotificationsDrawer } from './components/AdminNotificationsDrawer';
import { VirtualCardsPanel } from './components/VirtualCardsPanel';
import { BillPayPanel } from './components/BillPayPanel';
import { Homepage } from './components/Homepage';
import { LegalModal, LegalDocType } from './components/LegalModal';
import { api, getStoredToken, removeStoredToken } from './services/api';
import { dbStore } from './services/dbStore';
import { subscribeRealtimeUpdates } from './services/realtimeBus';
import {
  subscribeUserFromFirestore,
  subscribeTransactionsFromFirestore,
  subscribeNotificationsFromFirestore,
  subscribeVerificationsFromFirestore,
  subscribeAdminNotificationsFromFirestore,
  subscribeSupportTicketsFromFirestore,
  subscribeFirestoreQuotaStatus,
  FIRESTORE_UPGRADE_URL
} from './lib/firebase';
import {
  subscribeAdminAlerts,
  AdminAlert,
  playAdminAlertChime,
  triggerDesktopNotification,
  isAdminAlertMuted,
  setAdminAlertMuted
} from './services/adminAlerts';
import { User, Transaction, UserNotification } from './types';
import { ShieldCheck, ShieldAlert, Bell, ArrowUpRight, X } from 'lucide-react';
import { NavigationProvider, useNavigation, MainTabType } from './context/NavigationContext';
import { BrandCrest, BrandLogo } from './components/BrandLogo';

function AppContent() {
  const { activeTab, navigateTo, resetHistory } = useNavigation();
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [user, setUser] = useState<User | null>(null);
  const setActiveTab = (tab: MainTabType) => {
    if (tab === 'support' && !user) {
      openLegalDoc('contact');
      return;
    }
    navigateTo(tab);
  };
  
  // Data states
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);

  // Modals & Drawers
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [showAdminNotifDrawer, setShowAdminNotifDrawer] = useState(false);
  const [receiptTxn, setReceiptTxn] = useState<Transaction | null>(null);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalDocType>('privacy');
  const [globalAdminAlert, setGlobalAdminAlert] = useState<AdminAlert | null>(null);
  const [adminAlerts, setAdminAlerts] = useState<AdminAlert[]>([]);
  const [unreadSupportMessagesCount, setUnreadSupportMessagesCount] = useState(0);
  const [adminSoundMuted, setAdminSoundMuted] = useState(() => isAdminAlertMuted());
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] = useState(false);
  const [dismissedQuotaBanner, setDismissedQuotaBanner] = useState(false);
  const seenAdminAlertIdsRef = useRef<Set<string>>(new Set());
  const alertsHydratedRef = useRef(false);

  useEffect(() => {
    return subscribeFirestoreQuotaStatus((exceeded) => {
      setFirestoreQuotaExceeded(exceeded);
    });
  }, []);

  const mergeIncomingAdminAlerts = useCallback((incoming: AdminAlert[], notifyNew: boolean) => {
    if (!incoming || incoming.length === 0) return;

    const brandNewUnread: AdminAlert[] = [];
    incoming.forEach(a => {
      if (!a || !a.id) return;
      if (!seenAdminAlertIdsRef.current.has(a.id)) {
        seenAdminAlertIdsRef.current.add(a.id);
        if (notifyNew && alertsHydratedRef.current && !a.read) {
          brandNewUnread.push(a);
        }
      }
    });

    setAdminAlerts(prev => {
      const map = new Map<string, AdminAlert>();
      const addItem = (item: AdminAlert) => {
        if (!item || !item.id) return;
        const existing = map.get(item.id);
        if (!existing) {
          map.set(item.id, item);
        } else {
          map.set(item.id, {
            ...existing,
            ...item,
            read: Boolean(existing.read || item.read),
            readAt: existing.readAt || item.readAt
          });
        }
      };
      prev.forEach(addItem);
      incoming.forEach(addItem);
      return Array.from(map.values())
        .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
        .slice(0, 150);
    });

    if (brandNewUnread.length > 0) {
      const latest = brandNewUnread[0];
      playAdminAlertChime();
      triggerDesktopNotification(
        `[SVB Alert] ${latest.title}`,
        `${latest.message}${latest.userName ? ` (${latest.userName})` : ''}`,
        latest
      );
      setGlobalAdminAlert(latest);
    }
  }, []);

  const handleSelectAdminAlert = useCallback(async (alert: AdminAlert) => {
    setAdminAlerts(prev =>
      prev.map(a => (a.id === alert.id ? { ...a, read: true, readAt: new Date().toISOString() } : a))
    );
    setGlobalAdminAlert(prev => (prev?.id === alert.id ? null : prev));
    setShowAdminNotifDrawer(false);

    if (alert.type === 'LIVE_SUPPORT_MESSAGE' && alert.targetId) {
      api.markTicketRead(alert.targetId, 'admin').catch(() => {});
    }
    api.markAdminAlertRead(alert.id).catch(() => {});

    const targetSubTab = alert.actionSubTab || (alert.type === 'LIVE_SUPPORT_MESSAGE' ? 'support' : 'pending');
    navigateTo('admin', {
      subTab: targetSubTab,
      data: alert.targetId ? { ticketId: alert.targetId, targetId: alert.targetId, ts: Date.now() } : undefined
    });
  }, [navigateTo]);

  const handleMarkAllAdminAlertsRead = useCallback(async () => {
    const unreadIds = adminAlerts.filter(a => !a.read).map(a => a.id);
    const now = new Date().toISOString();
    setAdminAlerts(prev => prev.map(a => ({ ...a, read: true, readAt: a.readAt || now })));
    setGlobalAdminAlert(null);
    await api.markAllAdminAlertsRead(unreadIds);
  }, [adminAlerts]);

  const handleToggleAdminMute = useCallback(() => {
    setAdminSoundMuted(prev => {
      const next = !prev;
      setAdminAlertMuted(next);
      if (!next) playAdminAlertChime(true);
      return next;
    });
  }, []);

  useEffect(() => {
    if (user?.role !== 'admin') {
      seenAdminAlertIdsRef.current.clear();
      alertsHydratedRef.current = false;
      setAdminAlerts([]);
      setUnreadSupportMessagesCount(0);
      setGlobalAdminAlert(null);
      return;
    }

    let cancelled = false;
    seenAdminAlertIdsRef.current.clear();
    alertsHydratedRef.current = false;

    const hydrateAdminNotifications = async () => {
      try {
        const [alertsRes, ticketsRes] = await Promise.all([
          api.getAdminAlerts(100),
          api.getSupportTickets(user)
        ]);
        if (cancelled) return;
        if (alertsRes?.alerts) {
          alertsRes.alerts.forEach(a => seenAdminAlertIdsRef.current.add(a.id));
          setAdminAlerts(alertsRes.alerts);
        }
        if (ticketsRes?.tickets) {
          setUnreadSupportMessagesCount(ticketsRes.tickets.filter(t => t.adminRead === false).length);
        }
      } catch (err) {
        console.warn('Admin notifications hydration warning:', err);
      } finally {
        if (!cancelled) alertsHydratedRef.current = true;
      }
    };

    hydrateAdminNotifications();

    const unsubLocalAlerts = subscribeAdminAlerts((alert) => {
      mergeIncomingAdminAlerts([alert], true);
    });

    const unsubFsAlerts = subscribeAdminNotificationsFromFirestore((fsAlerts) => {
      mergeIncomingAdminAlerts(fsAlerts, true);
      if (!alertsHydratedRef.current) {
        alertsHydratedRef.current = true;
      }
    });

    const unsubSupportUnread = subscribeSupportTicketsFromFirestore(undefined, true, (fsTickets) => {
      setUnreadSupportMessagesCount(fsTickets.filter(t => t.adminRead === false).length);
    });

    const handleDesktopClick = (e: any) => {
      if (e?.detail) {
        handleSelectAdminAlert(e.detail);
      }
    };
    window.addEventListener('svbAdminNotificationClicked', handleDesktopClick);

    return () => {
      cancelled = true;
      unsubLocalAlerts();
      unsubFsAlerts();
      unsubSupportUnread();
      window.removeEventListener('svbAdminNotificationClicked', handleDesktopClick);
    };
  }, [user?.id, user?.role, mergeIncomingAdminAlerts, handleSelectAdminAlert]);

  const openLegalDoc = (doc: LegalDocType) => {
    setLegalTab(doc);
    setShowLegalModal(true);
  };

  const [loading, setLoading] = useState(true);

  // Initialize session or default demo user
  const initSession = async () => {
    setLoading(true);
    try {
      const token = getStoredToken();
      if (token) {
        try {
          const res = await api.getMe();
          setUser(res.user);
          if (res.user.role === 'admin') {
            if (activeTab === 'home') setActiveTab('admin');
          } else {
            if (activeTab === 'home') setActiveTab('dashboard');
          }
        } catch (apiErr) {
          console.warn('api.getMe error, checking local fallback:', apiErr);
          const localUser = dbStore.getCurrentUser();
          if (localUser) {
            setUser(localUser);
            if (localUser.role === 'admin') {
              if (activeTab === 'home') setActiveTab('admin');
            } else {
              if (activeTab === 'home') setActiveTab('dashboard');
            }
          } else {
            removeStoredToken();
            setUser(null);
          }
        }
      } else {
        setUser(null);
      }
    } catch (err) {
      console.warn('Session restoration error:', err);
      const localUser = dbStore.getCurrentUser();
      if (localUser) {
        setUser(localUser);
        if (localUser.role === 'admin') {
          if (activeTab === 'home') setActiveTab('admin');
        } else {
          if (activeTab === 'home') setActiveTab('dashboard');
        }
      } else {
        removeStoredToken();
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    initSession();

    const handleOpenAuth = () => {
      setShowAuthModal(true);
    };
    window.addEventListener('openSVBAuthModal', handleOpenAuth);
    return () => {
      window.removeEventListener('openSVBAuthModal', handleOpenAuth);
    };
  }, []);

  const refreshUser = async () => {
    try {
      const res = await api.getMe();
      setUser(res.user);
    } catch (e) {
      console.error(e);
    }
  };

  // Fetch data when user or activeTab changes
  const fetchData = async () => {
    if (!user) return;

    try {
      // 1. Maintain realtime wallet balance and profile synchronization
      try {
        const meRes = await api.getMe();
        if (meRes && meRes.user) {
          setUser(prev => {
            if (!prev) return meRes.user;
            if (
              prev.balance !== meRes.user.balance ||
              prev.ledgerBalance !== meRes.user.ledgerBalance ||
              prev.verificationTier !== meRes.user.verificationTier ||
              prev.status !== meRes.user.status ||
              prev.updatedAt !== meRes.user.updatedAt
            ) {
              return { ...prev, ...meRes.user };
            }
            return prev;
          });
        }
      } catch (userErr) {
        console.warn('User profile refresh in fetchData:', userErr);
      }

      if (user.role === 'admin') {
        const [txnsRes, alertsRes, ticketsRes] = await Promise.all([
          api.getAllTransactions(),
          api.getAdminAlerts(100),
          api.getSupportTickets(user)
        ]);
        setTransactions(txnsRes.transactions);
        if (alertsRes?.alerts) {
          mergeIncomingAdminAlerts(alertsRes.alerts, true);
        }
        if (ticketsRes?.tickets) {
          setUnreadSupportMessagesCount(ticketsRes.tickets.filter(t => t.adminRead === false).length);
        }
      } else {
        const txnsRes = await api.getTransactions();
        setTransactions(txnsRes.transactions);
      }

      const notifsRes = await api.getNotifications();
      setNotifications(notifsRes.notifications);
    } catch (err) {
      console.error('Data fetch error:', err);
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    fetchData();

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    // Instant cross-tab / same-tab realtime event bus listener (debounced to avoid burst reads)
    const unsubRealtimeBus = subscribeRealtimeUpdates(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchData();
      }, 300);
    });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsubRealtimeBus();
    };
  }, [user?.id]);

  // Real-time Firestore snapshot listeners (instantly sync balance & transactions across sessions without logging out)
  useEffect(() => {
    if (!user) return;

    const unsubUser = subscribeUserFromFirestore(user.id, user.email, (updatedUser) => {
      setUser(prev => {
        if (!prev) return updatedUser;
        const merged = { ...prev, ...updatedUser };
        dbStore.saveUser(merged);
        return merged;
      });
    });

    const unsubTxns = subscribeTransactionsFromFirestore(
      user.role === 'admin' ? null : user.id,
      (fsTxns) => {
        setTransactions(fsTxns);
        fsTxns.forEach(t => dbStore.addTransaction(t));
      }
    );

    const unsubNotifs = subscribeNotificationsFromFirestore(
      user.id,
      (fsNotifs) => {
        if (fsNotifs && Array.isArray(fsNotifs)) {
          setNotifications(fsNotifs);
        }
      }
    );

    const unsubVerifs = subscribeVerificationsFromFirestore((allVerifs) => {
      const userVerifs = allVerifs.filter(v => 
        (v.userId && v.userId === user.id) || 
        (v.userEmail && v.userEmail.toLowerCase() === user.email.toLowerCase()) ||
        (user.accountNumber && v.accountNumber === user.accountNumber)
      );
      if (userVerifs.length > 0) {
        const latest = userVerifs.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())[0];
        if (latest.status === 'Approved' && user.verificationTier !== 'Tier 3') {
          setUser(prev => {
            if (!prev) return prev;
            const updated = { ...prev, verificationTier: 'Tier 3' as const };
            dbStore.saveUser(updated);
            return updated;
          });
        } else if (latest.status === 'Rejected' && user.verificationTier === 'Pending Tier 3') {
          setUser(prev => {
            if (!prev) return prev;
            const updated = { ...prev, verificationTier: 'Tier 1' as const };
            dbStore.saveUser(updated);
            return updated;
          });
        }
      }
    });

    return () => {
      unsubUser();
      unsubTxns();
      unsubNotifs();
      unsubVerifs();
    };
  }, [user?.id, user?.email, user?.role, user?.accountNumber]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    resetHistory('home');
    setShowAuthModal(true);
  };

  const handleQuickSwitch = async (email: string) => {
    setLoading(true);
    try {
      const pass = email === 'admin@svb.com' ? 'admin123' : 'user123';
      const res = await api.login({ email, password: pass });
      setUser(res.user);
      setActiveTab('dashboard');
    } catch (err) {
      console.error('Quick switch error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDepositSuccess = (updatedUser: User, transaction: Transaction) => {
    if (user && updatedUser.id === user.id) {
      setUser(updatedUser);
    }
    fetchData();
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await api.markNotificationsRead();
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    } catch (err) {
      console.error('Mark read error:', err);
    }
  };

  const unreadCount = user?.role === 'admin'
    ? adminAlerts.filter(a => !a.read).length
    : notifications.filter(n => !n.read).length;

  return (
    <div className={`min-h-screen font-sans antialiased selection:bg-[#0284c7] selection:text-white flex flex-col transition-colors duration-200 ${theme === 'light' ? 'light-mode bg-[#f1f3f5] text-slate-800' : 'dark-mode bg-[#0f172a] text-slate-100'}`}>
      
      {/* Top SVB Go Branding Header */}
      <Navbar
        user={user}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        unreadNotifsCount={unreadCount}
        unreadMessagesCount={user?.role === 'admin' ? unreadSupportMessagesCount : 0}
        onOpenNotifications={() => {
          if (user?.role === 'admin') {
            setShowAdminNotifDrawer(true);
          } else {
            setShowNotifDrawer(true);
          }
        }}
        onOpenMessages={() => {
          if (user?.role === 'admin') {
            navigateTo('admin', { subTab: 'support' });
          } else {
            setActiveTab('support');
          }
        }}
        onLogout={handleLogout}
        onOpenAuth={() => setShowAuthModal(true)}
        theme={theme}
        onToggleTheme={() => setTheme(prev => prev === 'dark' ? 'light' : 'dark')}
      />

      {/* Main Layout Container with Sidebar */}
      <div className="flex-1 flex w-full min-h-[calc(100vh-64px)]">
        
        {/* Left Vertical Navigation Sidebar */}
        {user && activeTab !== 'home' && (
          <SidebarNav
            user={user}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            onOpenFraudControl={() => openLegalDoc('privacy')}
          />
        )}

        {/* Mobile Fixed Navigation Bar & Slide-Over Menu */}
        <MobileNav
          user={user}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onLogout={handleLogout}
          onOpenFraudControl={() => openLegalDoc('privacy')}
        />

        {/* Right Main Content Area */}
        <main className="flex-1 bg-transparent px-3 sm:px-6 py-5 pb-20 md:pb-6 max-w-[1600px] w-full mx-auto overflow-x-hidden">
          
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 space-y-3 text-slate-500">
              <BrandCrest className="w-12 h-12" />
              <p className="text-xs font-semibold">Connecting to Silicon Valley Bank Core Ledger...</p>
            </div>
          ) : activeTab === 'home' || !user ? (
            <Homepage
              onOpenAuth={() => setShowAuthModal(true)}
            />
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <UserDashboard
                  user={user}
                  transactions={transactions}
                  notifications={notifications}
                  onOpenReceipt={(txn) => setReceiptTxn(txn)}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onNavigateToAdmin={() => setActiveTab('admin')}
                  onUserUpdated={(updated) => setUser(updated)}
                />
              )}

              {activeTab === 'cards' && (
                <VirtualCardsPanel
                  user={user}
                  onRefreshUser={refreshUser}
                />
              )}

              {activeTab === 'bills' && (
                <BillPayPanel
                  user={user}
                  onRefreshUser={refreshUser}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}

              {activeTab === 'send' && (
                <SendPanel
                  user={user}
                  onSuccess={(updatedUser, txn) => {
                    setUser(updatedUser);
                    setReceiptTxn(txn);
                    fetchData();
                  }}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}

              {activeTab === 'withdraw' && (
                <WithdrawPanel
                  user={user}
                  onSuccess={(updatedUser, txn) => {
                    setUser(updatedUser);
                    setReceiptTxn(txn);
                    fetchData();
                  }}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}

              {activeTab === 'receive' && (
                <ReceivePanel user={user} />
              )}

              {activeTab === 'history' && (
                <TransactionHistory
                  transactions={transactions}
                  onOpenReceipt={(txn) => setReceiptTxn(txn)}
                  isAdmin={user.role === 'admin'}
                />
              )}

              {activeTab === 'profile' && (
                <ProfilePanel
                  user={user}
                  onUpdateUser={(updated) => setUser(updated)}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsPanel
                  user={user}
                  onUpdateUser={(updated) => setUser(updated)}
                />
              )}

              {activeTab === 'support' && (
                <CustomerSupportPanel user={user} />
              )}

              {(activeTab === 'admin' || activeTab === 'deposit') && user.role === 'admin' && (
                <>
                  {firestoreQuotaExceeded && !dismissedQuotaBanner && (
                    <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold">Firebase daily free read quota reached</p>
                          <p className="mt-0.5 opacity-90">
                            Cross-device Firestore sync is paused until the daily quota resets (midnight Pacific) or billing is upgraded. Pending transactions and server approvals continue to operate via the backend queue.{' '}
                            <a
                              href={FIRESTORE_UPGRADE_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline font-semibold hover:opacity-80"
                            >
                              Open Firebase Console
                            </a>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDismissedQuotaBanner(true)}
                        className="p-1 rounded hover:bg-amber-500/20 shrink-0"
                        aria-label="Dismiss notice"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  <AdminPanel
                    adminUser={user}
                    onDepositSuccess={handleDepositSuccess}
                    adminAlerts={adminAlerts}
                    unreadMessagesCount={unreadSupportMessagesCount}
                    soundMuted={adminSoundMuted}
                    onToggleMute={handleToggleAdminMute}
                    onOpenNotificationsCenter={() => setShowAdminNotifDrawer(true)}
                    onSelectAdminAlert={handleSelectAdminAlert}
                    onOpenReceipt={(txn) => setReceiptTxn(txn)}
                  />
                </>
              )}

              {(activeTab === 'admin' || activeTab === 'deposit') && user.role !== 'admin' && (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto space-y-4 shadow-sm">
                  <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
                  <h3 className="text-lg font-bold text-[#002b49]">Access Denied: SVB Review Privilege Required</h3>
                  <p className="text-xs text-slate-500">
                    The SVB Review Operation Portal is strictly restricted to verified SVB Review authorization. Standard client accounts do not have permission to view or execute SVB Review actions.
                  </p>
                  <button
                    onClick={() => setActiveTab('dashboard')}
                    className="bg-[#002b49] hover:bg-[#001f35] text-white font-semibold px-4 py-2 rounded-xl text-xs transition-colors"
                  >
                    Return to Dashboard
                  </button>
                </div>
              )}
            </>
          )}

        </main>
      </div>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950 py-6 text-center text-[11px] text-slate-500">
        <div className="max-w-7xl mx-auto px-4 space-y-4">
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 text-slate-400 font-medium">
            <button onClick={() => openLegalDoc('privacy')} className="hover:text-cyan-400 transition-colors">Privacy Policy</button>
            <span>•</span>
            <button onClick={() => openLegalDoc('terms')} className="hover:text-cyan-400 transition-colors">Terms of Service</button>
            <span>•</span>
            <button onClick={() => openLegalDoc('about')} className="hover:text-cyan-400 transition-colors">About Us</button>
            <span>•</span>
            <button onClick={() => openLegalDoc('contact')} className="hover:text-cyan-400 transition-colors">Contact Us</button>
            <span>•</span>
            <button onClick={() => openLegalDoc('disclaimer')} className="hover:text-cyan-400 transition-colors">Disclaimer</button>
            <span>•</span>
            <button onClick={() => openLegalDoc('cookies')} className="hover:text-cyan-400 transition-colors">Cookie Policy</button>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-900 pt-4">
            <div className="flex items-center gap-2.5">
              <BrandLogo variant="dark" compact />
              <p>© 2026 Silicon Valley Bank (SVB) Core Banking Platform.</p>
            </div>
            <div className="flex items-center gap-4 text-slate-400">
              <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> 256-Bit Banking SSL Encrypted</span>
              <span>•</span>
              <span>FDIC Insured Coverage</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Global Floating Admin Alert Toast Banner */}
      {globalAdminAlert && user?.role === 'admin' && activeTab !== 'admin' && (
        <div className="fixed top-20 right-4 z-50 max-w-md bg-slate-900/95 backdrop-blur-md border-2 border-amber-500 rounded-2xl p-4 shadow-2xl text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="p-2.5 bg-amber-500/20 rounded-xl text-amber-400 shrink-0 border border-amber-500/30">
              <Bell className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/20 px-2 py-0.5 rounded border border-amber-500/30">
                  Instant Admin Alert
                </span>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  {new Date(globalAdminAlert.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <h4 className="text-xs font-bold text-white mt-1 truncate">{globalAdminAlert.title}</h4>
              <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">{globalAdminAlert.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setGlobalAdminAlert(null)}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => handleSelectAdminAlert(globalAdminAlert)}
              className="px-3.5 py-1.5 bg-amber-500 text-slate-950 rounded-xl text-xs font-black hover:bg-amber-400 transition-all flex items-center gap-1 shadow-lg cursor-pointer"
            >
              <span>Open Directly</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Modals & Drawers */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={(u) => {
          setUser(u);
          if (u.role === 'admin') {
            setActiveTab('admin');
          } else {
            setActiveTab('dashboard');
          }
        }}
      />

      <ReceiptModal
        transaction={receiptTxn}
        onClose={() => setReceiptTxn(null)}
      />

      <NotificationsDrawer
        isOpen={showNotifDrawer}
        notifications={notifications}
        onClose={() => setShowNotifDrawer(false)}
        onMarkAllRead={handleMarkNotificationsRead}
      />

      {user?.role === 'admin' && (
        <AdminNotificationsDrawer
          isOpen={showAdminNotifDrawer}
          alerts={adminAlerts}
          unreadMessagesCount={unreadSupportMessagesCount}
          soundMuted={adminSoundMuted}
          onToggleMute={handleToggleAdminMute}
          onClose={() => setShowAdminNotifDrawer(false)}
          onMarkAllRead={handleMarkAllAdminAlertsRead}
          onSelectAlert={handleSelectAdminAlert}
          onOpenMessagesDesk={() => {
            setShowAdminNotifDrawer(false);
            navigateTo('admin', { subTab: 'support' });
          }}
        />
      )}

      <LegalModal
        isOpen={showLegalModal}
        initialTab={legalTab}
        onClose={() => setShowLegalModal(false)}
      />

    </div>
  );
}

export default function App() {
  return (
    <NavigationProvider>
      <AppContent />
    </NavigationProvider>
  );
}


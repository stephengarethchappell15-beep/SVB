import { AdminAlert, AdminAlertType } from '../types';
import { syncAdminAlertToFirestore } from '../lib/firebase';

export type { AdminAlert, AdminAlertType };

const MUTE_STORAGE_KEY = 'svb_admin_alerts_muted';

type AlertListener = (alert: AdminAlert) => void;
const listeners: Set<AlertListener> = new Set();
const recentDispatchedIds = new Set<string>();

export const subscribeAdminAlerts = (listener: AlertListener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const isAdminAlertMuted = (): boolean => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const setAdminAlertMuted = (muted: boolean): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? 'true' : 'false');
    }
  } catch {
    // Ignore storage errors
  }
};

/**
 * Play synthesized high-priority alert chime using Web Audio API
 */
export const playAdminAlertChime = (force = false) => {
  try {
    if (!force && isAdminAlertMuted()) return;
    if (typeof window === 'undefined') return;
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    // High dual-tone bell chime
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(783.99, now); // G5
    osc1.frequency.exponentialRampToValueAtTime(1174.66, now + 0.15); // D6
    gain1.gain.setValueAtTime(0.32, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.4);

    // Accent chime note
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1567.98, now + 0.12); // G6
    gain2.gain.setValueAtTime(0.22, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.5);
  } catch (err) {
    console.warn('Admin chime audio error:', err);
  }
};

/**
 * Check current browser push notification permission
 */
export const getAdminNotificationPermission = (): NotificationPermission | 'unsupported' => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
};

/**
 * Request browser desktop push notification permissions
 */
export const requestAdminNotificationPermission = async (): Promise<NotificationPermission | 'unsupported'> => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') {
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }
  return Notification.permission;
};

/**
 * Dispatch desktop push notification with click-to-open routing
 */
export const triggerDesktopNotification = (title: string, body: string, alert?: AdminAlert) => {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      const notif = new Notification(title, {
        body,
        icon: '/icon-192x192.png',
        badge: '/favicon-32x32.png',
        tag: alert?.id || 'admin-realtime-alert'
      });
      notif.onclick = () => {
        try {
          window.focus();
        } catch {}
        if (alert) {
          window.dispatchEvent(new CustomEvent('svbAdminNotificationClicked', { detail: alert }));
        }
        notif.close();
      };
    } catch (e) {
      console.warn('Desktop notification dispatch error:', e);
    }
  }
};

/**
 * Trigger an instant Admin Alert across audio, push notification, Firestore sync, and live dashboard listeners
 */
export const dispatchAdminAlert = (data: {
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
}) => {
  const alertId = data.id || `ALT-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const newAlert: AdminAlert = {
    ...data,
    id: alertId,
    timestamp: new Date().toISOString(),
    read: false
  };

  if (!recentDispatchedIds.has(alertId)) {
    recentDispatchedIds.add(alertId);
    if (recentDispatchedIds.size > 200) {
      const first = recentDispatchedIds.values().next().value;
      if (first) recentDispatchedIds.delete(first);
    }

    // 1. Sync persistently to Firestore so all admin sessions receive it in real time
    syncAdminAlertToFirestore(newAlert).catch(() => {});

    // 2. Notify local React listeners (App/AdminPanel handle chime + desktop push deduplicated by alert ID)
    listeners.forEach(fn => fn(newAlert));
  }

  return newAlert;
};

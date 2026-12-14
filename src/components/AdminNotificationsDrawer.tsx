import React, { useState, useEffect } from 'react';
import { AdminAlert, AdminAlertType } from '../types';
import {
  Bell,
  BellRing,
  Check,
  X,
  MessageSquare,
  UserPlus,
  ShieldCheck,
  Key,
  ArrowUpRight,
  Clock,
  Volume2,
  VolumeX,
  Zap,
  Sparkles
} from 'lucide-react';
import {
  getAdminNotificationPermission,
  requestAdminNotificationPermission,
  playAdminAlertChime
} from '../services/adminAlerts';

interface AdminNotificationsDrawerProps {
  isOpen: boolean;
  alerts: AdminAlert[];
  unreadMessagesCount: number;
  soundMuted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectAlert: (alert: AdminAlert) => void;
  onOpenMessagesDesk: () => void;
}

const getAlertMeta = (type: AdminAlertType) => {
  switch (type) {
    case 'LIVE_SUPPORT_MESSAGE':
      return {
        label: 'Client Message',
        badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
        iconBg: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
        Icon: MessageSquare
      };
    case 'NEW_USER_REGISTERED':
      return {
        label: 'New Registration',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        iconBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        Icon: UserPlus
      };
    case 'TIER3_VERIFICATION':
      return {
        label: 'Tier 3 Upgrade',
        badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
        iconBg: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
        Icon: ShieldCheck
      };
    case 'PAYMENT_PROOF_UPLOAD':
    case '4_DIGIT_CODE_PAYMENT':
      return {
        label: '4-Digit Code Deposit',
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        iconBg: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        Icon: Key
      };
    case 'PENDING_TRANSACTION':
      return {
        label: 'Pending Approval',
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        iconBg: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
        Icon: Clock
      };
    default:
      return {
        label: 'System Alert',
        badgeClass: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
        iconBg: 'bg-slate-800 text-slate-300 border-slate-700',
        Icon: Sparkles
      };
  }
};

const formatRelativeTime = (iso: string): string => {
  const ts = new Date(iso).getTime();
  if (isNaN(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

export const AdminNotificationsDrawer: React.FC<AdminNotificationsDrawerProps> = ({
  isOpen,
  alerts,
  unreadMessagesCount,
  soundMuted,
  onToggleMute,
  onClose,
  onMarkAllRead,
  onSelectAlert,
  onOpenMessagesDesk
}) => {
  const [filter, setFilter] = useState<'all' | 'unread' | 'messages' | 'activity'>('all');
  const [pushPerm, setPushPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getAdminNotificationPermission()
  );

  useEffect(() => {
    if (isOpen) {
      setPushPerm(getAdminNotificationPermission());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const unreadAlertsCount = alerts.filter(a => !a.read).length;
  const messageAlerts = alerts.filter(a => a.type === 'LIVE_SUPPORT_MESSAGE');
  const activityAlerts = alerts.filter(a => a.type !== 'LIVE_SUPPORT_MESSAGE');

  const filteredAlerts = alerts.filter(a => {
    if (filter === 'unread') return !a.read;
    if (filter === 'messages') return a.type === 'LIVE_SUPPORT_MESSAGE';
    if (filter === 'activity') return a.type !== 'LIVE_SUPPORT_MESSAGE';
    return true;
  });

  const handleRequestPush = async () => {
    const res = await requestAdminNotificationPermission();
    setPushPerm(res);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-md bg-slate-900 border-l border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-white text-sm">Admin Notification Center</h3>
                {unreadAlertsCount > 0 && (
                  <span className="bg-amber-500 text-slate-950 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md tabular-nums">
                    {unreadAlertsCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Real-time user messages & platform activity
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {unreadAlertsCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 px-2 py-1 rounded-lg hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Mark all</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Notification Center"
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Audio & Browser Push Controls */}
        <div className="px-4 py-2.5 bg-slate-950/40 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              className={`px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                soundMuted
                  ? 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              {soundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>{soundMuted ? 'Chime Muted' : 'Chime Active'}</span>
            </button>

            <button
              type="button"
              onClick={() => playAdminAlertChime(true)}
              className="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center gap-1 cursor-pointer"
              title="Play alert sound"
            >
              <Zap className="w-3 h-3 text-amber-400" />
              <span>Test</span>
            </button>
          </div>

          {pushPerm === 'granted' ? (
            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
              <BellRing className="w-3.5 h-3.5" />
              <span>Push Active</span>
            </span>
          ) : pushPerm === 'default' ? (
            <button
              type="button"
              onClick={handleRequestPush}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Enable Browser Push</span>
            </button>
          ) : pushPerm === 'denied' ? (
            <span className="text-slate-500 font-medium">Push blocked in browser</span>
          ) : (
            <span className="text-slate-500 font-medium">Push unsupported</span>
          )}
        </div>

        {/* Unread Support Messages Summary Bar */}
        {unreadMessagesCount > 0 && (
          <button
            type="button"
            onClick={onOpenMessagesDesk}
            className="mx-4 mt-3 p-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-white tabular-nums">
                  {unreadMessagesCount} Unread Support {unreadMessagesCount === 1 ? 'Thread' : 'Threads'}
                </p>
                <p className="text-[10px] text-cyan-300">
                  Click to open Client Support Management Desk
                </p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-cyan-400 shrink-0" />
          </button>
        )}

        {/* Filter Bar */}
        <div className="px-4 pt-3 pb-2 flex items-center gap-1.5 border-b border-slate-800/80 text-[11px]">
          {([
            { id: 'all', label: `All (${alerts.length})` },
            { id: 'unread', label: `Unread (${unreadAlertsCount})` },
            { id: 'messages', label: `Messages (${messageAlerts.length})` },
            { id: 'activity', label: `Activity (${activityAlerts.length})` }
          ] as const).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors tabular-nums cursor-pointer ${
                filter === tab.id
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Notification History List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filteredAlerts.length === 0 ? (
            <div className="text-center py-14 text-slate-500 text-xs space-y-2">
              <Bell className="w-8 h-8 text-slate-700 mx-auto" />
              <p className="font-semibold text-slate-400">No notifications in this view</p>
              <p className="text-[11px] text-slate-500">
                New client messages, registrations, card issuances, and pending reviews will appear here instantly.
              </p>
            </div>
          ) : (
            filteredAlerts.map((alert) => {
              const meta = getAlertMeta(alert.type);
              const IconComp = meta.Icon;
              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onSelectAlert(alert)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer group ${
                    alert.read
                      ? 'bg-slate-950/50 border-slate-800/80 hover:border-slate-700 hover:bg-slate-950'
                      : 'bg-slate-800/80 border-amber-500/40 hover:border-amber-400 shadow-md'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBg}`}>
                      <IconComp className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {!alert.read && (
                            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                          )}
                          <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 tabular-nums shrink-0" title={new Date(alert.timestamp).toLocaleString()}>
                          {formatRelativeTime(alert.timestamp)} •{' '}
                          {new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <h4 className={`text-xs mt-1.5 truncate ${alert.read ? 'font-semibold text-slate-200' : 'font-bold text-white'}`}>
                        {alert.title}
                      </h4>
                      <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed line-clamp-2">
                        {alert.message}
                      </p>

                      <div className="mt-2 pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <div className="flex items-center gap-2 truncate">
                          {alert.accountNumber && (
                            <span className="font-mono text-emerald-400 tabular-nums">
                              Acc #{alert.accountNumber}
                            </span>
                          )}
                          {typeof alert.amount === 'number' && alert.amount > 0 && (
                            <span className="font-bold text-amber-300 tabular-nums">
                              ${alert.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </span>
                          )}
                        </div>

                        <span className="text-amber-400 font-semibold flex items-center gap-0.5 opacity-80 group-hover:opacity-100 shrink-0">
                          <span>Open</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

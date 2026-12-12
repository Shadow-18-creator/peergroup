import { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';

interface PrivacySettings {
  publicProfile: boolean;
  allowDirectMessages: boolean;
  emailReminders: boolean;
  showOnlineStatus: boolean;
}

interface AccountSettingsModalProps {
  isOpen: boolean;
  email: string;
  emailVerified: boolean;
  privacySettings: PrivacySettings;
  onClose: () => void;
  onUpdatePrivacy: (next: PrivacySettings) => Promise<void>;
  onEmailVerified: () => void;
  onDeleteAccount: () => Promise<void>;
}

export function AccountSettingsModal({
  isOpen,
  email,
  emailVerified,
  privacySettings,
  onClose,
  onUpdatePrivacy,
  onEmailVerified,
  onDeleteAccount,
}: AccountSettingsModalProps) {
  const [settings, setSettings] = useState<PrivacySettings>(privacySettings);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Email verification
  const [verifyCode, setVerifyCode] = useState('');
  const [previewCodeHint, setPreviewCodeHint] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Account deletion
  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);

  if (!isOpen) return null;

  const handleToggle = async (key: keyof PrivacySettings) => {
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    setSaving(true);
    setError(null);
    try {
      await onUpdatePrivacy(next);
      setStatusMessage('Privacy preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setVerifying(true);
    try {
      const res = await apiRequest<{ resent?: boolean; verificationCode?: string }>(
        '/api/auth/verify-email',
        { method: 'POST', body: { resend: true } }
      );
      if (res.verificationCode) {
        setPreviewCodeHint(res.verificationCode);
      }
      setStatusMessage('Fresh verification code generated for your account.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmitVerification = async () => {
    if (!verifyCode.trim()) return;
    setError(null);
    setVerifying(true);
    try {
      await apiRequest('/api/auth/verify-email', {
        method: 'POST',
        body: { code: verifyCode.trim() },
      });
      setStatusMessage('Email address verified!');
      setVerifyCode('');
      setPreviewCodeHint(null);
      onEmailVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setVerifying(false);
    }
  };

  const handleDelete = async () => {
    if (confirmDeleteText.trim().toUpperCase() !== 'DELETE') {
      setError('Type DELETE to permanently delete your Peer account.');
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await onDeleteAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account deletion failed.');
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-settings-title"
    >
      <div
        className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#071022] p-6 sm:p-7 shadow-2xl space-y-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close account settings"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Account & privacy
          </p>
          <h2
            id="account-settings-title"
            className="mt-1 font-display text-2xl font-bold text-white"
          >
            Security, privacy & account
          </h2>
          <p className="mt-1 text-xs text-[#94A3B8]">{email}</p>
        </div>

        {statusMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#00D9FF]/35 bg-[#00D9FF]/10 px-4 py-2.5 text-xs text-[#E0F2FE]"
          >
            <CheckCircle2 className="h-4 w-4 text-[#00D9FF] shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Email Verification */}
        <section className="rounded-xl border border-white/10 bg-[#030712]/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Mail className="h-4 w-4 text-[#00D9FF]" />
              <span>Email verification</span>
            </div>
            <span
              className={`font-mono-num text-[11px] font-semibold ${
                emailVerified ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {emailVerified ? 'Verified' : 'Pending verification'}
            </span>
          </div>

          {!emailVerified && (
            <div className="space-y-2.5">
              <p className="text-xs text-[#94A3B8]">
                Verify your email address to enable booking receipts and host verification eligibility.
              </p>
              {previewCodeHint && (
                <p className="rounded-lg border border-[#00D9FF]/30 bg-[#00D9FF]/10 px-3 py-1.5 font-mono-num text-xs text-[#7DD3FC]">
                  Verification code: <strong className="text-white">{previewCodeHint}</strong>
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="Enter 8-char code"
                  className="min-h-[38px] flex-1 rounded-lg border border-white/15 bg-white/[0.04] px-3 font-mono-num text-xs text-white focus:border-[#00D9FF] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={verifying}
                  onClick={handleSubmitVerification}
                  className="min-h-[38px] rounded-lg bg-[#00D9FF] px-3.5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-50"
                >
                  Verify
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={handleResendVerification}
                  className="min-h-[38px] rounded-lg border border-white/15 px-3 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  Send code
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Privacy Controls */}
        <section className="rounded-xl border border-white/10 bg-[#030712]/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Lock className="h-4 w-4 text-[#00D9FF]" />
              <span>Privacy settings</span>
            </div>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D9FF]" />}
          </div>

          {(
            [
              {
                key: 'publicProfile',
                label: 'Public shareable Peer profile',
                desc: 'Allow peers to view your skills and reviews via your share link.',
              },
              {
                key: 'allowDirectMessages',
                label: 'Allow direct messages from peers',
                desc: 'Receive 1-on-1 messages about sessions and skill swaps.',
              },
              {
                key: 'emailReminders',
                label: 'Booking & session reminder alerts',
                desc: 'Receive notifications for confirmed bookings, refunds, and upcoming circles.',
              },
              {
                key: 'showOnlineStatus',
                label: 'Show active presence in live rooms',
                desc: 'Display your name in live session and study room participant lists.',
              },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-start justify-between gap-3 rounded-lg border border-white/6 bg-white/[0.02] p-3 cursor-pointer"
            >
              <div>
                <p className="text-xs font-medium text-white">{item.label}</p>
                <p className="mt-0.5 text-[11px] text-[#94A3B8]">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={settings[item.key]}
                onChange={() => handleToggle(item.key)}
                className="mt-1 h-4 w-4 accent-[#00D9FF]"
              />
            </label>
          ))}
        </section>

        {/* Community Guidelines & Terms */}
        <section className="rounded-xl border border-white/10 bg-[#030712]/70 p-4 space-y-2 text-xs text-[#94A3B8]">
          <p className="flex items-center gap-1.5 font-semibold text-white">
            <Shield className="h-4 w-4 text-[#00D9FF]" />
            <span>Terms & Community Guidelines</span>
          </p>
          <p className="leading-relaxed">
            Every PeerGroup member agrees to treat fellow peers respectfully, honor listed masterclass cancellation policies, keep learning spaces free of harassment or spam, and protect peer privacy.
          </p>
        </section>

        {/* Permanent Account Deletion */}
        <section className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-200">
            <Trash2 className="h-4 w-4 text-rose-400" />
            <span>Delete Peer account</span>
          </div>
          <p className="text-xs text-rose-200/80">
            Permanently removes your account, profile, sessions, goals, and messages from PeerGroup. Type <strong className="font-mono-num text-white">DELETE</strong> to confirm.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={confirmDeleteText}
              onChange={(e) => setConfirmDeleteText(e.target.value)}
              placeholder="Type DELETE"
              className="min-h-[38px] flex-1 rounded-lg border border-rose-500/30 bg-[#030712] px-3 font-mono-num text-xs text-white focus:border-rose-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Delete account</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

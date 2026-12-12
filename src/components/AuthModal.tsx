import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import {
  PARTICIPATION_OPTIONS,
  type ParticipationFocus,
} from '../utils/peergroup';
import { validateAuthForm } from '../utils/phase2';
import {
  signInWithGooglePopup,
  tryFirebasePasswordReset,
} from '../lib/firebase';
import { apiRequest, setSessionAuthToken } from '../services/apiClient';

export type AuthModalMode = 'login' | 'signup';

export interface AuthSuccessPayload {
  mode: AuthModalMode;
  email: string;
  participationFocus: ParticipationFocus;
  onboardingCompleted: boolean;
  verificationCode?: string;
}

interface AuthModalProps {
  isOpen: boolean;
  initialMode: AuthModalMode;
  initialFocus?: ParticipationFocus;
  contextSubtitle?: string;
  onClose: () => void;
  onAuthSuccess: (payload: AuthSuccessPayload) => void;
  onGoogleAuthBusyChange?: (busy: boolean) => void;
}

export function AuthModal({
  isOpen,
  initialMode,
  initialFocus = 'both',
  contextSubtitle,
  onClose,
  onAuthSuccess,
  onGoogleAuthBusyChange,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [participationFocus, setParticipationFocus] =
    useState<ParticipationFocus>(initialFocus);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Forgot & Reset Password flow
  const [forgotStep, setForgotStep] = useState<'closed' | 'request' | 'reset'>(
    'closed'
  );
  const [resetCode, setResetCode] = useState('');
  const [resetHintCode, setResetHintCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const emailRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setParticipationFocus(initialFocus);
    setFieldErrors({});
    setFormError(null);
    setSubmitting(false);
    setGoogleLoading(false);
    setSuccessBanner(null);
    setForgotStep('closed');
    setResetCode('');
    setResetHintCode(null);
    setNewPassword('');
    const timer = window.setTimeout(() => {
      emailRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialMode, initialFocus]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !googleLoading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, submitting, googleLoading, onClose]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setGoogleLoading(true);
    onGoogleAuthBusyChange?.(true);
    try {
      const { user: fbUser, idToken } = await signInWithGooglePopup();
      const synced = await apiRequest<{
        token: string;
        user: { email: string; onboardingCompleted: boolean };
      }>('/api/auth/firebase-sync', {
        method: 'POST',
        tokenOverride: idToken,
      });
      setSessionAuthToken(synced.token);
      setSuccessBanner('Signed in with Google! Entering your learning circle…');
      onAuthSuccess({
        mode: synced.user.onboardingCompleted ? 'login' : 'signup',
        email: synced.user.email || fbUser.email || '',
        participationFocus,
        onboardingCompleted: synced.user.onboardingCompleted,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In could not complete.';
      if (!msg.includes('popup-closed-by-user')) {
        setFormError(msg);
      }
    } finally {
      setGoogleLoading(false);
      onGoogleAuthBusyChange?.(false);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    if (forgotStep === 'request') {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
        setFieldErrors({ email: 'Enter your account email to request a reset code.' });
        return;
      }
      setFieldErrors({});
      setSubmitting(true);
      try {
        await tryFirebasePasswordReset(normalized);
        const res = await apiRequest<{ sent: boolean; resetCode?: string }>(
          '/api/auth/forgot-password',
          { method: 'POST', body: { email: normalized } }
        );
        setResetHintCode(res.resetCode || null);
        setForgotStep('reset');
        setSuccessBanner('Reset code ready. Enter the code and your new password below.');
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : 'Could not initiate password reset.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (forgotStep === 'reset') {
      if (newPassword.length < 8) {
        setFormError('New password must be at least 8 characters long.');
        return;
      }
      setSubmitting(true);
      try {
        await apiRequest('/api/auth/reset-password', {
          method: 'POST',
          body: {
            email: email.trim().toLowerCase(),
            code: resetCode.trim(),
            newPassword,
          },
        });
        setForgotStep('closed');
        setMode('login');
        setPassword('');
        setResetCode('');
        setResetHintCode(null);
        setNewPassword('');
        setSuccessBanner('Password updated! Sign in with your new password.');
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : 'Could not reset password.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const validation = validateAuthForm(mode, {
      email,
      password,
      confirmPassword,
    });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    const normalizedEmail = email.trim().toLowerCase();

    try {
      if (mode === 'signup') {
        const res = await apiRequest<{
          token: string;
          user: { email: string; onboardingCompleted: boolean };
          verificationCode?: string;
        }>('/api/auth/register', {
          method: 'POST',
          body: {
            email: normalizedEmail,
            password,
            participationFocus,
          },
        });
        setSessionAuthToken(res.token);
        setSuccessBanner('Peer account created! Starting profile setup…');
        onAuthSuccess({
          mode: 'signup',
          email: res.user.email,
          participationFocus,
          onboardingCompleted: false,
          verificationCode: res.verificationCode,
        });
      } else {
        const res = await apiRequest<{
          token: string;
          user: { email: string; onboardingCompleted: boolean };
        }>('/api/auth/login', {
          method: 'POST',
          body: { email: normalizedEmail, password },
        });
        setSessionAuthToken(res.token);
        setSuccessBanner('Signed in! Preparing your learning circle…');
        onAuthSuccess({
          mode: 'login',
          email: res.user.email,
          participationFocus,
          onboardingCompleted: res.user.onboardingCompleted,
        });
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Authentication failed. Check your credentials and try again.'
      );
      setSuccessBanner(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="fixed inset-0 bg-[#02050D]/82 backdrop-blur-sm"
        onClick={() => {
          if (!submitting && !googleLoading) onClose();
        }}
        aria-hidden="true"
        data-testid="auth-modal-backdrop"
      />

      <div className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#071022]/94 p-6 sm:p-8 backdrop-blur-md shadow-[0_32px_90px_rgba(0,0,0,0.78),0_0_48px_rgba(0,217,255,0.12)]">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting || googleLoading}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] cursor-pointer disabled:opacity-40"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Mode Switcher */}
        {forgotStep === 'closed' && (
          <div className="mb-5 inline-flex rounded-xl border border-white/10 bg-[#030712]/80 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setFieldErrors({});
                setFormError(null);
              }}
              aria-pressed={mode === 'login'}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#00D9FF] text-[#030712]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setFieldErrors({});
                setFormError(null);
              }}
              aria-pressed={mode === 'signup'}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#00D9FF] text-[#030712]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Create account
            </button>
          </div>
        )}

        <h2
          id="auth-modal-title"
          className="font-display text-2xl font-bold tracking-tight text-white pr-8"
        >
          {forgotStep !== 'closed'
            ? 'Reset your password'
            : mode === 'login'
            ? 'Welcome back, peer'
            : 'Create your Peer account'}
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
          {forgotStep === 'request'
            ? 'Enter your email address to generate a time-limited password reset code.'
            : forgotStep === 'reset'
            ? 'Enter the reset code and choose a strong new password.'
            : contextSubtitle ||
              (mode === 'login'
                ? 'Sign in to join live circles, host sessions, and connect with peers.'
                : 'One flexible Peer profile lets you learn from peers, share skills, and host sessions anytime.')}
        </p>

        {formError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200"
          >
            {formError}
          </div>
        )}

        {successBanner && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-4 py-3 text-xs font-medium text-[#E0F2FE]"
          >
            <CheckCircle2 className="h-4 w-4 text-[#00D9FF] shrink-0" aria-hidden="true" />
            <span>{successBanner}</span>
          </div>
        )}

        {/* Google Sign-In */}
        {forgotStep === 'closed' && (
          <div className="mt-5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleLoading || submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white/[0.05] px-4 text-xs font-semibold text-white transition-colors hover:border-[#00D9FF]/50 hover:bg-white/[0.09] cursor-pointer disabled:opacity-60"
            >
              {googleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#00D9FF]" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.5 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
              )}
              <span>Continue with Google</span>
            </button>

            <div className="my-4 flex items-center gap-3 text-[11px] text-[#64748B]">
              <span className="h-px flex-1 bg-white/10" />
              <span>or use email & password</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Email */}
          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Email address
            </label>
            <input
              ref={emailRef}
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email)
                  setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              placeholder="you@example.com"
              aria-invalid={Boolean(fieldErrors.email)}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
            />
            {fieldErrors.email && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#FDA4AF]">
                {fieldErrors.email}
              </p>
            )}
          </div>

          {forgotStep === 'reset' && (
            <>
              {resetHintCode && (
                <div className="rounded-xl border border-[#00D9FF]/30 bg-[#00D9FF]/10 px-3.5 py-2.5 text-xs text-[#E0F2FE]">
                  Your reset code:{' '}
                  <strong className="font-mono-num text-white">{resetHintCode}</strong>
                </div>
              )}
              <div>
                <label
                  htmlFor="auth-reset-code"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  Reset code
                </label>
                <input
                  id="auth-reset-code"
                  type="text"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="Enter 8-character reset code"
                  className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 font-mono-num text-sm text-white focus:border-[#00D9FF] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="auth-new-password"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  New password
                </label>
                <input
                  id="auth-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
                />
              </div>
            </>
          )}

          {forgotStep === 'closed' && (
            <>
              {/* Password */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setForgotStep('request');
                        setFieldErrors({});
                        setFormError(null);
                        setSuccessBanner(null);
                      }}
                      className="text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password)
                        setFieldErrors((p) => ({ ...p, password: undefined }));
                    }}
                    placeholder="At least 8 characters"
                    aria-invalid={Boolean(fieldErrors.password)}
                    className="block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 pr-11 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-2 inline-flex w-9 items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-[#FDA4AF]">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {/* Confirm Password (Signup only) */}
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (fieldErrors.confirmPassword)
                        setFieldErrors((p) => ({
                          ...p,
                          confirmPassword: undefined,
                        }));
                    }}
                    placeholder="Re-enter your password"
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                  />
                  {fieldErrors.confirmPassword && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-[#FDA4AF]">
                      {fieldErrors.confirmPassword}
                    </p>
                  )}
                </div>
              )}

              {/* Participation Choice (Signup) */}
              {mode === 'signup' && (
                <fieldset className="pt-1">
                  <legend className="block text-xs font-medium text-[#CBD5E1]">
                    How do you want to participate?
                  </legend>
                  <div className="mt-2 flex flex-col gap-2">
                    {PARTICIPATION_OPTIONS.map((opt) => {
                      const selected = participationFocus === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setParticipationFocus(opt.value)}
                          aria-pressed={selected}
                          className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-white'
                              : 'border-white/10 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                          }`}
                        >
                          <div>
                            <span className="block text-xs font-semibold">
                              {opt.label}
                            </span>
                            <span className="block text-[11px] text-[#94A3B8]">
                              {opt.description}
                            </span>
                          </div>
                          <span
                            aria-hidden="true"
                            className={`h-3.5 w-3.5 shrink-0 rounded-full border ${
                              selected
                                ? 'border-[#00D9FF] bg-[#00D9FF]'
                                : 'border-white/30'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={submitting || googleLoading}
            className="mt-2 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#00D9FF] px-5 py-3 text-sm font-semibold text-[#030712] shadow-[0_0_24px_rgba(0,217,255,0.28)] transition-colors hover:bg-[#3CE3FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer disabled:opacity-70"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : forgotStep !== 'closed' ? (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            ) : null}
            <span>
              {forgotStep === 'request'
                ? 'Send reset code'
                : forgotStep === 'reset'
                ? 'Update password'
                : submitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : 'Creating account…'
                : mode === 'login'
                ? 'Log in'
                : 'Create account'}
            </span>
          </button>

          {forgotStep !== 'closed' && (
            <button
              type="button"
              onClick={() => {
                setForgotStep('closed');
                setFormError(null);
                setSuccessBanner(null);
              }}
              className="w-full text-center text-xs font-medium text-[#94A3B8] hover:text-white cursor-pointer"
            >
              Back to Log in
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

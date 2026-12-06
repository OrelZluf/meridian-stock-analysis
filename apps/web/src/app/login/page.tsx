'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Briefcase, CheckCircle2, Info, LogOut, Shield, Users } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';

function GoogleLogoSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function LoginView() {
  const { t } = useLanguage();
  const { user, isManager, googleConfigured, authLoading, demoLogin, logout } = useAuth();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/portfolio';
  const errCode = searchParams.get('error');

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handlePreviewLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const loggedIn = await demoLogin(email.trim(), name.trim() || undefined);
      const dest =
        nextPath.startsWith('/') && !nextPath.startsWith('//')
          ? nextPath
          : loggedIn.role === 'manager'
            ? '/manager'
            : '/portfolio';
      window.location.assign(dest);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-container">
      <div className="login-shell">
        <section className="panel" aria-label={t('loginTitle')}>
          <div className="panel-header">
            <div>
              <h1 style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>
                {t('loginTitle')}
              </h1>
              <p className="panel-subtitle">{t('loginSub')}</p>
            </div>
            {googleConfigured && (
              <span className="pill pill-up">
                <CheckCircle2 size={11} /> {t('googleOAuthReady')}
              </span>
            )}
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {errCode && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--signal-down-soft)',
                  border: '1px solid rgba(239,68,68,0.35)',
                  color: 'var(--signal-down-text)',
                  fontSize: 12,
                }}
              >
                Auth error: <span className="mono">{errCode}</span>
              </div>
            )}

            {authLoading ? (
              <div className="text-muted" style={{ padding: 20, textAlign: 'center' }}>
                Loading...
              </div>
            ) : user ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: 12,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-panel-elevated)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <span
                    className="user-avatar-dot"
                    style={{ width: 38, height: 38, fontSize: 15 }}
                  >
                    {user.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={user.avatarUrl} alt={user.name} referrerPolicy="no-referrer" />
                    ) : (
                      user.name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14 }}>{user.name}</strong>
                      <span className={`pill ${isManager ? 'pill-info' : 'pill-neutral'}`}>
                        {isManager ? t('managerRoleBadge') : t('userRoleBadge')}
                      </span>
                    </div>
                    <div className="mono text-secondary" style={{ fontSize: 12 }}>
                      {user.email}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <a href="/portfolio" className="btn btn-primary" style={{ justifyContent: 'center' }}>
                    <Briefcase size={14} /> {t('goToPortfolio')}
                  </a>
                  {isManager && (
                    <a href="/manager" className="btn btn-active" style={{ justifyContent: 'center' }}>
                      <Users size={14} /> {t('goToManager')}
                    </a>
                  )}
                  <button
                    type="button"
                    id="login-logout-btn"
                    className="btn"
                    style={{ justifyContent: 'center' }}
                    onClick={() => void logout()}
                  >
                    <LogOut size={14} /> {t('signOut')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {googleConfigured ? (
                  <a
                    id="btn-google-signin"
                    href={`/api/auth/google?next=${encodeURIComponent(nextPath)}`}
                    className="google-oauth-btn"
                  >
                    <GoogleLogoSvg />
                    <span>{t('continueWithGoogle')}</span>
                  </a>
                ) : (
                  <>
                    <button
                      type="button"
                      id="btn-google-signin"
                      className="google-oauth-btn"
                      disabled
                      title={t('googleSetupNoticeTitle')}
                    >
                      <GoogleLogoSvg />
                      <span>{t('continueWithGoogle')}</span>
                    </button>

                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--signal-fair-soft)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        fontSize: 11.5,
                        lineHeight: 1.5,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          fontWeight: 700,
                          color: 'var(--signal-fair-text)',
                          marginBottom: 4,
                        }}
                      >
                        <Info size={13} />
                        <span>{t('googleSetupNoticeTitle')}</span>
                      </div>
                      <div className="text-secondary">{t('googleSetupNoticeBody')}</div>
                    </div>

                    <form
                      onSubmit={(e) => void handlePreviewLogin(e)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        paddingTop: 12,
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 11.5,
                          fontWeight: 650,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Shield size={13} className="text-info" />
                        <span>{t('previewSignInHeading')}</span>
                      </div>

                      <div className="field">
                        <label htmlFor="demo-email">{t('emailLabel')}</label>
                        <input
                          id="demo-email"
                          type="email"
                          required
                          placeholder="name@gmail.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </div>

                      <div className="field">
                        <label htmlFor="demo-name">{t('displayNameLabel')}</label>
                        <input
                          id="demo-name"
                          type="text"
                          placeholder="Orel"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </div>

                      {formError && (
                        <div className="text-down" style={{ fontSize: 12 }}>
                          {formError}
                        </div>
                      )}

                      <button
                        id="btn-demo-signin"
                        type="submit"
                        className="btn btn-primary"
                        disabled={submitting || !email.trim()}
                        style={{ justifyContent: 'center', height: 36 }}
                      >
                        {t('signInPreviewBtn')}
                      </button>
                    </form>
                  </>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading...</div>}>
      <LoginView />
    </Suspense>
  );
}

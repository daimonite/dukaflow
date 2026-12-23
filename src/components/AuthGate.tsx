import React, { useEffect, useState } from 'react';
import { ArrowRight, Cloud, Globe, LoaderCircle, LogIn, UserPlus } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../context/AuthContext';
import type { Language } from '../utils/translations';
import {
  BusinessState,
  emptyBusinessState,
  hasSavedBusinessState,
  loadCloudBusinessState,
  localStateToCloudSnapshot,
  saveCloudBusinessState,
  writeLocalBusinessState,
} from '../services/cloudBusinessState';

type GateState = 'checking' | 'ready' | 'setup' | 'conflict' | 'error';

/** Both languages are kept so the message follows a language switch on screen. */
type LocalizedText = { sw: string; en: string };

/** The gate renders before ShopProvider, so it reads the saved language itself. */
const useGateLanguage = () => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      return (localStorage.getItem('dukeflow_lang') as Language) || 'sw';
    } catch {
      return 'sw';
    }
  });
  const setLanguage = (next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem('dukeflow_lang', next);
    } catch {
      /* storage unavailable: keep the in-memory choice */
    }
  };
  const tt = (sw: string, en: string) => (language === 'sw' ? sw : en);
  return { language, setLanguage, tt };
};

const LanguageButton: React.FC<{ language: Language; onToggle: () => void }> = ({ language, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    title={language === 'sw' ? 'Badili lugha / Switch language' : 'Switch language / Badili lugha'}
    className="flex items-center gap-1 text-xs font-semibold px-2.5 h-9 rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
  >
    <Globe className="w-3.5 h-3.5" />
    <span className="uppercase">{language}</span>
  </button>
);

export const AuthGate: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { session, loading, configured } = useAuth();
  const { language, setLanguage, tt } = useGateLanguage();
  const [gateState, setGateState] = useState<GateState>('checking');
  const [deviceHasData, setDeviceHasData] = useState(false);
  const [remoteState, setRemoteState] = useState<BusinessState | null>(null);
  const [error, setError] = useState<LocalizedText | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryIndex, setRetryIndex] = useState(0);

  useEffect(() => {
    if (loading) return;
    if (!session) {
      setGateState('checking');
      return;
    }

    let active = true;
    setGateState('checking');
    setError(null);
    setDeviceHasData(hasSavedBusinessState());

    loadCloudBusinessState(session.user.id)
      .then(snapshot => {
        if (!active) return;
        const cloudState = snapshot?.state ?? null;
        const localDirty = localStorage.getItem('dukaflow_cloud_dirty') === 'true';
        if (cloudState && localDirty && hasSavedBusinessState()) {
          setRemoteState(cloudState);
          setGateState('conflict');
        } else if (cloudState) {
          writeLocalBusinessState(cloudState);
          localStorage.removeItem('dukaflow_cloud_dirty');
          setGateState('ready');
        } else {
          setGateState('setup');
        }
      })
      .catch(() => {
        if (!active) return;
        // Offline (or a failed request) with a copy on this device: keep working
        // from that copy. The next change marks the state dirty and re-syncs it
        // once the network is back, so the shop never blocks on a dead link.
        if (hasSavedBusinessState()) {
          setGateState('ready');
          return;
        }
        setError({
          sw: 'Imeshindikana kupakua biashara yako iliyohifadhiwa.',
          en: 'Could not load your saved business.',
        });
        setGateState('error');
      });

    return () => { active = false; };
  }, [session?.user.id, loading, retryIndex, language]);

  const startBusiness = async (importDevice: boolean) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const state = importDevice ? localStateToCloudSnapshot() : emptyBusinessState();
      await saveCloudBusinessState(session.user.id, state);
      writeLocalBusinessState(state);
      localStorage.removeItem('dukeflow_cloud_dirty');
      setGateState('ready');
    } catch {
      setError({
        sw: 'Imeshindikana kuhifadhi chaguo lako. Angalia mtandao kisha ujaribu tena.',
        en: 'Could not save your choice. Check your connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const chooseVersion = async (useCloud: boolean) => {
    if (!session || !remoteState) return;
    setBusy(true);
    setError(null);
    try {
      if (useCloud) {
        writeLocalBusinessState(remoteState);
        localStorage.removeItem('dukeflow_cloud_dirty');
      } else {
        await saveCloudBusinessState(session.user.id, localStateToCloudSnapshot());
        localStorage.removeItem('dukeflow_cloud_dirty');
      }
      setGateState('ready');
    } catch {
      setError({
        sw: 'Imeshindikana kuhifadhi mabadiliko. Angalia mtandao kisha ujaribu tena.',
        en: 'Could not save your changes. Check your connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!configured) {
    return (
      <MessageScreen
        title={tt('Kuingia hakuwezekani', 'Account sign-in unavailable')}
        message={tt(
          'Programu hii inahitaji usanidi kabla ya kuingia. Wasiliana na aliyeisakinisha.',
          'This app needs to be set up before you can sign in. Please contact the person who installed it.'
        )}
      />
    );
  }
  if (loading || (session && gateState === 'checking')) {
    return <LoadingScreen label={tt('Inakagua akaunti yako…', 'Checking your account…')} />;
  }
  if (!session) return <LoginScreen />;
  if (gateState === 'error') {
    return (
      <MessageScreen
        title={tt('Imeshindikana kupakua biashara yako', 'Couldn’t load your saved business')}
        message={tt(
          'Angalia muunganisho wa intaneti, kisha ujaribu tena.',
          'Check your internet connection, then try again.'
        )}
        action={tt('Jaribu tena', 'Try again')}
        onAction={() => setRetryIndex(value => value + 1)}
      />
    );
  }
  if (gateState === 'setup') {
    return (
      <div className="min-h-screen bg-[#f6f8f5] flex items-center justify-center p-4">
        <section className="w-full max-w-lg bg-white rounded-3xl border border-gray-100 shadow-lg p-6 sm:p-8">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4"><Cloud /></div>
          <p className="text-xs uppercase tracking-widest font-bold text-emerald-700">
            {tt('Usanidi wa mara ya kwanza', 'First-time setup')}
          </p>
          <h1 className="text-2xl font-extrabold text-gray-900 mt-1">
            {tt('Chagua data ya biashara yako', 'Choose your business data')}
          </h1>
          <p className="text-sm text-gray-600 mt-2">
            {tt(
              'Bado hakuna biashara iliyohifadhiwa kwa akaunti hii. Chagua jinsi ya kuanza.',
              'There’s no saved business for this account yet. Choose how you want to begin.'
            )}
          </p>
          {deviceHasData ? (
            <div className="grid gap-3 mt-6">
              <button disabled={busy} onClick={() => startBusiness(true)} className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold px-4 py-3 flex items-center justify-center gap-2">
                <ArrowRight className="w-4 h-4" />
                {tt('Ingiza data iliyohifadhiwa kwenye kifaa hiki', 'Import this device’s saved data')}
              </button>
              <button disabled={busy} onClick={() => startBusiness(false)} className="w-full rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-60 text-gray-700 font-semibold px-4 py-3">
                {tt('Anza na biashara tupu', 'Start with an empty business')}
              </button>
              <p className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3">
                {tt(
                  'Kuingiza kunakili kumbukumbu zilizohifadhiwa kwenye simu hii, ikiwemo data ya mfano iliyopo.',
                  'Import copies the records saved on this phone, including any demo records already stored there.'
                )}
              </p>
            </div>
          ) : (
            <button disabled={busy} onClick={() => startBusiness(false)} className="w-full mt-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold px-4 py-3">
              {tt('Unda biashara tupu', 'Create an empty business')}
            </button>
          )}
          {error && <p role="alert" className="text-sm text-red-600 mt-4">{tt(error.sw, error.en)}</p>}
        </section>
      </div>
    );
  }
  if (gateState === 'conflict') {
    return (
      <div className="min-h-screen bg-[#f6f8f5] flex items-center justify-center p-4">
        <section className="w-full max-w-lg bg-white rounded-3xl border border-gray-100 shadow-lg p-6 sm:p-8">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mb-4"><Cloud /></div>
          <h1 className="text-2xl font-extrabold text-gray-900">
            {tt('Chagua nakala ya hivi karibuni', 'Choose the latest copy')}
          </h1>
          <p className="text-sm text-gray-600 mt-2">
            {tt(
              'Kifaa hiki na akaunti yako vina mabadiliko tofauti yaliyohifadhiwa. Chagua toleo la kuweka.',
              'This device and your account have different saved changes. Choose which version to keep.'
            )}
          </p>
          <div className="grid gap-3 mt-6">
            <button disabled={busy} onClick={() => chooseVersion(false)} className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold px-4 py-3">
              {tt('Weka mabadiliko ya simu hii', 'Keep this phone’s changes')}
            </button>
            <button disabled={busy} onClick={() => chooseVersion(true)} className="w-full rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-60 text-gray-700 font-semibold px-4 py-3">
              {tt('Tumia nakala iliyohifadhiwa kwenye akaunti', 'Use the account’s saved copy')}
            </button>
          </div>
          {error && <p role="alert" className="text-sm text-red-600 mt-4">{tt(error.sw, error.en)}</p>}
        </section>
      </div>
    );
  }

  // Only reached once the account has a business, so every child (and any cloud
  // write it starts) runs against an existing row. Sign-out or a new session
  // sends the gate back to 'checking', which unmounts these children again.
  return <>{children}</>;
};

const LoginScreen: React.FC = () => {
  const { signIn, signUp, resendConfirmation } = useAuth();
  const { language, setLanguage, tt } = useGateLanguage();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState<LocalizedText | null>(null);
  const [error, setError] = useState<LocalizedText | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setError(null);
    setMessage(null);
    setNeedsConfirmation(false);
    setConfirmPassword('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    setError(null);
    setNeedsConfirmation(false);

    if (mode === 'signup' && password !== confirmPassword) {
      setError({ sw: 'Maneno ya siri hayafanani.', en: 'The passwords do not match.' });
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
      } else {
        const hasSession = await signUp(email.trim(), password);
        if (hasSession) {
          // Confirmation is off on this project, so the new account is already
          // signed in; the gate now offers first-time setup.
          setMessage(null);
        } else {
          setMessage({
            sw: 'Akaunti imeundwa. Fungua barua pepe yetu ukamilishe uthibitisho, kisha uingie.',
            en: 'Account created. Check your email to confirm it, then sign in.',
          });
          switchMode('login');
        }
      }
    } catch (err: any) {
      const raw = err?.message || '';
      if (/already registered|already exists|user already/i.test(raw)) {
        setError({
          sw: 'Barua pepe hii tayari ina akaunti. Ingia badala yake.',
          en: 'This email already has an account. Sign in instead.',
        });
        setMode('login');
      } else if (/email not confirmed|not confirmed|confirm your email/i.test(raw)) {
        setNeedsConfirmation(true);
        setError({
          sw: 'Barua pepe hii haijathibitishwa bado. Fungua kiungo tulichokutumia, kisha uingie.',
          en: 'This email hasn’t been confirmed yet. Open the confirmation link we emailed you, then sign in.',
        });
      } else if (/password/i.test(raw) && /(?=.*6|short|least)/i.test(raw)) {
        setError({
          sw: 'Neno la siri liwe na herufi 6 au zaidi.',
          en: 'Use a password with at least 6 characters.',
        });
      } else if (raw) {
        // Server text has one form only; show it as it is in both languages.
        setError({ sw: raw, en: raw });
      } else {
        setError({
          sw: 'Kuingia kumeshindikana. Angalia barua pepe na neno la siri.',
          en: 'Sign-in failed. Check your email and password.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim() || resending) return;
    setResending(true);
    setError(null);
    try {
      await resendConfirmation(email.trim());
      setMessage({
        sw: `Barua pepe ya uthibitisho imetumwa kwa ${email.trim()}. Fungua kiungo, kisha uingie.`,
        en: `Confirmation email sent to ${email.trim()}. Open the link, then sign in.`,
      });
    } catch (err: any) {
      const raw = err?.message || '';
      setError(raw ? { sw: raw, en: raw } : {
        sw: 'Imeshindikana kutuma barua pepe ya uthibitisho. Jaribu tena baada ya muda.',
        en: 'Could not resend the confirmation email. Try again shortly.',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#f6f8f5] flex items-center justify-center p-4">
      <section className="w-full max-w-md bg-white rounded-3xl border border-gray-100 shadow-lg p-6 sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <BrandLogo className="w-12 h-12 rounded-2xl mb-5" />
          <LanguageButton language={language} onToggle={() => setLanguage(language === 'sw' ? 'en' : 'sw')} />
        </div>
        <p className="text-xs uppercase tracking-widest font-bold text-emerald-700">
          DukaSmart · {tt('akaunti binafsi', 'private account')}
        </p>
        <h1 className="text-2xl font-extrabold text-gray-900 mt-1">
          {mode === 'login'
            ? tt('Ingia kwenye biashara yako', 'Sign in to your business')
            : tt('Unda akaunti yako', 'Create your account')}
        </h1>
        <p className="text-sm text-gray-600 mt-2">
          {mode === 'login'
            ? tt('Ingia ili kufikia kumbukumbu za biashara yako zilizohifadhiwa.', 'Sign in to access and keep your business records backed up.')
            : tt('Weka barua pepe na neno la siri kuanza. Ni bure.', 'Choose an email and password to start. It’s free.')}
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-semibold text-gray-700">
            {tt('Barua pepe', 'Email')}
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:border-emerald-600"
            />
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            {tt('Neno la siri', 'Password')}
            <input
              required
              type="password"
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:border-emerald-600"
            />
          </label>
          {mode === 'signup' && (
            <label className="block text-sm font-semibold text-gray-700">
              {tt('Rudia neno la siri', 'Repeat password')}
              <input
                required
                type="password"
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:border-emerald-600"
              />
            </label>
          )}
          {mode === 'signup' && (
            <p className="text-xs text-gray-500">
              {tt('Tumia herufi 6 au zaidi.', 'Use at least 6 characters.')}
            </p>
          )}
          {error && (
            <div>
              <p role="alert" className="text-sm text-red-600">{tt(error.sw, error.en)}</p>
              {needsConfirmation && (
                <button type="button" onClick={handleResend} disabled={resending || busy} className="mt-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 text-emerald-700 font-semibold px-4 py-2 text-sm">
                  {resending ? tt('Inatuma…', 'Sending…') : tt('Tuma tena barua pepe ya uthibitisho', 'Resend confirmation email')}
                </button>
              )}
            </div>
          )}
          {message && <p role="status" className="text-sm text-emerald-700 bg-emerald-50 rounded-xl p-3">{tt(message.sw, message.en)}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold px-4 py-3 flex items-center justify-center gap-2">
            {busy ? <LoaderCircle className="w-4 h-4 animate-spin" /> : mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            {mode === 'login' ? tt('Ingia', 'Sign in') : tt('Unda akaunti', 'Create account')}
          </button>
        </form>
        <button onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')} className="w-full mt-4 text-sm font-semibold text-emerald-700 hover:text-emerald-900">
          {mode === 'login'
            ? tt('Mgeni? Unda akaunti', 'New here? Create an account')
            : tt('Tayari una akaunti? Ingia', 'Already have an account? Sign in')}
        </button>
      </section>
    </main>
  );
};

const LoadingScreen: React.FC<{ label: string }> = ({ label }) => (
  <div className="min-h-screen flex items-center justify-center bg-[#f6f8f5] text-sm text-gray-600 gap-2">
    <LoaderCircle className="w-5 h-5 animate-spin text-emerald-700" />
    {label}
  </div>
);

const MessageScreen: React.FC<{ title: string; message: string; action?: string; onAction?: () => void }> = ({ title, message, action, onAction }) => (
  <div className="min-h-screen flex items-center justify-center bg-[#f6f8f5] p-4">
    <section className="w-full max-w-md bg-white rounded-3xl border border-gray-100 shadow-lg p-6">
      <h1 className="text-xl font-extrabold text-gray-900">{title}</h1>
      <p className="text-sm text-gray-600 mt-2">{message}</p>
      {action && onAction && <button onClick={onAction} className="mt-5 rounded-xl bg-emerald-700 text-white font-bold px-4 py-2.5">{action}</button>}
    </section>
  </div>
);

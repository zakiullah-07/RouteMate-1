import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Camera,
  Car,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  FileText,
  Lock,
  LogIn,
  ScanFace,
  ShieldCheck,
  Upload,
  User,
  UserPlus,
} from 'lucide-react';
import heroEntrance from '../assets/images/hero_routemate_entrance_1796758043051.jpg';
import bannerMotorway from '../assets/images/banner_motorway_intercity_1796758043457.jpg';
import { apiFetch, rememberRefreshToken, setSessionToken } from '../lib/api';
import { DriverAvatar, RouteMateLogo } from './BrandMark';
import { TermsModal } from './TermsModal';
import { FaceCaptureModal } from './FaceCaptureModal';
import { DemoAccountPreview, UserProfile, UserRole } from '../types/routemate';

export function SplashScreen({ onContinue }: { onContinue: () => void }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onContinue();
    }, 1500);
    return () => clearTimeout(timer);
  }, [onContinue]);

  return (
    <div className="relative min-h-screen bg-[#050A14] text-white overflow-hidden flex flex-col justify-between px-6 py-10 sm:py-14">
      <img
        src={heroEntrance}
        alt="Executive sedan on illuminated Pakistan expressway at twilight"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-30 scale-[1.03]"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#050A14] via-[#050A14]/75 to-[#050A14]/65" />

      <div className="relative z-10 flex items-center justify-between max-w-6xl mx-auto w-full">
        <RouteMateLogo theme="dark" />
        <span className="text-xs font-medium text-slate-300 tracking-wide">
          Pakistan Mobility Network
        </span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 max-w-2xl mx-auto text-center space-y-5 my-auto py-8"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#10B981]">
          Verified City &amp; Motorway Carpooling
        </p>
        <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.08] text-balance">
          Share Your Route. Save Your Time.
        </h1>
        <p className="text-sm sm:text-base text-slate-300 max-w-lg mx-auto leading-relaxed">
          4-document CNIC, License &amp; Face verified drivers, live trip PINs, and direct in-app
          chat across Pakistan.
        </p>

        {/* Clean loading progress bar */}
        <div className="max-w-xs mx-auto pt-2">
          <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: '0%' }}
              transition={{ duration: 1.35, ease: [0.16, 1, 0.3, 1] }}
              className="h-full bg-[#10B981] rounded-full"
            />
          </div>
        </div>
      </motion.div>

      <div className="relative z-10 w-full max-w-xs mx-auto">
        <button
          type="button"
          onClick={onContinue}
          className="w-full min-h-[48px] px-6 rounded-xl bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-950/50"
        >
          <span>Enter RouteMate</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

interface WelcomeAuthScreenProps {
  onSelectLogin: () => void;
  onSelectRegister: () => void;
}

export function WelcomeAuthScreen({
  onSelectLogin,
  onSelectRegister,
}: WelcomeAuthScreenProps) {
  return (
    <div className="min-h-screen bg-[#050A14] grid grid-cols-1 lg:grid-cols-12">
      {/* Left/Top Stage: Full-Bleed Architectural Mobility Showcase */}
      <div className="lg:col-span-7 relative min-h-[380px] lg:min-h-screen flex flex-col justify-between p-6 sm:p-10 lg:p-14 text-white overflow-hidden">
        <img
          src={heroEntrance}
          alt="Executive sedan cruising Islamabad Expressway at twilight"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050A14] via-[#050A14]/65 to-[#050A14]/45" />

        {/* Clean Single-Row Brand Header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <RouteMateLogo theme="dark" />
          <span className="text-xs font-medium text-slate-300 tracking-wide whitespace-nowrap">
            Islamabad · Rawalpindi · Lahore · Abbottabad
          </span>
        </div>

        {/* Dominant Editorial Proposition */}
        <div className="relative z-10 max-w-2xl space-y-5 py-8 lg:py-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#10B981]">
            Direct Peer-to-Peer Seat Sharing
          </p>
          <h1
            className="font-display font-extrabold tracking-tight leading-[1.06] text-balance"
            style={{ fontSize: 'clamp(2.25rem, 4vw, 3.65rem)' }}
          >
            City &amp; Motorway Rides. Without the Bus Adda.
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
            Travel daily university corridors or inter-city motorways in verified private cars. Set
            your pickup stop, track the car live on Google Maps, and unlock direct in-app chat
            the moment your seat confirms.
          </p>
        </div>

        {/* Bottom Unboxed Tabular Proof Strip */}
        <div className="relative z-10 grid grid-cols-3 gap-4 sm:gap-8 pt-6 border-t border-white/15 max-w-2xl">
          <div>
            <p className="font-mono text-lg sm:text-2xl font-bold text-white tabular-nums">
              PKR 220+
            </p>
            <p className="text-xs text-slate-300 mt-0.5">Direct within-city seats</p>
          </div>
          <div>
            <p className="font-mono text-lg sm:text-2xl font-bold text-[#10B981] tabular-nums">
              4-Doc KYC
            </p>
            <p className="text-xs text-slate-300 mt-0.5">CNIC, License, Card &amp; Face</p>
          </div>
          <div>
            <p className="font-mono text-lg sm:text-2xl font-bold text-white tabular-nums">
              4-Digit PIN
            </p>
            <p className="text-xs text-slate-300 mt-0.5">Pickup OTP &amp; SOS Shield</p>
          </div>
        </div>
      </div>

      {/* Right/Bottom Action Console */}
      <div className="lg:col-span-5 bg-white flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="hidden lg:flex items-center justify-between text-xs text-slate-500">
          <span>Commuter Access Portal</span>
          <span>15 · 1122 · 130 Safety Integrated</span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="my-auto space-y-7 max-w-md w-full mx-auto py-4"
        >
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#050A14] tracking-tight text-balance">
              Ready to ride or drive?
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Sign in with your +92 mobile number or register as a Passenger or Verified Driver.
            </p>
          </div>

          <div className="space-y-3.5">
            <button
              type="button"
              onClick={onSelectLogin}
              className="group w-full p-5 rounded-2xl border border-slate-200 hover:border-[#050A14] bg-white hover:bg-slate-50 transition-all text-left flex items-center justify-between gap-4 cursor-pointer min-h-[82px]"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#050A14] text-white flex items-center justify-center shrink-0">
                  <LogIn className="w-5 h-5 text-[#10B981]" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold text-[#050A14]">Sign In</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Use your +92 number &amp; password or instant preview account.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-[#050A14] group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>

            <button
              type="button"
              onClick={onSelectRegister}
              className="group w-full p-5 rounded-2xl bg-[#059669] hover:bg-[#047857] text-white transition-all text-left flex items-center justify-between gap-4 cursor-pointer shadow-lg shadow-emerald-900/15 min-h-[82px]"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold">Create Account</p>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    Book instantly as Passenger or submit 4-doc Driver KYC.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-white/80 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          </div>

          <div className="pt-5 border-t border-slate-100 grid grid-cols-2 gap-4 text-xs text-slate-600">
            <div>
              <p className="font-bold text-[#050A14]">Zero Middleman Fees</p>
              <p className="text-slate-500 mt-0.5">
                Direct cash, online transfer, or RouteMate Wallet.
              </p>
            </div>
            <div>
              <p className="font-bold text-[#050A14]">Mutual Privacy</p>
              <p className="text-slate-500 mt-0.5">
                Phone &amp; chat unlock only after seat confirmation.
              </p>
            </div>
          </div>
        </motion.div>

        <p className="text-[11px] text-slate-400 pt-4 border-t border-slate-100">
          Protected by 8-character password standards, Terms &amp; Conditions consent, and Admin KYC
          review.
        </p>
      </div>
    </div>
  );
}

interface LoginScreenProps {
  demoAccounts: DemoAccountPreview[];
  onLoginSuccess: (user: UserProfile) => void;
  onGoToRegister: () => void;
  onBackToWelcome: () => void;
}

export function LoginScreen({
  demoAccounts,
  onLoginSuccess,
  onGoToRegister,
  onBackToWelcome,
}: LoginScreenProps) {
  const [phoneDigits, setPhoneDigits] = useState('3125489210');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // Admin accounts sign in with a second step: a 6-digit authenticator-app code.
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const submitMfaCode = async () => {
    const code = mfaCode.replace(/\D/g, '');
    if (code.length !== 6) {
      setError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setLoading(true);
    try {
      const resp = await apiFetch('/api/auth/mfa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mfaToken, code }),
      });
      const data = (await resp.json()) as {
        user?: UserProfile;
        sessionToken?: string;
        refreshToken?: string;
        error?: string;
        code?: string;
      };
      if (!resp.ok || !data.user) {
        if (data.code === 'MFA_TOKEN_INVALID') {
          setMfaToken(null);
          setMfaCode('');
        }
        setError(data.error ?? 'Invalid code.');
        return;
      }
      if (data.sessionToken) setSessionToken(data.sessionToken);
      await rememberRefreshToken(data);
      onLoginSuccess(data.user);
    } catch {
      setError('Network error while verifying the code.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mfaToken) {
      await submitMfaCode();
      return;
    }

    const clean = phoneDigits.replace(/\D/g, '');
    if (clean.length < 10) {
      setError('Please enter a valid 10-digit +92 phone number (e.g. 300 1234567).');
      return;
    }
    if (password.length < 6) {
      setError('Enter your password.');
      return;
    }

    setLoading(true);
    try {
      const resp = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneDigits: clean, password }),
      });
      const data = (await resp.json()) as {
        user?: UserProfile;
        sessionToken?: string;
        refreshToken?: string;
        mfaRequired?: boolean;
        mfaToken?: string;
        error?: string;
      };
      if (resp.ok && data.mfaRequired && data.mfaToken) {
        setMfaToken(data.mfaToken);
        setMfaCode('');
        return;
      }
      if (!resp.ok || !data.user) {
        setError(data.error ?? 'Could not sign in.');
        return;
      }
      if (data.sessionToken) setSessionToken(data.sessionToken);
      await rememberRefreshToken(data);
      onLoginSuccess(data.user);
    } catch {
      setError('Network error while signing in.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoClick = async (accountId: string) => {
    setError('');
    setLoading(true);
    try {
      const resp = await apiFetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId }),
      });
      const data = (await resp.json()) as {
        user?: UserProfile;
        sessionToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.user) {
        setError(data.error ?? 'Could not sign in.');
        return;
      }
      if (data.sessionToken) setSessionToken(data.sessionToken);
      onLoginSuccess(data.user);
    } catch {
      setError('Network error while signing in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050A14] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand Showcase */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        className="lg:col-span-5 text-white p-6 sm:p-10 lg:p-12 flex flex-col justify-between relative overflow-hidden min-h-[280px]"
      >
        <img
          src={bannerMotorway}
          alt="Motorway carpooling corridor"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#050A14]/75 via-[#050A14]/80 to-[#050A14]" />

        <div className="relative z-10">
          <button
            type="button"
            onClick={onBackToWelcome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white mb-6 cursor-pointer min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Entrance</span>
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-balance">
            Welcome back to RouteMate
          </h1>
          <p className="mt-2.5 text-sm text-slate-300 leading-relaxed max-w-sm">
            Sign in with your +92 number and password to track trips, chat live, or offer seats.
          </p>
        </div>

        <div className="relative z-10 mt-8 pt-6 border-t border-white/15 space-y-3">
          <p className="text-xs font-semibold text-[#10B981]">Instant Demo Commuter Accounts</p>
          <div className="space-y-2.5">
            {demoAccounts.slice(0, 2).map((acc) => (
              <button
                key={acc.id}
                type="button"
                disabled={loading}
                onClick={() => handleDemoClick(acc.id)}
                className="w-full min-h-[58px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <DriverAvatar name={acc.full_name} avatarUrl={acc.avatar_url} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-white truncate">
                        {acc.full_name}
                      </span>
                      <BadgeCheck className="w-4 h-4 text-[#10B981] shrink-0" />
                    </div>
                    <p className="text-xs text-slate-300 truncate">
                      {acc.role === 'driver_and_passenger' ? 'Driver + Passenger' : 'Passenger'} ·{' '}
                      {acc.org_badge}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Right Login Form */}
      <div className="lg:col-span-7 bg-white p-6 sm:p-10 lg:p-16 flex flex-col justify-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.04 }}
          className="max-w-md w-full mx-auto"
        >
          <div className="mb-8">
            <RouteMateLogo className="mb-5" />
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#050A14]">
              Member Sign In
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Enter your Pakistan +92 mobile number and password
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-phone"
                className="block text-sm font-semibold text-[#050A14] mb-1.5"
              >
                Pakistan Mobile Number
              </label>
              <div className="flex items-stretch rounded-xl border border-slate-200 focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#059669]/15 overflow-hidden bg-white">
                <div className="px-3.5 bg-slate-50 border-r border-slate-200 flex items-center gap-1.5 font-mono text-sm font-semibold text-[#050A14] shrink-0">
                  <span>+92</span>
                </div>
                <input
                  id="login-phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="300 1234567"
                  value={phoneDigits}
                  onChange={(e) =>
                    setPhoneDigits(e.target.value.replace(/[^\d\s]/g, '').slice(0, 12))
                  }
                  className="w-full min-h-[48px] px-3.5 text-sm font-mono text-[#050A14] placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-[#050A14] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[48px] pl-10 pr-11 rounded-xl border border-slate-200 focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 text-sm text-[#050A14] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-[#050A14] cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mfaToken && (
              <div>
                <label
                  htmlFor="login-mfa"
                  className="block text-sm font-semibold text-[#050A14] mb-1.5"
                >
                  Authenticator code
                </label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-[#059669] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-mfa"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    placeholder="6-digit code"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-200 focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 text-sm font-mono tracking-widest text-[#050A14] focus:outline-none"
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Admin accounts need the code from your authenticator app.
                </p>
              </div>
            )}

            {error && (
              <p className="text-xs text-red-600 bg-red-50 px-3.5 py-2.5 rounded-xl font-medium">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#059669] hover:bg-[#047857] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              <span>{loading ? 'Signing in...' : mfaToken ? 'Verify code' : 'Sign In to RouteMate'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between gap-4 text-sm">
            <span className="text-slate-500">New to RouteMate?</span>
            <button
              type="button"
              onClick={onGoToRegister}
              className="font-semibold text-[#059669] hover:text-[#047857] transition-colors cursor-pointer min-h-[44px] px-2 flex items-center"
            >
              Create New Account
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

interface RegisterScreenProps {
  onRegisterSuccess: (user: UserProfile) => void;
  onGoToLogin: () => void;
  onBackToWelcome: () => void;
}

export function RegisterScreen({
  onRegisterSuccess,
  onGoToLogin,
  onBackToWelcome,
}: RegisterScreenProps) {
  const [role, setRole] = useState<UserRole>('passenger');
  const [fullName, setFullName] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [orgBadge, setOrgBadge] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [carModel, setCarModel] = useState('');
  const [carColor, setCarColor] = useState('');
  const [plateNumber, setPlateNumber] = useState('');

  // Mandatory 4-document Driver KYC
  const [cnicFile, setCnicFile] = useState<File | null>(null);
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [vehicleCardFile, setVehicleCardFile] = useState<File | null>(null);
  const [faceSelfieFile, setFaceSelfieFile] = useState<File | null>(null);
  const [faceSelfiePreview, setFaceSelfiePreview] = useState<string>('');
  const [showFaceModal, setShowFaceModal] = useState(false);

  // Mandatory Terms & Conditions
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const passwordRules = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: '1 Uppercase letter (A–Z)', met: /[A-Z]/.test(password) },
    { label: '1 Lowercase letter (a–z)', met: /[a-z]/.test(password) },
    { label: '1 Number (0–9)', met: /[0-9]/.test(password) },
    { label: '1 Symbol (!@#$%&*)', met: /[^A-Za-z0-9]/.test(password) },
  ];
  const isPasswordStrong = passwordRules.every((r) => r.met);

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read file'));
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!avatarUrl) {
      setError('Please upload your profile picture so members can recognize you.');
      return;
    }
    if (fullName.trim().length < 3) {
      setError('Please enter your full name (at least 3 characters).');
      return;
    }

    const cleanPhone = phoneDigits.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setError('Please enter a valid 10-digit mobile number after +92.');
      return;
    }

    if (!isPasswordStrong) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special symbol.'
      );
      return;
    }

    if (role === 'driver_and_passenger') {
      if (!carModel.trim() || !carColor.trim() || !plateNumber.trim()) {
        setError(
          'Driver + Passenger Mode requires full car details: Car Model, Car Color, and Number Plate.'
        );
        return;
      }
      if (!cnicFile || !licenseFile || !vehicleCardFile || !faceSelfieFile) {
        setError(
          'Driver security requires ALL 4 documents: CNIC, Driving License, Vehicle Registration Card, and Live Face Verification Selfie.'
        );
        return;
      }
    }

    if (!acceptedTerms) {
      setError(
        'You must read and check the RouteMate Terms & Conditions (including Zero-Liability policy) to proceed.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const resp = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phoneDigits: cleanPhone,
          password,
          avatar_url: avatarUrl,
          org_badge: orgBadge.trim() || undefined,
          apply_as_driver: role === 'driver_and_passenger',
          car_model: role === 'driver_and_passenger' ? carModel.trim() : undefined,
          car_color: role === 'driver_and_passenger' ? carColor.trim() : undefined,
          plate_number:
            role === 'driver_and_passenger' ? plateNumber.trim().toUpperCase() : undefined,
          accepted_terms: true,
        }),
      });
      const data = (await resp.json()) as {
        user?: UserProfile;
        sessionToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.user) {
        setError(data.error ?? 'Could not create account.');
        return;
      }
      if (data.sessionToken) setSessionToken(data.sessionToken);
      await rememberRefreshToken(data as { refreshToken?: string });

      let latestUser = data.user;

      if (
        role === 'driver_and_passenger' &&
        cnicFile &&
        licenseFile &&
        vehicleCardFile &&
        faceSelfieFile
      ) {
        const docsToUpload: {
          docKind: 'cnic' | 'license' | 'vehicle_card' | 'face_selfie';
          file: File;
        }[] = [
          { docKind: 'cnic', file: cnicFile },
          { docKind: 'license', file: licenseFile },
          { docKind: 'vehicle_card', file: vehicleCardFile },
          { docKind: 'face_selfie', file: faceSelfieFile },
        ];

        for (const item of docsToUpload) {
          const b64 = await fileToBase64(item.file);
          const upResp = await apiFetch('/api/documents/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              docKind: item.docKind,
              fileName: item.file.name,
              dataBase64: b64,
            }),
          });
          if (upResp.ok) {
            const upData = (await upResp.json()) as { user?: UserProfile };
            if (upData.user) latestUser = upData.user;
          }
        }
      }

      onRegisterSuccess(latestUser);
    } catch {
      setError('Network error while creating account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9]">
      {/* Clean Obsidian Header Strip */}
      <div className="bg-[#050A14] text-white border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToWelcome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <RouteMateLogo theme="dark" />
          <button
            type="button"
            onClick={onGoToLogin}
            className="text-xs sm:text-sm font-semibold text-[#10B981] hover:text-emerald-300 min-h-[40px] cursor-pointer whitespace-nowrap"
          >
            Sign In Instead
          </button>
        </div>
      </div>

      <div className="px-4 py-8 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-3xl mx-auto bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-10 shadow-sm"
        >
          <div className="pb-6 border-b border-slate-100">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#050A14] tracking-tight">
              Create Your RouteMate Account
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              High-trust registration for Pakistan&apos;s city &amp; inter-city commuters
            </p>
          </div>

          <form onSubmit={handleSubmit} className="pt-6 space-y-6">
            {/* 2 Clear Mode Options */}
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                1. Select Account Mode
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <button
                  type="button"
                  onClick={() => setRole('passenger')}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3.5 ${
                    role === 'passenger'
                      ? 'border-[#059669] bg-emerald-50/50 ring-2 ring-[#059669]/15'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      role === 'passenger'
                        ? 'bg-[#059669] text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <User className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-[#050A14]">Passenger Mode</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Find verified rides, reserve seats &amp; chat after confirmation.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('driver_and_passenger')}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3.5 ${
                    role === 'driver_and_passenger'
                      ? 'border-[#059669] bg-emerald-50/50 ring-2 ring-[#059669]/15'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      role === 'driver_and_passenger'
                        ? 'bg-[#050A14] text-[#10B981]'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Car className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-[#050A14]">
                      Driver + Passenger Mode
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Requires CNIC, License, Vehicle Card &amp; Live Face Verification.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Mandatory Profile Picture */}
            <div className="p-4 rounded-2xl bg-[#F4F6F9] border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Profile preview"
                    className="w-14 h-14 rounded-full object-cover border-2 border-[#059669]"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-slate-200 flex items-center justify-center text-slate-500 shrink-0">
                    <Camera className="w-6 h-6" />
                  </div>
                )}
                <div>
                  <p className="text-sm font-semibold text-[#050A14]">
                    Profile Picture <span className="text-red-500">*</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Required for every RouteMate member for mutual safety.
                  </p>
                </div>
              </div>
              <label className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 hover:border-[#059669] text-xs font-semibold text-[#050A14] flex items-center justify-center gap-2 cursor-pointer shrink-0">
                <Upload className="w-4 h-4 text-[#059669]" />
                <span>{avatarUrl ? 'Change Photo' : 'Upload Photo'}</span>
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="sr-only" />
              </label>
            </div>

            {/* Core Identity Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-semibold text-[#050A14] mb-1.5">
                  Full Name (as on CNIC) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-name"
                    type="text"
                    placeholder="e.g. Hamza Abbasi"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-200 focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 text-sm text-[#050A14] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#050A14] mb-1.5">
                  Mobile Number (SMS &amp; Call) <span className="text-red-500">*</span>
                </label>
                <div className="flex items-stretch rounded-xl border border-slate-200 focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#059669]/15 overflow-hidden">
                  <span className="px-3.5 bg-slate-50 border-r border-slate-200 flex items-center font-mono text-sm font-semibold text-[#050A14]">
                    +92
                  </span>
                  <input
                    id="reg-phone"
                    type="tel"
                    inputMode="numeric"
                    placeholder="300 1234567"
                    value={phoneDigits}
                    onChange={(e) =>
                      setPhoneDigits(e.target.value.replace(/[^\d\s]/g, '').slice(0, 12))
                    }
                    className="w-full min-h-[48px] px-3 text-sm font-mono text-[#050A14] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Strong 8+ Char Password Policy + Org ID */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-2.5">
                <label htmlFor="reg-pass" className="block text-xs font-semibold text-[#050A14]">
                  Create Strong Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-pass"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Min 8 chars: Aa1!..."
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full min-h-[48px] pl-10 pr-11 rounded-xl border border-slate-200 focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 text-sm text-[#050A14] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Show or hide password"
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-[#050A14] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1 pt-0.5 text-[11px]">
                  {passwordRules.map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 ${
                        rule.met ? 'text-[#059669] font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {rule.met ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                      )}
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="reg-org" className="block text-xs font-semibold text-[#050A14] mb-2.5">
                  University / Company ID <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-[#059669] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-org"
                    type="text"
                    placeholder="e.g. NUTECH-CS or PTCL-HQ"
                    value={orgBadge}
                    onChange={(e) => setOrgBadge(e.target.value)}
                    className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-200 focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 text-sm text-[#050A14] focus:outline-none"
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
                  Adding your university or office affiliation builds extra trust with daily carpool
                  commuters.
                </p>
              </div>
            </div>

            {/* Driver + Passenger Mode Mandatory High-Security KYC */}
            <AnimatePresence>
              {role === 'driver_and_passenger' && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="pt-5 border-t border-slate-200 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#050A14]">
                        Driver Security &amp; 4-Document KYC Verification
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Mandatory vehicle details, CNIC, License, Vehicle Card &amp; Live Face Selfie
                        (stored privately for Admin approval).
                      </p>
                    </div>
                  </div>

                  {/* Vehicle Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label
                        htmlFor="car-model"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Car Model &amp; Variant *
                      </label>
                      <input
                        id="car-model"
                        type="text"
                        placeholder="Honda City 1.5 Aspire"
                        value={carModel}
                        onChange={(e) => setCarModel(e.target.value)}
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#050A14] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="car-color"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Car Color *
                      </label>
                      <input
                        id="car-color"
                        type="text"
                        placeholder="Lunar Silver"
                        value={carColor}
                        onChange={(e) => setCarColor(e.target.value)}
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-[#059669] text-sm text-[#050A14] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="plate-num"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Number Plate *
                      </label>
                      <input
                        id="plate-num"
                        type="text"
                        placeholder="ICT-4821"
                        value={plateNumber}
                        onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 focus:border-[#059669] font-mono text-sm uppercase text-[#050A14] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* All 4 Mandatory KYC Uploads */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="min-h-[78px] p-3.5 rounded-2xl border border-dashed border-slate-300 hover:border-[#059669] bg-slate-50/70 flex items-center gap-3 cursor-pointer transition-colors">
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                        {cnicFile ? (
                          <CheckCircle2 className="w-5 h-5 text-[#059669]" />
                        ) : (
                          <Upload className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#050A14] truncate">
                          {cnicFile ? cnicFile.name : '1. NADRA CNIC Photo *'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {cnicFile ? 'Ready for private upload' : 'Front/Back · JPG, PNG, or PDF'}
                        </p>
                      </div>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.pdf"
                        className="sr-only"
                        onChange={(e) => setCnicFile(e.target.files?.[0] ?? null)}
                      />
                    </label>

                    <label className="min-h-[78px] p-3.5 rounded-2xl border border-dashed border-slate-300 hover:border-[#059669] bg-slate-50/70 flex items-center gap-3 cursor-pointer transition-colors">
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                        {licenseFile ? (
                          <CheckCircle2 className="w-5 h-5 text-[#059669]" />
                        ) : (
                          <FileText className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#050A14] truncate">
                          {licenseFile ? licenseFile.name : '2. Driving License Photo *'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {licenseFile ? 'Ready for private upload' : 'Valid ITP / Provincial License'}
                        </p>
                      </div>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.pdf"
                        className="sr-only"
                        onChange={(e) => setLicenseFile(e.target.files?.[0] ?? null)}
                      />
                    </label>

                    <label className="min-h-[78px] p-3.5 rounded-2xl border border-dashed border-slate-300 hover:border-[#059669] bg-slate-50/70 flex items-center gap-3 cursor-pointer transition-colors">
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                        {vehicleCardFile ? (
                          <CheckCircle2 className="w-5 h-5 text-[#059669]" />
                        ) : (
                          <Car className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#050A14] truncate">
                          {vehicleCardFile
                            ? vehicleCardFile.name
                            : '3. Vehicle Card (Gari ka Card) *'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {vehicleCardFile
                            ? 'Ready for private upload'
                            : 'Excise Smart Card / Reg Book'}
                        </p>
                      </div>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.pdf"
                        className="sr-only"
                        onChange={(e) => setVehicleCardFile(e.target.files?.[0] ?? null)}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setShowFaceModal(true)}
                      className="min-h-[78px] p-3.5 rounded-2xl border border-dashed border-slate-300 hover:border-[#059669] bg-slate-50/70 flex items-center gap-3 cursor-pointer transition-colors text-left"
                    >
                      {faceSelfiePreview ? (
                        <img
                          src={faceSelfiePreview}
                          alt="Face verification"
                          className="w-10 h-10 rounded-xl object-cover border border-[#059669] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[#050A14] text-[#10B981] flex items-center justify-center shrink-0">
                          <ScanFace className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#050A14] truncate">
                          {faceSelfieFile
                            ? 'Face Selfie Captured'
                            : '4. Live Face Verification *'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {faceSelfieFile
                            ? 'Tap to retake verification photo'
                            : 'Tap to verify face via camera'}
                        </p>
                      </div>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Mandatory Terms & Conditions Checkbox */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#059669] focus:ring-[#059669] cursor-pointer shrink-0"
                />
                <span className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  I have read and accept the{' '}
                  <button
                    type="button"
                    onClick={() => setShowTermsModal(true)}
                    className="font-bold text-[#059669] hover:underline cursor-pointer"
                  >
                    RouteMate Terms &amp; Conditions (Passenger, Driver &amp; Zero-Liability Policy)
                  </button>
                  . I acknowledge RouteMate is a peer-to-peer coordination platform and bears{' '}
                  <strong>no responsibility or liability for any loss, theft, damage, or incident</strong>{' '}
                  during a ride.
                </span>
              </label>
            </div>

            {error && (
              <p className="text-xs text-red-600 bg-red-50 px-3.5 py-2.5 rounded-xl font-medium">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#050A14] hover:bg-slate-800 disabled:opacity-60 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <span>{submitting ? 'Creating Verified Account...' : 'Create RouteMate Account'}</span>
              <ArrowRight className="w-4 h-4 text-[#10B981]" />
            </button>
          </form>
        </motion.div>
      </div>

      <AnimatePresence>
        {showTermsModal && (
          <TermsModal
            onClose={() => setShowTermsModal(false)}
            alreadyAccepted={acceptedTerms}
            onAccept={() => setAcceptedTerms(true)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showFaceModal && (
          <FaceCaptureModal
            onClose={() => setShowFaceModal(false)}
            onCaptureComplete={(file, previewUrl) => {
              setFaceSelfieFile(file);
              setFaceSelfiePreview(previewUrl);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

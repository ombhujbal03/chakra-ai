import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  User,
  Satellite,
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Globe,
  UserPlus,
  KeyRound,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { UserRole, UserSession, ROLE_CONFIG } from '../types/auth';
import { chakraApi } from '../services/chakraApi';

interface LoginPageProps {
  onLoginSuccess: (session: UserSession) => void;
}

const DEMO_CREDENTIALS: Record<UserRole, { email: string; pass: string; name: string }> = {
  IMD_SCIENTIST: {
    email: 'dr.pattanaik@imd.gov.in',
    pass: 'Imd@2026#Rsmc',
    name: 'Dr. D. R. Pattanaik'
  },
  NDRF_COMMANDER: {
    email: 'commander.odisha@ndrf.gov.in',
    pass: 'Ndrf@2026#Cmd',
    name: 'NDRF / SDMA Commander'
  }
};

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [selectedRole, setSelectedRole] = useState<UserRole>('IMD_SCIENTIST');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRoleSwitch = (role: UserRole) => {
    setSelectedRole(role);
    setErrorMessage(null);
    if (authMode === 'login' && email) {
      const demo = DEMO_CREDENTIALS[role];
      setEmail(demo.email);
      setPassword(demo.pass);
    }
  };

  const handleFillDemo = () => {
    const demo = DEMO_CREDENTIALS[selectedRole];
    setAuthMode('login');
    setEmail(demo.email);
    setPassword(demo.pass);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Enter a valid official or registered email address.');
      return;
    }

    if (!password) {
      setErrorMessage('Password is required.');
      return;
    }

    if (authMode === 'register') {
      if (fullName.trim().length < 2) {
        setErrorMessage('Enter your full name (minimum 2 characters).');
        return;
      }
      if (password.length < 8) {
        setErrorMessage('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const result =
        authMode === 'register'
          ? await chakraApi.register({
              email: trimmedEmail,
              full_name: fullName.trim(),
              password,
              role: selectedRole
            })
          : await chakraApi.login({
              email: trimmedEmail,
              password,
              role: selectedRole
            });

      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }

      const { user, token, expires_at_utc } = result.data;
      const role = user.role as UserRole;
      onLoginSuccess({
        isLoggedIn: true,
        userId: user.id,
        email: user.email,
        role,
        userName: user.full_name,
        agencyLabel: ROLE_CONFIG[role].agency,
        badgeLabel: ROLE_CONFIG[role].label,
        token,
        expiresAtUtc: expires_at_utc
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Subtle Arctic Grid Texture */}
      <div className="absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:24px_24px] opacity-50 pointer-events-none" />

      {/* Main Login Card */}
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08)] z-10 overflow-hidden my-6">
        {/* Institutional Header Strip */}
        <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex items-center justify-center">
              <Satellite className="w-5 h-5 text-[#0284C7]" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Government of India
              </p>
              <h2 className="text-sm font-extrabold text-slate-900 tracking-tight">
                Ministry of Earth Sciences · IMD
              </h2>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md text-[10px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
            PBKDF2 + SQLITE
          </span>
        </div>

        {/* Card Body */}
        <div className="p-6 space-y-5">
          <div>
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-black text-slate-900 tracking-tight">
                CHAKRA-AI Operations Portal
              </h1>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                v3.0
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Authenticated Multi-Hazard Tropical Cyclone Intelligence &amp; Early Warning DSS
            </p>
          </div>

          {/* Auth Mode Switcher: Sign In vs Create Account */}
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setErrorMessage(null);
              }}
              className={`py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                authMode === 'login'
                  ? 'bg-white text-[#0284C7] shadow-xs border border-[#BAE6FD]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setErrorMessage(null);
              }}
              className={`py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                authMode === 'register'
                  ? 'bg-white text-[#0284C7] shadow-xs border border-[#BAE6FD]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Create Account</span>
            </button>
          </div>

          {/* Access Node / Role Selector Tab */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Operational Access Authority
              </label>
              {authMode === 'login' && (
                <button
                  type="button"
                  onClick={handleFillDemo}
                  className="text-[11px] font-mono font-semibold text-[#0284C7] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Use Demo Credentials</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => handleRoleSwitch('IMD_SCIENTIST')}
                className={`py-2 px-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  selectedRole === 'IMD_SCIENTIST'
                    ? 'bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>IMD Scientist</span>
              </button>
              <button
                type="button"
                onClick={() => handleRoleSwitch('NDRF_COMMANDER')}
                className={`py-2 px-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  selectedRole === 'NDRF_COMMANDER'
                    ? 'bg-amber-50 text-amber-700 border border-amber-200 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>NDRF / SDMA</span>
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {authMode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Operator Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. A. K. Mohanty"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Official User ID / Email
              </label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={DEMO_CREDENTIALS[selectedRole].email}
                  className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Security Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  className="w-full pl-9 pr-10 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authMode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-2.5 bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold tracking-wide flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <span>
                    {authMode === 'register'
                      ? 'Register & Enter Console'
                      : 'Sign In to Operational Console'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Security Notice Footer */}
        <div className="bg-slate-50 px-6 py-3.5 border-t border-slate-200 text-center">
          <p className="text-[10px] text-slate-500 leading-relaxed font-mono">
            Self-Hosted PBKDF2-SHA256 Password Verification · SQLite Session Tokens · Cryptographic Auth Audit Log
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;

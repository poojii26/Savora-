import { useEffect, useState } from 'react';
import { KeyRound, Lock, LogOut, ShieldCheck, UserPlus } from 'lucide-react';
import { api } from '../api.ts';
import type { AccountRole, AuthUser, Kitchen, RoleHint } from '../types.ts';

interface RoleLoginPanelProps {
  initialRole?: AccountRole;
  requiredRoles?: AccountRole[];
  title?: string;
  subtitle?: string;
  currentUser: AuthUser | null;
  kitchens: Kitchen[];
  onAuthenticated: () => Promise<void>;
  onLogout?: () => Promise<void>;
  onClose?: () => void;
}

const ROLE_META: Record<AccountRole, { label: string; description: string }> = {
  customer: {
    label: 'Customer',
    description: 'Track Bengaluru deliveries, 4-digit handover PINs, cancellations, and ratings.',
  },
  kitchen_staff: {
    label: 'Kitchen Staff',
    description: 'Manage live prep tickets, allergy watch alerts, kitchen capacity, and menu studio.',
  },
  admin: {
    label: 'Admin',
    description: 'Platform oversight, partner restaurant onboarding, accounts, and revenue metrics.',
  },
};

export function RoleLoginPanel({
  initialRole = 'customer',
  requiredRoles,
  title,
  subtitle,
  currentUser,
  kitchens,
  onAuthenticated,
  onLogout,
  onClose,
}: RoleLoginPanelProps) {
  const [selectedRole, setSelectedRole] = useState<AccountRole>(initialRole);
  const [mode, setMode] = useState<'login' | 'claim' | 'register'>('login');
  const [rolesList, setRolesList] = useState<RoleHint[]>([]);
  const [loadingHints, setLoadingHints] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [regKitchenName, setRegKitchenName] = useState(kitchens[0]?.name ?? '');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSelectedRole(initialRole);
  }, [initialRole]);

  useEffect(() => {
    let active = true;
    api
      .getRolesSummary()
      .then((res) => {
        if (!active) return;
        setRolesList(res.roles);
      })
      .catch(() => {
        if (!active) return;
        setRolesList([]);
      })
      .finally(() => {
        if (active) setLoadingHints(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const roleAccounts = rolesList.filter((r) => r.role === selectedRole);

  useEffect(() => {
    if (mode === 'register') return;
    const first = roleAccounts[0];
    if (first) {
      setEmail(first.email);
      setMode(first.needsPasswordSetup ? 'claim' : 'login');
    } else {
      setEmail('');
      setMode('login');
    }
    setPassword('');
    setErrorMsg(null);
  }, [selectedRole, rolesList]);

  const handleSelectAccountHint = (hint: RoleHint) => {
    setEmail(hint.email);
    setMode(hint.needsPasswordSetup ? 'claim' : 'login');
    setPassword('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        await api.register({
          fullName,
          email,
          phone,
          role: selectedRole === 'kitchen_staff' ? 'kitchen_staff' : 'customer',
          assignedKitchenName: selectedRole === 'kitchen_staff' ? regKitchenName : null,
          password,
        });
      } else if (mode === 'claim') {
        await api.claimPassword({ email, password });
      } else {
        await api.login({ email, password });
      }
      await onAuthenticated();
      if (onClose) onClose();
    } catch (err) {
      const typed = err as Error & { needsPasswordSetup?: boolean };
      if (typed.needsPasswordSetup) {
        setMode('claim');
      }
      setErrorMsg(typed.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const wrongRoleSignedIn =
    currentUser && requiredRoles && !requiredRoles.includes(currentUser.role);

  const switchAuthAction = (nextAction: 'signin' | 'register') => {
    setErrorMsg(null);
    setPassword('');
    if (nextAction === 'register') {
      if (selectedRole === 'admin') {
        setSelectedRole('customer');
      }
      setEmail('');
      setMode('register');
    } else {
      const first = roleAccounts[0];
      if (first) {
        setEmail(first.email);
        setMode(first.needsPasswordSetup ? 'claim' : 'login');
      } else {
        setEmail('');
        setMode('login');
      }
    }
  };

  return (
    <div className="max-w-xl mx-auto bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden shadow-sm">
      <div className="p-6 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] space-y-2">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C84B16] dark:text-[#E96832]">
            <Lock className="w-3.5 h-3.5" />
            <span>Account Login &amp; Registration</span>
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC] cursor-pointer"
            >
              Close
            </button>
          )}
        </div>
        <h2 className="font-display text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
          {title || 'Login & Registration'}
        </h2>
        <p className="text-xs text-[#52524E] dark:text-[#A4A29A] leading-relaxed">
          {subtitle || ROLE_META[selectedRole].description}
        </p>
      </div>

      {wrongRoleSignedIn && currentUser && (
        <div className="px-6 py-3.5 bg-[#FFFBEB] dark:bg-[#292111] border-b border-[#FDE68A] dark:border-[#574217] flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E] dark:text-[#FCD34D]">
          <span>
            Currently signed in as <strong>{currentUser.fullName}</strong> (
            {ROLE_META[currentUser.role].label}). Sign in with a permitted role below.
          </span>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#151513] border border-[#FDE68A] dark:border-[#574217] rounded font-medium cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      )}

      <div className="p-6 space-y-5">
        {/* Top Action Toggle under single Login & Registration heading */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F0EEE8] dark:bg-[#191816] rounded-lg border border-[#E4E2DA] dark:border-[#272623]">
          <button
            type="button"
            onClick={() => switchAuthAction('signin')}
            className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode !== 'register'
                ? 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] font-semibold'
                : 'text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
            }`}
          >
            Login (Existing Account)
          </button>
          <button
            type="button"
            onClick={() => switchAuthAction('register')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#C84B16] dark:bg-[#E96832] text-white font-semibold'
                : 'text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Register New Account</span>
          </button>
        </div>

        {/* 3 Role Selector Tabs */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-[#61605A] dark:text-[#A4A29A]">
            Select Role
          </span>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EAE8E1] dark:bg-[#1C1B19] rounded-lg">
            {(['customer', 'kitchen_staff', 'admin'] as AccountRole[]).map((role) => {
              const disabledForReg = mode === 'register' && role === 'admin';
              return (
                <button
                  key={role}
                  type="button"
                  disabled={disabledForReg}
                  onClick={() => setSelectedRole(role)}
                  className={`py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                    disabledForReg
                      ? 'text-[#9B9991] dark:text-[#55534D] cursor-not-allowed'
                      : selectedRole === role
                      ? 'bg-white dark:bg-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] shadow-sm font-semibold cursor-pointer'
                      : 'text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC] cursor-pointer'
                  }`}
                >
                  {ROLE_META[role].label}
                </button>
              );
            })}
          </div>
          {mode === 'register' && (
            <p className="text-[11px] text-[#61605A] dark:text-[#A4A29A]">
              New self-registration is supported for Customer and Kitchen Staff accounts.
            </p>
          )}
        </div>

        {/* Account Quick Selector (No hardcoded passwords — password claimed/verified server-side) */}
        {mode !== 'register' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#52524E] dark:text-[#A4A29A]">
                Registered {ROLE_META[selectedRole].label} Accounts
              </span>
            </div>

            {loadingHints ? (
              <div className="h-10 rounded-lg bg-[#F6F5F0] dark:bg-[#1E1D1B] animate-pulse" />
            ) : roleAccounts.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {roleAccounts.map((acc) => {
                  const active = email.toLowerCase() === acc.email.toLowerCase();
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => handleSelectAccountHint(acc)}
                      className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FAF9F5] dark:bg-[#1E1D1B] border-[#C84B16] dark:border-[#E96832]'
                          : 'bg-white dark:bg-[#151513] border-[#E4E2DA] dark:border-[#272623] hover:border-[#141412] dark:hover:border-[#F3F2EC]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#141412] dark:text-[#F3F2EC] truncate">
                        {acc.fullName}
                      </p>
                      <p className="text-[11px] font-mono text-[#61605A] dark:text-[#A4A29A] truncate">
                        {acc.email}
                      </p>
                      <p className="text-[11px] mt-0.5 text-[#52524E] dark:text-[#B8B6AE] truncate">
                        {acc.assignedKitchenName ? `${acc.assignedKitchenName} · ` : ''}
                        {acc.needsPasswordSetup ? 'First-time password setup' : 'Password active'}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-md border border-[#FCA5A5] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2B1515] text-xs text-[#991B1B] dark:text-[#FECACA]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                  Create {ROLE_META[selectedRole].label} Account
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52524E] dark:text-[#A4A29A] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rohan Deshpande"
                    className="w-full px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52524E] dark:text-[#A4A29A] mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98450 00000"
                    className="w-full px-3 py-2 text-xs font-mono bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                  />
                </div>
              </div>
              {selectedRole === 'kitchen_staff' && kitchens.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#52524E] dark:text-[#A4A29A] mb-1">
                    Assigned Partner Kitchen
                  </label>
                  <select
                    value={regKitchenName}
                    onChange={(e) => setRegKitchenName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                  >
                    {kitchens.map((k) => (
                      <option key={k.id} value={k.name}>
                        {k.name} ({k.locality})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#52524E] dark:text-[#A4A29A] mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                const nextEmail = e.target.value;
                setEmail(nextEmail);
                const match = rolesList.find(
                  (r) => r.email.toLowerCase() === nextEmail.trim().toLowerCase()
                );
                if (mode !== 'register' && match) {
                  setMode(match.needsPasswordSetup ? 'claim' : 'login');
                }
              }}
              placeholder="name@savorafdms.in"
              className="w-full px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-[#52524E] dark:text-[#A4A29A]">
                {mode === 'claim' ? 'Create Account Password (min 6 chars)' : 'Password'}
              </label>
              {mode === 'claim' ? (
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-[11px] text-[#61605A] dark:text-[#A4A29A] hover:underline cursor-pointer"
                >
                  Already have a password?
                </button>
              ) : null}
            </div>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === 'claim'
                  ? 'Choose a password to activate this account'
                  : 'Enter your password'
              }
              className="w-full px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
            />
          </div>

          {mode === 'claim' && (
            <p className="text-[11px] text-[#61605A] dark:text-[#A4A29A] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
              <span>
                First-time sign in securely hashes and stores your chosen password on the server.
              </span>
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {busy
                ? 'Authenticating...'
                : mode === 'register'
                ? `Create ${ROLE_META[selectedRole].label} Account`
                : mode === 'claim'
                ? 'Set Password & Sign In'
                : `Sign In as ${ROLE_META[selectedRole].label}`}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

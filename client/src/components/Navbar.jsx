import { Check, Copy, LogOut, ShieldCheck, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getId, ROLE_BADGE_STYLES } from '../lib/format';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleCopyId = async () => {
    const id = getId(user);
    if (!id) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(id);
      } else {
        const temp = document.createElement('textarea');
        temp.value = id;
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          to={user ? '/groups' : '/login'}
          className="flex items-center gap-2.5 text-slate-900 hover:text-indigo-700 transition-colors"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Wallet className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight sm:text-base">
              Group Expense Splitter
            </div>
            <div className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Section 223 · Group LG-3
            </div>
          </div>
        </Link>

        {user && (
          <div className="flex items-center gap-2 sm:gap-3">
            {user.role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'border-purple-300 bg-purple-100 text-purple-800'
                      : 'border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100'
                  }`
                }
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Admin Panel</span>
              </NavLink>
            )}

            <div className="hidden text-right sm:block">
              <div className="text-sm font-semibold text-slate-800">{user.name}</div>
              <div className="text-xs text-slate-500">{user.email}</div>
            </div>

            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                ROLE_BADGE_STYLES[user.role] || 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {user.role}
            </span>

            <button
              type="button"
              onClick={handleCopyId}
              title={`Copy User ID: ${getId(user)}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Copy ID</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

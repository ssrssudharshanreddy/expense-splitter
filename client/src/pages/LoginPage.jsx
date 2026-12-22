import { Loader2, LogIn } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Alert from '../components/Alert';
import { useAuth } from '../context/AuthContext';
import { extractApiError, isAccountSuspendedError } from '../lib/api';

export default function LoginPage() {
  const { user, login, suspendedMessage, clearSuspendedMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (user) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/groups'} replace />;
  }

  const from = location.state?.from?.pathname;
  const registeredMessage = location.state?.registeredEmail
    ? `Account created for ${location.state.registeredEmail}. Please sign in.`
    : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    clearSuspendedMessage();
    setSubmitting(true);
    try {
      const signedInUser = await login(email.trim(), password);
      const target = from || (signedInUser?.role === 'admin' ? '/admin' : '/groups');
      navigate(target, { replace: true });
    } catch (err) {
      if (isAccountSuspendedError(err)) {
        setError({
          message: 'Your account has been suspended by an administrator.',
          details: [],
        });
      } else {
        setError(extractApiError(err, 'Login failed'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto mt-8 max-w-md">
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">
            Access your groups, shared expenses, and settlements.
          </p>
        </div>

        {registeredMessage && <Alert variant="success" message={registeredMessage} />}
        {!error && suspendedMessage && <Alert variant="error" message={suspendedMessage} />}
        {error && <Alert variant="error" message={error.message} details={error.details} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="dinesh@expense-splitter.dev"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
            Sign in
          </button>
        </form>

        <p className="text-center text-sm text-slate-600">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="font-semibold text-indigo-600 hover:text-indigo-700">
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}

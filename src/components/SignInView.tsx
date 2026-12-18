import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Building2, Clock, FileCheck2, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

export function SignInView() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg.replace(/^Firebase:\s*/i, ''));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50 dark:bg-slate-950">
      {/* Left Auth Column */}
      <div className="lg:col-span-6 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-20 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center font-display font-bold text-sm">
            D
          </div>
          <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            DentOps CRM
          </span>
        </div>

        <div className="max-w-md w-full my-16">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight [text-wrap:balance]">
            One workspace for your dental billing office
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Manage employee profiles, daily attendance and payroll alongside dental practices, insurance verifications, claims, AR aging, and EOB payment posting.
          </p>

          <div className="mt-8 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-6">
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Daily shift attendance, late tracking, leave approvals, and monthly payroll.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <FileCheck2 className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Insurance eligibility sheets, CDT claims, denial appeals, and AR buckets.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Role-verified access with isolated employee salary and contact records.
              </p>
            </div>
          </div>

          <div className="mt-8">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.48-1.66 4.35-5.51 4.35-3.32 0-6.02-2.75-6.02-6.18s2.7-6.18 6.02-6.18c1.89 0 3.15.81 3.87 1.5l2.64-2.55C17 3.22 14.81 2.25 12.17 2.25 6.83 2.25 2.5 6.58 2.5 12s4.33 9.75 9.67 9.75c5.58 0 9.28-3.92 9.28-9.45 0-.64-.07-1.12-.1-1.2Z"
                />
              </svg>
              {loading ? 'Signing in...' : 'Sign in with Google'}
            </button>

            {error && (
              <p className="mt-3 text-xs text-rose-600 dark:text-rose-400" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-400 dark:text-slate-500">
          DentOps CRM · Internal Office Operations &amp; Dental Revenue Cycle
        </p>
      </div>

      {/* Right Visual Column */}
      <div className="hidden lg:block lg:col-span-6 relative overflow-hidden bg-slate-200 dark:bg-slate-950">
        {!imgFailed ? (
          <img
            src="/src/assets/images/crm_office_hero_1797617005490.jpg"
            alt="Modern sunlit healthcare operations office"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-teal-950 text-white p-12">
            <Building2 className="w-12 h-12 text-teal-400 mb-4" />
            <p className="font-display text-xl font-semibold">DentOps CRM</p>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="font-display text-2xl font-semibold tracking-tight leading-snug max-w-md [text-wrap:balance]">
            Keep HR, shift attendance, and insurance billing aligned on every shift.
          </p>
          <p className="mt-2 text-sm text-slate-200/90 max-w-md">
            Built for RCM teams running OpenDental, Dentrix, Eaglesoft, and Curve practices.
          </p>
        </div>
      </div>
    </div>
  );
}

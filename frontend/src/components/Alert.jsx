import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

const STYLES = {
  error: { box: 'border-red-200 bg-red-50 text-red-700', Icon: AlertCircle },
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', Icon: CheckCircle2 },
  info: { box: 'border-indigo-200 bg-indigo-50 text-indigo-800', Icon: Info },
};

export default function Alert({ variant = 'error', message, details = [] }) {
  if (!message) return null;
  const { box, Icon } = STYLES[variant] || STYLES.error;

  return (
    <div className={`rounded-xl border px-3.5 py-2.5 text-sm ${box}`}>
      <div className="flex items-start gap-2 font-medium">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {details.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-xs">
          {details.map((d, i) => (
            <li key={i}>
              {d.field ? `${d.field}: ` : ''}
              {d.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

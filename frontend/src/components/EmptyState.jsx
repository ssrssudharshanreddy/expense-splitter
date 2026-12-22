import { Loader2 } from 'lucide-react';

export default function EmptyState({ loading = false, icon: Icon, title, description }) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-14 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        <span>{title || 'Loading...'}</span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
      {Icon && <Icon className="mx-auto h-9 w-9 text-slate-400" />}
      <h3 className="mt-2.5 text-sm font-semibold text-slate-800">{title}</h3>
      {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
    </div>
  );
}

import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import api, { extractApiError, extractBlobError } from './api';

export default function CsvPanel({ groupId, onImported }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const handleImport = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;

    setUploading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await api.post(`/groups/${groupId}/expenses/import`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(res.data.data);
      setSelectedFile(null);
      e.target.reset();
      if (onImported) onImported();
    } catch (err) {
      setError(extractApiError(err, 'CSV import failed'));
    } finally {
      setUploading(false);
    }
  };

  const handleExport = async () => {
    setDownloading(true);
    setError(null);
    try {
      const res = await api.get(`/groups/${groupId}/export`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `group-${groupId}-ledger.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      // Decode Blob JSON error body cleanly when export fails
      const parsed = await extractBlobError(err, 'Failed to download ledger CSV');
      setError(parsed);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Import Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Import Bank Statement CSV</h2>
          <p className="mt-1 text-sm text-slate-500">
            Upload a <code className="rounded bg-slate-100 px-1">.csv</code> with columns{' '}
            <code className="rounded bg-slate-100 px-1">
              txn_date,narration,debit,credit
            </code>{' '}
            (no category column). Categories are auto-detected on the server stream.
          </p>
        </div>

        <form onSubmit={handleImport} className="space-y-4">
          <input
            type="file"
            accept=".csv,text/csv"
            required
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="block w-full rounded-xl border border-slate-300 bg-slate-50 p-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-indigo-700"
          />

          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            Upload &amp; Stream Import
          </button>
        </form>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error.message}</span>
          </div>
        )}

        {result && (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Import Completed
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-white p-2.5 border border-emerald-100">
                <div className="text-lg font-bold text-emerald-700">
                  {result.importedCount}
                </div>
                <div className="text-[11px] font-medium text-slate-500">Imported</div>
              </div>
              <div className="rounded-lg bg-white p-2.5 border border-slate-200">
                <div className="text-lg font-bold text-amber-600">
                  {result.skippedCreditCount}
                </div>
                <div className="text-[11px] font-medium text-slate-500">Credits Skipped</div>
              </div>
              <div className="rounded-lg bg-white p-2.5 border border-slate-200">
                <div className="text-lg font-bold text-red-600">
                  {result.rejectedCount}
                </div>
                <div className="text-[11px] font-medium text-slate-500">Rejected</div>
              </div>
            </div>

            {result.rejectedRows?.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-red-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-red-100 bg-red-50 font-semibold text-red-700">
                    <tr>
                      <th className="px-3 py-2">Row #</th>
                      <th className="px-3 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-50">
                    {result.rejectedRows.map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5 font-mono text-slate-700">{r.row}</td>
                        <td className="px-3 py-1.5 text-red-700">{r.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Export Card */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Export Group Ledger CSV</h2>
          <p className="mt-1 text-sm text-slate-500">
            Streams all group expenses directly from the MongoDB cursor via{' '}
            <code className="rounded bg-slate-100 px-1">GET /api/groups/:id/export</code>{' '}
            with formula-injection protection and JWT authentication.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={downloading}
          className="inline-flex w-fit items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
        >
          {downloading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          Download Ledger CSV
        </button>
      </div>
    </div>
  );
}

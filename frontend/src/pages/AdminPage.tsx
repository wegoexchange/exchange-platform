import { useEffect, useMemo, useState } from "react";
import {
  adminLogin,
  adminLogout,
  deleteAdminSupportMessage,
  getAdminLogs,
  getAdminSupportMessages,
  updateAdminSupportMessage,
} from "../api/client";

type LogType = "all" | "successful_swap" | "cefi" | "defi" | "kucoin" | "system";
type LogSource = "backend";

type AdminLogEntry = {
  ts?: string;
  id?: string;
  category?: string;
  logSource?: string;
  direction?: string;
  provider?: string;
  ip?: string;
  country?: string;
  phase?: string;
  method?: string;
  path?: string;
  url?: string;
  status?: number;
  durationMs?: number;
  error?: unknown;
  request?: unknown;
  response?: unknown;
  [key: string]: unknown;
};

type SupportMessage = {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: "new" | "in_progress" | "resolved";
  adminNote: string;
  createdAt: string;
  updatedAt: string;
};

const TOKEN_KEY = "wegoexchange:admin-token";
const EXPIRES_KEY = "wegoexchange:admin-token-expires-at";

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [expiresAt, setExpiresAt] = useState(() => localStorage.getItem(EXPIRES_KEY) || "");
  const [logs, setLogs] = useState<AdminLogEntry[]>([]);
  const [files, setFiles] = useState<Record<string, { path: string; exists: boolean }>>({});
  const [type, setType] = useState<LogType>("all");
  const [source, setSource] = useState<LogSource>("backend");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(200);
  const [selected, setSelected] = useState<AdminLogEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [selectedSupport, setSelectedSupport] = useState<SupportMessage | null>(null);

  const authenticated = Boolean(token);

  const counts = useMemo(() => {
    return logs.reduce<Record<string, number>>((acc, entry) => {
      const key = String(entry.category || "system");
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
  }, [logs]);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const session = await adminLogin(password);
      setToken(session.token);
      setExpiresAt(session.expiresAt);
      localStorage.setItem(TOKEN_KEY, session.token);
      localStorage.setItem(EXPIRES_KEY, session.expiresAt);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not login.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    if (token) {
      await adminLogout(token).catch(() => undefined);
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EXPIRES_KEY);
    setToken("");
    setExpiresAt("");
    setLogs([]);
    setSelected(null);
  }

  async function loadLogs() {
    if (!token) return;
    setError("");
    setLoading(true);

    try {
      const data = await getAdminLogs(token, {
        type,
        source,
        q: query,
        limit,
      });
      setLogs(Array.isArray(data.entries) ? data.entries : []);
      setFiles(data.files || {});
      setSelected(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load logs.";
      setError(message);
      if (message.toLowerCase().includes("login") || message.toLowerCase().includes("unauthorized")) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(EXPIRES_KEY);
        setToken("");
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadSupportMessages() {
    if (!token) return;
    try {
      const data = await getAdminSupportMessages(token);
      setSupportMessages(Array.isArray(data) ? data : []);
      setSelectedSupport((current) =>
        current ? data.find((item: SupportMessage) => item.id === current.id) || null : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load support messages.");
    }
  }

  async function changeSupportStatus(item: SupportMessage, status: SupportMessage["status"]) {
    try {
      const updated = await updateAdminSupportMessage(token, item.id, { status });
      setSupportMessages((items) => items.map((entry) => entry.id === item.id ? updated : entry));
      setSelectedSupport(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update support message.");
    }
  }

  async function saveSupportNote(item: SupportMessage) {
    try {
      const updated = await updateAdminSupportMessage(token, item.id, { adminNote: item.adminNote });
      setSupportMessages((items) => items.map((entry) => entry.id === item.id ? updated : entry));
      setSelectedSupport(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the admin note.");
    }
  }

  async function removeSupportMessage(item: SupportMessage) {
    if (!window.confirm(`Delete the support message from ${item.email}?`)) return;
    try {
      await deleteAdminSupportMessage(token, item.id);
      setSupportMessages((items) => items.filter((entry) => entry.id !== item.id));
      setSelectedSupport(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete support message.");
    }
  }

  useEffect(() => {
    if (authenticated) {
      loadLogs();
      loadSupportMessages();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, type, source, limit]);

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#071225] px-4 py-12 text-white">
        <div className="mx-auto max-w-md rounded-3xl border border-white/10 bg-white p-8 text-[#0F172A] shadow-2xl">
          <div className="mb-8">
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#2563EB]">
              WeGoExchange Admin
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-[-0.04em]">
              Log viewer login
            </h1>
            <p className="mt-3 text-sm leading-6 text-[#64748B]">
              Enter the admin password configured in backend/.env.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Admin password"
              className="w-full rounded-2xl border border-[#D8E2F0] px-4 py-4 text-base outline-none focus:border-[#2563EB]"
            />

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={!password || loading}
              className="w-full rounded-2xl bg-[#2563EB] px-5 py-4 text-base font-black text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Logging in..." : "Login"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F9FC] px-3 py-6 text-[#0F172A] sm:px-4 lg:px-6">
      <div className="mx-auto w-full max-w-[calc(100vw-32px)] overflow-x-hidden 2xl:max-w-[calc(100vw-48px)]">
        <div className="mb-6 flex flex-col gap-4 rounded-3xl border border-[#E5ECF7] bg-white p-6 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-black uppercase tracking-[0.18em] text-[#2563EB]">
              Admin
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-[-0.04em]">
              Operations Dashboard
            </h1>
            <p className="mt-2 text-sm text-[#64748B]">
              Session expires: {expiresAt || "--"}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { loadLogs(); loadSupportMessages(); }}
              disabled={loading}
              className="rounded-2xl bg-[#2563EB] px-5 py-3 text-sm font-black text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {loading ? "Loading..." : "Refresh"}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-2xl border border-[#D8E2F0] bg-white px-5 py-3 text-sm font-black text-[#475569] transition hover:bg-[#F1F5F9]"
            >
              Logout
            </button>
          </div>
        </div>

        <div className="mb-6 grid gap-3 md:grid-cols-4">
          <StatCard label="Shown logs" value={logs.length} />
          <StatCard label="Successful swaps" value={counts.successful_swap || 0} />
          <StatCard label="CeFi" value={counts.cefi || 0} />
          <StatCard label="DeFi" value={counts.defi || 0} />
        </div>

        <div className="mb-6 rounded-3xl border border-[#E5ECF7] bg-white p-5 shadow-sm">
          <div className="grid gap-3 lg:grid-cols-[1fr_1fr_2fr_140px_auto]">
            <Select label="Type" value={type} onChange={(value) => setType(value as LogType)}>
              <option value="all">All</option>
              <option value="successful_swap">Successful swaps only</option>
              <option value="cefi">CeFi</option>
              <option value="defi">DeFi</option>
              <option value="kucoin">KuCoin</option>
              <option value="system">System</option>
            </Select>

            <Select label="File" value={source} onChange={(value) => setSource(value as LogSource)}>
              <option value="backend">Provider API logs</option>
            </Select>

            <label className="block">
              <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-[#64748B]">
                Search
              </span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") loadLogs();
                }}
                placeholder="Search URL, provider, status, error..."
                className="h-[46px] w-full rounded-2xl border border-[#D8E2F0] px-4 text-sm outline-none focus:border-[#2563EB]"
              />
            </label>

            <label className="block">
              <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-[#64748B]">
                Limit
              </span>
              <input
                type="number"
                min={1}
                max={1000}
                value={limit}
                onChange={(event) => setLimit(Number(event.target.value) || 200)}
                className="h-[46px] w-full rounded-2xl border border-[#D8E2F0] px-4 text-sm outline-none focus:border-[#2563EB]"
              />
            </label>

            <button
              type="button"
              onClick={loadLogs}
              className="self-end rounded-2xl bg-[#0F172A] px-5 py-3 text-sm font-black text-white transition hover:bg-[#1E293B]"
            >
              Apply
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 text-xs text-[#64748B]">
            {Object.entries(files).map(([name, file]) => (
              <span
                key={name}
                className={`rounded-full px-3 py-2 font-bold ${
                  file.exists ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                }`}
              >
                {name}: {file.exists ? "found" : "missing"}
              </span>
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}

        <section className="mb-6 rounded-3xl border border-[#E5ECF7] bg-white p-5 shadow-sm">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-black">Support messages</h2>
              <p className="mt-1 text-sm text-[#64748B]">
                {supportMessages.filter((item) => item.status === "new").length} new · {supportMessages.length} total
              </p>
            </div>
            <button type="button" onClick={loadSupportMessages} className="rounded-xl border border-[#D8E2F0] px-4 py-2 text-xs font-black hover:bg-[#F1F5F9]">
              Refresh messages
            </button>
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
            <div className="max-h-[460px] overflow-auto rounded-2xl border border-[#E5ECF7]">
              {supportMessages.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedSupport(item)}
                  className={`block w-full border-b border-[#EEF2F7] p-4 text-left transition hover:bg-[#F8FAFC] ${selectedSupport?.id === item.id ? "bg-blue-50" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-black">{item.name} <span className="font-normal text-[#64748B]">· {item.email}</span></p>
                      <p className="mt-1 truncate text-sm font-semibold text-[#475569]">{item.topic}</p>
                    </div>
                    <SupportStatus status={item.status} />
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-[#64748B]">{item.message}</p>
                  <p className="mt-2 text-xs text-[#94A3B8]">{formatTime(item.createdAt)}</p>
                </button>
              ))}
              {!supportMessages.length && <p className="p-8 text-center text-sm text-[#64748B]">No support messages yet.</p>}
            </div>

            <div className="min-h-[240px] rounded-2xl bg-[#F8FAFC] p-5">
              {selectedSupport ? (
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-black">{selectedSupport.topic}</h3>
                      <a href={`mailto:${selectedSupport.email}`} className="mt-1 block text-sm font-semibold text-[#2563EB]">{selectedSupport.name} · {selectedSupport.email}</a>
                    </div>
                    <button type="button" onClick={() => removeSupportMessage(selectedSupport)} className="rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-black text-red-600 hover:bg-red-50">Delete</button>
                  </div>
                  <p className="mt-5 whitespace-pre-wrap break-words rounded-xl bg-white p-4 text-sm leading-6 text-[#334155]">{selectedSupport.message}</p>
                  <label className="mt-4 block text-xs font-black uppercase tracking-[0.12em] text-[#64748B]">Status</label>
                  <select
                    value={selectedSupport.status}
                    onChange={(event) => changeSupportStatus(selectedSupport, event.target.value as SupportMessage["status"])}
                    className="mt-2 h-11 w-full rounded-xl border border-[#D8E2F0] bg-white px-3 text-sm font-bold"
                  >
                    <option value="new">New</option>
                    <option value="in_progress">In progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                  <label className="mt-4 block text-xs font-black uppercase tracking-[0.12em] text-[#64748B]">Internal note</label>
                  <textarea
                    rows={3}
                    value={selectedSupport.adminNote || ""}
                    onChange={(event) => setSelectedSupport({ ...selectedSupport, adminNote: event.target.value })}
                    placeholder="Add a note for administrators..."
                    className="mt-2 w-full resize-y rounded-xl border border-[#D8E2F0] bg-white p-3 text-sm outline-none focus:border-[#2563EB]"
                  />
                  <button type="button" onClick={() => saveSupportNote(selectedSupport)} className="mt-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-black text-white hover:bg-[#1E293B]">Save note</button>
                </div>
              ) : <p className="flex min-h-[200px] items-center justify-center text-sm text-[#64748B]">Select a message to view it.</p>}
            </div>
          </div>
        </section>

        <div className="grid w-full min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] 2xl:gap-5">
          <div className="w-full min-w-0 max-w-full overflow-hidden rounded-3xl border border-[#E5ECF7] bg-white shadow-sm">
            <div className="max-h-[720px] w-full min-w-0 max-w-full overflow-y-auto overflow-x-hidden">
              <table className="w-full min-w-0 table-fixed text-left text-[11px] sm:text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] text-xs uppercase tracking-[0.12em] text-[#64748B]">
                  <tr>
                    <th className="w-[17%] px-3 py-4">Time</th>
                    <th className="w-[9%] px-3 py-4">IP</th>
                    <th className="w-[9%] px-3 py-4">Country</th>
                    <th className="w-[8%] px-3 py-4">Type</th>
                    <th className="w-[17%] px-3 py-4">Provider</th>
                    <th className="w-[8%] px-3 py-4">Method</th>
                    <th className="w-[18%] px-3 py-4">Path/URL</th>
                    <th className="w-[7%] px-3 py-4">Status</th>
                    <th className="w-[7%] px-3 py-4">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry, index) => (
                    <tr
                      key={`${entry.id || entry.ts || index}-${index}`}
                      onClick={() => setSelected(entry)}
                      className="cursor-pointer border-t border-[#EEF2F7] transition hover:bg-[#F8FAFC]"
                    >
                      <td className="truncate px-3 py-3 text-[11px] text-[#64748B]">
                        {formatTime(entry.ts)}
                      </td>
                      <td className="truncate px-3 py-3 font-mono text-[11px] text-[#93C5FD]">
                        {String(entry.ip || "--")}
                      </td>
                      <td className="px-3 py-3">
                        <span className="rounded-full bg-[#EEF2FF] px-2 py-1 text-[10px] font-black text-[#3730A3]">
                          {String(entry.country || "CN").toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <Badge value={entry.category || "system"} />
                      </td>
                      <td className="truncate px-3 py-3 font-bold text-[#334155]">
                        {String(entry.provider || entry.logSource || "--")}
                      </td>
                      <td className="truncate px-3 py-3 font-mono text-[11px]">
                        {String(entry.method || "--")}
                      </td>
                      <td className="truncate px-3 py-3 font-mono text-[11px] text-[#475569]">
                        {String(entry.path || entry.url || "--")}
                      </td>
                      <td className="px-3 py-3">
                        {entry.status ? <StatusBadge status={entry.status} /> : "--"}
                      </td>
                      <td className="truncate px-3 py-3 text-[11px] text-[#64748B]">
                        {entry.durationMs !== undefined ? `${entry.durationMs}ms` : "--"}
                      </td>
                    </tr>
                  ))}

                  {!logs.length && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-[#64748B]">
                        No logs found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="w-full min-w-0 max-w-full overflow-hidden rounded-3xl border border-[#E5ECF7] bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="min-w-0 truncate text-lg font-black">Selected log detail</h2>
              {selected && (
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(JSON.stringify(selected, null, 2))}
                  className="rounded-xl border border-[#D8E2F0] px-3 py-2 text-xs font-black text-[#475569] hover:bg-[#F1F5F9]"
                >
                  Copy JSON
                </button>
              )}
            </div>

            <pre className="block max-h-[680px] w-full min-w-0 max-w-full overflow-auto whitespace-pre-wrap break-all rounded-2xl bg-[#0B1220] p-4 text-xs leading-6 text-[#DCEAFE] [overflow-wrap:anywhere]">
              {selected ? JSON.stringify(selected, null, 2) : "Click a log row to inspect details."}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-3xl border border-[#E5ECF7] bg-white p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-[0.16em] text-[#64748B]">{label}</p>
      <p className="mt-3 text-3xl font-black tracking-[-0.04em]">{value}</p>
    </div>
  );
}

function SupportStatus({ status }: { status: SupportMessage["status"] }) {
  const styles = {
    new: "bg-blue-100 text-blue-700",
    in_progress: "bg-amber-100 text-amber-700",
    resolved: "bg-emerald-100 text-emerald-700",
  };
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${styles[status]}`}>{status.replace("_", " ")}</span>;
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-[#64748B]">
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-[46px] w-full rounded-2xl border border-[#D8E2F0] bg-white px-4 text-sm font-bold outline-none focus:border-[#2563EB]"
      >
        {children}
      </select>
    </label>
  );
}

function Badge({ value }: { value: unknown }) {
  const text = String(value || "system");
  const colors: Record<string, string> = {
    cefi: "bg-blue-50 text-blue-700",
    defi: "bg-purple-50 text-purple-700",
    kucoin: "bg-amber-50 text-amber-700",
    successful_swap: "bg-emerald-50 text-emerald-700",
    system: "bg-slate-100 text-slate-600",
  };

  return (
    <span className={`rounded-full px-2 py-1 text-[10px] font-black ${colors[text] || colors.system}`}>
      {text}
    </span>
  );
}

function StatusBadge({ status }: { status: unknown }) {
  const code = Number(status);
  const tone =
    code >= 500
      ? "bg-red-50 text-red-700"
      : code >= 400
        ? "bg-orange-50 text-orange-700"
        : code >= 300
          ? "bg-yellow-50 text-yellow-700"
          : "bg-emerald-50 text-emerald-700";

  return <span className={`rounded-full px-2 py-1 text-[10px] font-black ${tone}`}>{String(status)}</span>;
}

function formatTime(value: unknown) {
  const text = String(value || "");
  if (!text) return "--";
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toLocaleString();
}

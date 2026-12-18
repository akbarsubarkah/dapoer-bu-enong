"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, MessageCircle, RefreshCw, Search, Send, Smartphone, Wifi, WifiOff } from "lucide-react";
import { apiFetch, apiRequest, errorMessage, formatApiDate } from "@/lib/client";
import { NOTIFICATION_TYPE_META } from "@/lib/constants";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, Pagination, TableSkeleton } from "./shared";
import { useRealtime } from "@/hooks/useRealtime";
import { cn } from "@/lib/cn";
import type { NotificationType } from "@prisma/client";

type NotifRow = { id: string; title: string; message: string; type: NotificationType; link: string | null; isRead: boolean; createdAt: string };
type LogRow = {
  id: string; channel: string; recipientType: string; recipientName: string | null; recipientPhone: string;
  templateKey: string; message: string; status: "PENDING" | "SENT" | "FAILED" | "SKIPPED"; providerResponse: string | null;
  error: string | null; attempts: number; orderId: string | null; sentAt: string | null; createdAt: string;
};

const LOG_STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" | "gray" }> = {
  PENDING: { label: "Menunggu", tone: "amber" }, SENT: { label: "Terkirim", tone: "green" },
  FAILED: { label: "Gagal", tone: "red" }, SKIPPED: { label: "Fallback WA", tone: "gray" },
};

function fallbackLink(log: LogRow): string | null {
  if (!log.providerResponse) return null;
  try {
    const parsed = JSON.parse(log.providerResponse) as { fallback?: string; link?: string };
    if (parsed.link && parsed.fallback === "click_to_chat") return parsed.link;
  } catch { /* bukan JSON */ }
  return null;
}

export function NotificationsView({ configured, webhookUrl, verifyTokenConfigured, templateMode }: { configured: boolean; webhookUrl: string; verifyTokenConfigured: boolean; templateMode: boolean }) {
  const [tab, setTab] = useState<"notifications" | "logs" | "send">("notifications");
  const [unread, setUnread] = useState(0);

  const [notifs, setNotifs] = useState<NotifRow[]>([]);
  const [notifLoading, setNotifLoading] = useState(true);
  const [notifTick, setNotifTick] = useState(0);

  const [logs, setLogs] = useState<LogRow[]>([]);
  const [logMeta, setLogMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [logLoading, setLogLoading] = useState(true);
  const [logError, setLogError] = useState("");
  const [logStatus, setLogStatus] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logQ, setLogQ] = useState("");
  const [logPage, setLogPage] = useState(1);
  const [logTick, setLogTick] = useState(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [processing, setProcessing] = useState(false);

  const [sendForm, setSendForm] = useState({ phone: "", message: "", templateKey: "manual" });
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ log: LogRow; fallbackLink?: string; configured?: boolean } | null>(null);

  const loadNotifs = useCallback(async () => {
    setNotifLoading(true);
    try {
      const res = await apiRequest<NotifRow[]>("/api/v1/notifications");
      setNotifs(res.data);
      setUnread(Number((res.meta as { unreadCount?: number })?.unreadCount || 0));
    } catch (e) { toast(errorMessage(e), "error"); } finally { setNotifLoading(false); }
  }, []);

  useEffect(() => { void loadNotifs(); }, [loadNotifs, notifTick]);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { setLogQ(logSearch); setLogPage(1); }, 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [logSearch]);

  const loadLogs = useCallback(async () => {
    setLogLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(logPage), limit: "15" });
      if (logStatus) qs.set("status", logStatus);
      if (logQ.trim()) qs.set("search", logQ.trim());
      const res = await apiRequest<LogRow[]>(`/api/v1/notifications/logs?${qs.toString()}`);
      setLogs(res.data);
      setLogMeta(res.meta as never);
      setLogError("");
    } catch (e) { setLogError(errorMessage(e)); } finally { setLogLoading(false); }
  }, [logStatus, logQ, logPage]);

  useEffect(() => { void loadLogs(); }, [loadLogs, logTick]);

  useRealtime((evt) => {
    if (["order.created", "order.updated", "payment.updated", "stock.low", "whatsapp.inbound"].includes(evt.type)) {
      setNotifTick((t) => t + 1);
      setLogTick((t) => t + 1);
    }
  });

  const markAllRead = async () => {
    try {
      await apiFetch("/api/v1/notifications", { method: "PATCH", json: { all: true } });
      toast("Semua notifikasi ditandai dibaca.", "success");
      setNotifTick((t) => t + 1);
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  const processQueue = async () => {
    setProcessing(true);
    try {
      const res = await apiFetch<{ processed: number; sent: number; failed: number; skipped: number; configured: boolean }>("/api/v1/integrations/whatsapp/queue/process", { method: "POST" });
      toast(`Antrean diproses: ${res.processed} • terkirim ${res.sent} • gagal ${res.failed} • fallback ${res.skipped}`, res.failed > 0 ? "info" : "success");
      setLogTick((t) => t + 1);
    } catch (e) { toast(errorMessage(e), "error"); } finally { setProcessing(false); }
  };

  const retryLog = async (log: LogRow) => {
    try {
      await apiFetch(`/api/v1/notifications/logs/${log.id}/retry`, { method: "POST" });
      toast(log.status === "SENT" ? "Notifikasi sudah terkirim sebelumnya." : "Percobaan kirim ulang selesai.", "success");
      setLogTick((t) => t + 1);
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  const submitSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendForm.phone.replace(/[^0-9]/g, "").length < 9) { toast("Nomor WhatsApp tidak valid.", "error"); return; }
    if (!sendForm.message.trim()) { toast("Pesan wajib diisi.", "error"); return; }
    setSending(true);
    try {
      const res = await apiRequest<LogRow>("/api/v1/integrations/whatsapp/send", { method: "POST", json: { phone: sendForm.phone.trim(), message: sendForm.message.trim(), templateKey: sendForm.templateKey } });
      setSendResult({ log: res.data, fallbackLink: (res.meta as { fallbackLink?: string })?.fallbackLink, configured: Boolean((res.meta as { configured?: boolean })?.configured) });
      setLogTick((t) => t + 1);
      toast("Permintaan kirim diproses.", "success");
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSending(false); }
  };

  const tabs = [
    { id: "notifications" as const, label: "Notifikasi", icon: Bell },
    { id: "logs" as const, label: "Log WhatsApp", icon: MessageCircle },
    { id: "send" as const, label: "Kirim Uji", icon: Send },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Notifikasi</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Pusat notifikasi admin dan log pengiriman WhatsApp Business Cloud API.</p>
        </div>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold", configured ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-600")}>
          {configured ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {configured ? "WhatsApp Cloud API terkonfigurasi" : "WhatsApp API belum dikonfigurasi — mode fallback click-to-chat"}
        </span>
      </div>

      <div className="thin-scroll mt-5 flex gap-2 overflow-x-auto border-b border-line pb-px">
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn("flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition", tab === t.id ? "border-maroon text-maroon" : "border-transparent text-ink-soft hover:text-ink")}>
            <t.icon className="h-4 w-4" /> {t.label}{t.id === "notifications" && unread > 0 ? <span className="rounded-full bg-orange px-1.5 text-[10px] font-bold text-white">{unread}</span> : null}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === "notifications" ? (
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <p className="text-sm font-semibold text-ink">Notifikasi terbaru {unread > 0 ? <span className="text-orange-dark">({unread} belum dibaca)</span> : null}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNotifTick((t) => t + 1)} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
                <button type="button" onClick={markAllRead} disabled={unread === 0} className="btn btn-maroon btn-sm"><CheckCheck className="h-3.5 w-3.5" /> Tandai Semua Dibaca</button>
              </div>
            </div>
            {notifLoading ? <div className="p-4"><TableSkeleton rows={4} /></div> : notifs.length === 0 ? (
              <div className="p-4"><EmptyState icon={<Bell className="h-8 w-8" />} title="Belum ada notifikasi" description="Notifikasi pesanan baru, pembayaran, dan stok akan muncul di sini." /></div>
            ) : (
              <ul className="divide-y divide-line">
                {notifs.map((n) => {
                  const meta = NOTIFICATION_TYPE_META[n.type] || NOTIFICATION_TYPE_META.SYSTEM;
                  const inner = (
                    <div className={cn("flex items-start gap-3 px-4 py-3.5 transition", !n.isRead ? "bg-orange/[0.04]" : "", n.link ? "hover:bg-cream/50" : "")}>
                      <span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", n.isRead ? "bg-cream text-ink-soft" : "bg-maroon/10 text-maroon")}><Bell className="h-4 w-4" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={cn("text-sm", n.isRead ? "font-medium text-ink" : "font-bold text-ink")}>{n.title}</p>
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                          {!n.isRead ? <span className="h-1.5 w-1.5 rounded-full bg-orange" /> : null}
                        </div>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{n.message}</p>
                        <p className="mt-1 text-[11px] text-ink-soft/80">{formatApiDate(n.createdAt)}</p>
                      </div>
                    </div>
                  );
                  return <li key={n.id}>{n.link ? <Link href={n.link}>{inner}</Link> : inner}</li>;
                })}
              </ul>
            )}
          </div>
        ) : null}

        {tab === "logs" ? (
          <div>
            <div className="card p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
                  <input value={logSearch} onChange={(e) => setLogSearch(e.target.value)} placeholder="Cari nomor, nama, jenis..." className="field !py-2 !pl-9 text-[13px]" />
                </div>
                <select value={logStatus} onChange={(e) => { setLogStatus(e.target.value); setLogPage(1); }} className="field !w-auto !py-2 text-[13px]">
                  <option value="">Semua Status</option>
                  <option value="PENDING">Menunggu</option>
                  <option value="SENT">Terkirim</option>
                  <option value="FAILED">Gagal</option>
                  <option value="SKIPPED">Fallback WA</option>
                </select>
                <div className="ml-auto flex gap-2">
                  <button type="button" onClick={() => setLogTick((t) => t + 1)} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
                  <button type="button" onClick={processQueue} disabled={processing} className="btn btn-maroon btn-sm">{processing ? "Memproses..." : "Proses Antrean"}</button>
                </div>
              </div>
            </div>

            <div className="mt-4">
              {logLoading ? <TableSkeleton rows={5} /> : logError ? <ErrorPanel message={logError} onRetry={() => void loadLogs()} /> : logs.length === 0 ? (
                <EmptyState title="Belum ada log WhatsApp" description="Notifikasi pesanan otomatis tercatat di sini saat pesanan dibuat atau status berubah." />
              ) : (
                <>
                  <div className="card hidden overflow-x-auto xl:block">
                    <table className="w-full text-left text-[12.5px]">
                      <thead className="border-b border-line bg-cream/50 text-[10.5px] uppercase tracking-wide text-ink-soft">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Waktu</th>
                          <th className="px-4 py-3 font-semibold">Penerima</th>
                          <th className="px-4 py-3 font-semibold">Jenis</th>
                          <th className="px-4 py-3 font-semibold">Pesan</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {logs.map((log) => {
                          const st = LOG_STATUS[log.status] || LOG_STATUS.SKIPPED;
                          const fb = fallbackLink(log);
                          return (
                            <tr key={log.id} className="align-top hover:bg-cream/25">
                              <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatApiDate(log.createdAt)}</td>
                              <td className="px-4 py-3"><p className="font-semibold text-ink">{log.recipientName || "-"}</p><p className="text-[11px] text-ink-soft">{log.recipientPhone} · {log.recipientType}</p></td>
                              <td className="px-4 py-3"><Badge tone={log.templateKey.startsWith("admin") ? "amber" : "blue"}>{log.templateKey}</Badge></td>
                              <td className="max-w-[320px] px-4 py-3 text-ink-soft"><p className="line-clamp-2">{log.message}</p>{log.error ? <p className="mt-0.5 text-[11px] text-rose-600">Error: {log.error}</p> : null}</td>
                              <td className="px-4 py-3">
                                <Badge tone={st.tone}>{st.label}</Badge>
                                {log.attempts > 0 ? <p className="mt-1 text-[10px] text-ink-soft">{log.attempts}× percobaan</p> : null}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="flex flex-col items-end gap-1.5">
                                  {fb ? <a href={fb} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm !text-emerald-700"><MessageCircle className="h-3.5 w-3.5" /> Buka WA</a> : null}
                                  {log.status !== "SENT" ? <button type="button" onClick={() => retryLog(log)} className="btn btn-outline btn-sm">Kirim Ulang</button> : null}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="grid gap-3 xl:hidden">
                    {logs.map((log) => {
                      const st = LOG_STATUS[log.status] || LOG_STATUS.SKIPPED;
                      const fb = fallbackLink(log);
                      return (
                        <div key={log.id} className="card p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div><p className="font-semibold text-ink">{log.recipientName || log.recipientPhone}</p><p className="text-[11px] text-ink-soft">{log.recipientPhone} · {formatApiDate(log.createdAt)}</p></div>
                            <Badge tone={st.tone}>{st.label}</Badge>
                          </div>
                          <p className="mt-2 text-xs text-ink-soft"><Badge tone="blue">{log.templateKey}</Badge></p>
                          <p className="mt-1.5 line-clamp-3 text-xs text-ink-soft">{log.message}</p>
                          {log.error ? <p className="mt-1 text-[11px] text-rose-600">Error: {log.error}</p> : null}
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {fb ? <a href={fb} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm !text-emerald-700">Buka WA</a> : null}
                            {log.status !== "SENT" ? <button type="button" onClick={() => retryLog(log)} className="btn btn-outline btn-sm">Kirim Ulang</button> : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <Pagination page={logMeta.page} totalPages={logMeta.totalPages} total={logMeta.total} onChange={setLogPage} />
                </>
              )}
            </div>
          </div>
        ) : null}

        {tab === "send" ? (
          <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
            <form onSubmit={submitSend} className="card p-5">
              <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Smartphone className="h-5 w-5 text-maroon" /> Kirim Pesan Uji WhatsApp</h2>
              <p className="mt-1 text-xs text-ink-soft">Jika API belum dikonfigurasi, sistem menyimpan log dan memberikan tautan click-to-chat sebagai fallback.</p>
              <div className="mt-4 space-y-4">
                <div>
                  <label className="label">Nomor WhatsApp tujuan</label>
                  <input value={sendForm.phone} onChange={(e) => setSendForm((f) => ({ ...f, phone: e.target.value }))} className="field" placeholder="08xxxxxxxxxx atau 628xxxxxxxxxx" inputMode="tel" required />
                </div>
                <div>
                  <label className="label">Jenis template (untuk log)</label>
                  <select value={sendForm.templateKey} onChange={(e) => setSendForm((f) => ({ ...f, templateKey: e.target.value }))} className="field">
                    <option value="manual">manual — pesan uji</option>
                    <option value="order_received">order_received</option>
                    <option value="payment_verified">payment_verified</option>
                    <option value="admin_new_order">admin_new_order</option>
                  </select>
                </div>
                <div>
                  <label className="label">Isi pesan</label>
                  <textarea value={sendForm.message} onChange={(e) => setSendForm((f) => ({ ...f, message: e.target.value }))} className="field min-h-[120px]" placeholder="Halo, ini pesan uji dari Dapoer Bu Enong..." maxLength={1000} required />
                </div>
                <button type="submit" disabled={sending} className="btn btn-maroon"><Send className="h-4 w-4" /> {sending ? "Mengirim..." : "Kirim Pesan"}</button>
              </div>
            </form>

            <div className="space-y-4">
              <div className="card p-5">
                <h2 className="font-display text-lg font-black text-ink">Status Integrasi</h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  <li className="flex items-center justify-between gap-3"><span className="text-ink-soft">WhatsApp Cloud API</span><Badge tone={configured ? "green" : "gray"}>{configured ? "Aktif" : "Belum dikonfigurasi"}</Badge></li>
                  <li className="flex items-center justify-between gap-3"><span className="text-ink-soft">Mode template</span><Badge tone={templateMode ? "blue" : "gray"}>{templateMode ? "Template resmi" : "Pesan teks biasa"}</Badge></li>
                  <li className="flex items-center justify-between gap-3"><span className="text-ink-soft">Verify token webhook</span><Badge tone={verifyTokenConfigured ? "green" : "amber"}>{verifyTokenConfigured ? "Disetel" : "Belum disetel"}</Badge></li>
                </ul>
                <div className="mt-3 space-y-2 rounded-xl bg-cream/70 px-3.5 py-3 text-[11px] text-ink-soft">
                  <p><strong className="text-ink">Webhook URL:</strong> <span className="break-all font-mono">{webhookUrl}</span></p>
                  <p>Atur di Meta for Developers → WhatsApp → Configuration. Token API hanya disimpan di environment server.</p>
                </div>
              </div>

              {sendResult ? (
                <div className="card p-5">
                  <h2 className="font-display text-lg font-black text-ink">Hasil Pengiriman</h2>
                  <div className="mt-3 space-y-2 text-sm">
                    <p className="flex items-center justify-between"><span className="text-ink-soft">Status</span><Badge tone={(LOG_STATUS[sendResult.log.status] || LOG_STATUS.SKIPPED).tone}>{(LOG_STATUS[sendResult.log.status] || LOG_STATUS.SKIPPED).label}</Badge></p>
                    <p className="flex items-center justify-between"><span className="text-ink-soft">Penerima</span><span className="font-semibold text-ink">{sendResult.log.recipientPhone}</span></p>
                    {sendResult.log.error ? <p className="text-rose-600">Error: {sendResult.log.error}</p> : null}
                  </div>
                  {sendResult.fallbackLink ? (
                    <a href={sendResult.fallbackLink} target="_blank" rel="noopener noreferrer" className="btn mt-4 w-full bg-[#25D366] text-white hover:bg-[#1fb457]"><MessageCircle className="h-4 w-4" /> Buka Link WhatsApp (Click-to-Chat)</a>
                  ) : null}
                  {!sendResult.configured ? <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">API belum dikonfigurasi. Isi <code>WHATSAPP_PHONE_NUMBER_ID</code> dan <code>WHATSAPP_API_TOKEN</code> di environment server untuk pengiriman otomatis.</p> : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

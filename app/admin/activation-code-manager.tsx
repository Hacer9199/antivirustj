"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ActivationCode, ActivationCodeStatus, ActivationHistoryEntry, ActivationPlan } from "../lib/site-features-store";

type CodeList = { codes: ActivationCode[]; history: ActivationHistoryEntry[] };
const planOptions: ActivationPlan[] = ["FREE", "STANDARD", "PREMIUM"];
const statusNames: Record<ActivationCodeStatus, string> = { active: "Фаъол", inactive: "Ғайрифаъол", expired: "Муҳлаташ гузашта", exhausted: "Истифода тамом" };

function toLocalDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function toIsoDateTime(value: string) {
  return value ? new Date(value).toISOString() : null;
}

function CodeCard({ code, onSave, onDelete }: {
  code: ActivationCode;
  onSave: (id: string, value: { plan: ActivationPlan; maxUses: number; expiresAt: string | null; isActive: boolean }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [plan, setPlan] = useState(code.plan);
  const [maxUses, setMaxUses] = useState(code.maxUses);
  const [expiresAt, setExpiresAt] = useState(toLocalDateTime(code.expiresAt));
  const [isActive, setIsActive] = useState(code.isActive);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    try { await onSave(code.id, { plan, maxUses, expiresAt: toIsoDateTime(expiresAt), isActive }); }
    finally { setIsSaving(false); }
  }

  async function remove() {
    if (!window.confirm("Оё ин коди фаъолсозиро нест кардан мехоҳед? Таърихи истифода нигоҳ дошта мешавад.")) return;
    setIsDeleting(true);
    try { await onDelete(code.id); }
    finally { setIsDeleting(false); }
  }

  return (
    <form className="activation-code-card" onSubmit={submit}>
      <div className="activation-code-heading">
        <code>{code.codeHint}</code><span className={`activation-code-status status-${code.status}`}>{statusNames[code.status]}</span>
      </div>
      <p className="activation-code-usage">Истифода: {code.usedCount} / {code.maxUses} · Сохта шуд: {new Date(code.createdAt).toLocaleString("tg-TJ")}</p>
      <div className="activation-code-fields">
        <label>Нақша<select value={plan} onChange={(event) => setPlan(event.target.value as ActivationPlan)}>{planOptions.map((option) => <option key={option}>{option}</option>)}</select></label>
        <label>Ҳадди истифода<input type="number" min={Math.max(1, code.usedCount)} max="100000" step="1" value={maxUses} onChange={(event) => setMaxUses(Number(event.target.value))} required /></label>
        <label>Муҳлати код<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label>
        <label className="feature-checkbox"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} /> Фаъол</label>
      </div>
      <div className="activation-code-actions">
        <button className="button button-primary" type="submit" disabled={isSaving}>{isSaving ? "…" : "Захира"}</button>
        <button className="button button-secondary" type="button" onClick={remove} disabled={isDeleting}>{isDeleting ? "…" : "Нест кардан"}</button>
      </div>
    </form>
  );
}

export default function ActivationCodeManager() {
  const [data, setData] = useState<CodeList>({ codes: [], history: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [plan, setPlan] = useState<ActivationPlan>("STANDARD");
  const [maxUses, setMaxUses] = useState(1);
  const [expiresAt, setExpiresAt] = useState("");
  const [query, setQuery] = useState("");
  const [createdCode, setCreatedCode] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  const load = useCallback(async (search = "") => {
    const response = await fetch(`/api/admin/activation-codes${search ? `?q=${encodeURIComponent(search)}` : ""}`, { credentials: "same-origin", cache: "no-store" });
    const result = await response.json() as CodeList & { error?: string };
    if (!response.ok) throw new Error(result.error ?? "Рӯйхати кодҳоро бор кардан нашуд.");
    setData(result);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/activation-codes", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as CodeList & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Рӯйхати кодҳоро бор кардан нашуд.");
        if (active) setData(result);
      })
      .catch((error: unknown) => { if (active) setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true }); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCreating(true);
    setCreatedCode("");
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/activation-codes", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, maxUses, expiresAt: toIsoDateTime(expiresAt) }),
      });
      const result = await response.json() as { code?: ActivationCode; generatedCode?: string; error?: string };
      if (!response.ok || !result.code || !result.generatedCode) throw new Error(result.error ?? "Код сохта нашуд.");
      setCreatedCode(result.generatedCode);
      setFeedback({ text: "Код сохта шуд. Онро ҳоло нусха кунед; баъдтар матни пурраи код дигар нишон дода намешавад.", error: false });
      await load(query);
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
    } finally {
      setIsCreating(false);
    }
  }

  async function save(id: string, value: { plan: ActivationPlan; maxUses: number; expiresAt: string | null; isActive: boolean }) {
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/activation-codes/${id}`, {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Кодро нав кардан нашуд.");
      await load(query);
      setFeedback({ text: "Тағйироти код нигоҳ дошта шуд.", error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
      throw error;
    }
  }

  async function remove(id: string) {
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/activation-codes/${id}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Кодро нест кардан нашуд.");
      await load(query);
      setFeedback({ text: "Код нест шуд; таърихи истифода нигоҳ дошта шуд.", error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
      throw error;
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await load(query.trim()); }
    catch (error) { setFeedback({ text: error instanceof Error ? error.message : "Ҷустуҷӯ иҷро нашуд.", error: true }); }
  }

  return (
    <section className="workspace feature-admin-section activation-admin-section" aria-labelledby="activation-admin-title">
      <header className="admin-heading"><div><p className="public-eyebrow">НАҚШАҲОИ ИСТИФОДА</p><h2 id="activation-admin-title">Идоракунии <span>кодҳои фаъолсозӣ</span></h2></div></header>
      <div className="activation-code-create">
        <h3>Эҷоди коди нав</h3>
        <p>Коди тасодуфии криптографӣ сохта мешавад; сервер танҳо hash-и онро нигоҳ медорад.</p>
        <form className="activation-code-create-form" onSubmit={create}>
          <label>Нақша<select value={plan} onChange={(event) => setPlan(event.target.value as ActivationPlan)}>{planOptions.map((option) => <option key={option}>{option}</option>)}</select></label>
          <label>Шумораи истифода<input type="number" min="1" max="100000" step="1" value={maxUses} onChange={(event) => setMaxUses(Number(event.target.value))} required /></label>
          <label>Муҳлати амал<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label>
          <button className="button button-primary" type="submit" disabled={isCreating}>{isCreating ? "Сохта мешавад…" : "Эҷоди код"}</button>
        </form>
        {createdCode && <div className="activation-created-code"><strong>Кодро нусха кунед:</strong><code>{createdCode}</code></div>}
        {feedback && <p className={`feedback ${feedback.error ? "feedback-error" : "feedback-success"}`} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </div>

      <div className="activation-admin-list-heading"><h3>Кодҳо</h3>
        <form className="activation-code-search" onSubmit={search}><label className="sr-only" htmlFor="activation-code-search">Ҷустуҷӯи код</label>
          <input id="activation-code-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ҷустуҷӯ аз рӯи код ё ID" />
          <button className="button button-secondary" type="submit">Ҷустуҷӯ</button>
        </form>
      </div>
      {isLoading ? <p role="status">Кодҳо бор шуда истодаанд…</p> : data.codes.length ? (
        <div className="activation-code-list">{data.codes.map((code) => <CodeCard key={`${code.id}:${code.updatedAt}`} code={code} onSave={save} onDelete={remove} />)}</div>
      ) : <p className="public-empty">Код ёфт нашуд.</p>}

      <div className="activation-history">
        <h3>Таърихи истифода</h3>
        {data.history.length ? <div className="activation-history-list">{data.history.map((entry) => (
          <article className="activation-history-row" key={entry.id}><span>{entry.codeHint}</span><strong>{entry.plan}</strong>
            <time dateTime={entry.activatedAt}>{new Date(entry.activatedAt).toLocaleString("tg-TJ")}</time></article>
        ))}</div> : <p className="public-empty">Ҳоло таърихи истифода нест.</p>}
      </div>
    </section>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";

type ContactRequest = {
  id: string;
  firstName: string;
  lastName: string;
  telegramNumber: string;
  whatsappNumber: string;
  createdAt: string;
};

export default function ContactRequestManager() {
  const [requests, setRequests] = useState<ContactRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/contact-requests", { credentials: "same-origin", cache: "no-store" });
    const result = await response.json() as { requests?: ContactRequest[]; error?: string };
    if (!response.ok) throw new Error(result.error ?? "Дархостҳои тамосро бор кардан нашуд.");
    setRequests(result.requests ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/contact-requests", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { requests?: ContactRequest[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Дархостҳои тамосро бор кардан нашуд.");
        if (active) setRequests(result.requests ?? []);
      })
      .catch((error: unknown) => { if (active) setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true }); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, []);

  async function remove(id: string) {
    if (!window.confirm("Оё ин дархости тамосро нест кардан мехоҳед?")) return;
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/contact-requests?id=${encodeURIComponent(id)}`, {
        method: "DELETE", credentials: "same-origin",
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Дархост нест карда нашуд.");
      await load();
      setFeedback({ text: "Дархости тамос нест карда шуд.", error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
    }
  }

  return (
    <section className="workspace feature-admin-section contact-request-admin" aria-labelledby="contact-request-admin-title">
      <header className="admin-heading"><div><p className="public-eyebrow">МАЪЛУМОТИ ИСТИФОДАБАРАНДАГОН</p><h2 id="contact-request-admin-title">Дархостҳои <span>тамос</span></h2></div></header>
      {feedback && <p className={`feedback ${feedback.error ? "feedback-error" : "feedback-success"}`} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {isLoading ? <p role="status">Дархостҳо бор шуда истодаанд…</p> : requests.length ? (
        <div className="contact-request-list">
          {requests.map((request) => (
            <article className="contact-request-card" key={request.id}>
              <div className="contact-request-card-heading">
                <h3>{request.firstName} {request.lastName}</h3>
                <time dateTime={request.createdAt}>{new Date(request.createdAt).toLocaleString("tg-TJ")}</time>
              </div>
              <p><strong>Telegram:</strong> {request.telegramNumber}</p>
              <p><strong>WhatsApp:</strong> {request.whatsappNumber}</p>
              <button className="button button-secondary" type="button" onClick={() => void remove(request.id)}>Нест кардан</button>
            </article>
          ))}
        </div>
      ) : <p className="public-empty">Ҳоло дархости тамос нест.</p>}
    </section>
  );
}

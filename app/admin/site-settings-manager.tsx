"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { ActivationPlan, PricingPlan, SocialLink, SocialPlatform } from "../lib/site-features-store";

type SiteSettings = { socials: SocialLink[]; pricing: PricingPlan[] };
const platforms: SocialPlatform[] = ["tiktok", "instagram", "telegram", "whatsapp", "twitch"];
const plans: ActivationPlan[] = ["FREE", "STANDARD", "PREMIUM"];
const names: Record<SocialPlatform, string> = { tiktok: "TikTok", instagram: "Instagram", telegram: "Telegram", whatsapp: "WhatsApp", twitch: "Twitch" };
const platformHosts: Record<SocialPlatform, string> = { tiktok: "tiktok.com", instagram: "instagram.com", telegram: "t.me", whatsapp: "wa.me", twitch: "twitch.tv" };

export default function SiteSettingsManager() {
  const [settings, setSettings] = useState<SiteSettings>({ socials: [], pricing: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/site-settings", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as SiteSettings & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Танзимот хонда нашуд.");
        if (active) setSettings(result);
      })
      .catch((error: unknown) => {
        if (active) setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
      })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, []);

  function updateSocial(platform: SocialPlatform, changes: Partial<SocialLink>) {
    setSettings((current) => ({
      ...current,
      socials: current.socials.map((social) => social.platform === platform ? { ...social, ...changes } : social),
    }));
  }

  function updatePrice(plan: ActivationPlan, value: string) {
    const price = value.trim() === "" ? null : Number(value);
    setSettings((current) => ({
      ...current,
      pricing: current.pricing.map((item) => item.plan === plan ? { ...item, price: Number.isFinite(price) ? price : null } : item),
    }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/site-settings", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const result = await response.json() as SiteSettings & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Танзимотро нигоҳ доштан нашуд.");
      setSettings(result);
      setFeedback({ text: "Истинодҳо ва нархҳо дар сервер нигоҳ дошта шуданд.", error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="workspace feature-admin-section" aria-labelledby="site-settings-title">
      <header className="admin-heading">
        <div><p className="public-eyebrow">ИДОРАКУНИИ СОМОНА</p><h2 id="site-settings-title">Шабакаҳои иҷтимоӣ ва <span>нархнома</span></h2></div>
      </header>
      {isLoading ? <p role="status">Танзимот бор шуда истодаанд…</p> : (
        <form className="feature-admin-form" onSubmit={save}>
          <div className="feature-admin-subheading"><h3>Шабакаҳои иҷтимоӣ</h3><p>Истинод бояд HTTPS ва аз домени худи платформа бошад.</p></div>
          <div className="social-admin-grid">
            {platforms.map((platform) => {
              const social = settings.socials.find((item) => item.platform === platform);
              if (!social) return null;
              return (
                <fieldset className="social-admin-card" key={platform}>
                  <legend>{names[platform]}</legend>
                  <label>Username ё номи аккаунт<input value={social.username} maxLength={64} onChange={(event) => updateSocial(platform, { username: event.target.value })} placeholder="@username" /></label>
                  <label>Пайванди мустақим<input type="url" value={social.url} maxLength={500} onChange={(event) => updateSocial(platform, { url: event.target.value })} placeholder={`https://${platformHosts[platform]}/username`} /></label>
                  <div className="social-admin-options">
                    <label className="feature-checkbox"><input type="checkbox" checked={social.enabled} onChange={(event) => updateSocial(platform, { enabled: event.target.checked })} /> Фаъол</label>
                    <label>Тартиб<select value={social.sortOrder} onChange={(event) => updateSocial(platform, { sortOrder: Number(event.target.value) })}>
                       {platforms.map((_, order) => <option value={order} key={order}>{order + 1}</option>)}
                    </select></label>
                  </div>
                </fieldset>
              );
            })}
          </div>

          <div className="feature-admin-subheading"><h3>Нархнома (сомонӣ)</h3><p>Нархро холӣ гузоред, агар ҳоло муайян нашуда бошад. Пардохт фаъол нест.</p></div>
          <div className="plan-price-admin-grid">
            {plans.map((plan) => {
              const item = settings.pricing.find((candidate) => candidate.plan === plan);
              return <label className="plan-price-admin-card" key={plan}><span>{plan}</span>
                <input type="number" min="0" max="100000000" step="0.01" value={item?.price ?? ""} onChange={(event) => updatePrice(plan, event.target.value)} placeholder={plan === "FREE" ? "0" : "Нарх таъин нашудааст"} />
              </label>;
            })}
          </div>
          <div className="feature-admin-actions"><button className="button button-primary" type="submit" disabled={isSaving}>{isSaving ? "Нигоҳ дошта мешавад…" : "Нигоҳ доштани танзимот"}</button></div>
          {feedback && <p className={`feedback ${feedback.error ? "feedback-error" : "feedback-success"}`} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
        </form>
      )}
    </section>
  );
}

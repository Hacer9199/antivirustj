"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { PricingPlan, SocialLink } from "./lib/site-features-store";
import { useLanguage, type Locale } from "./i18n";

type PublicSettings = { socials: SocialLink[]; pricing: PricingPlan[] };
type ContactForm = { firstName: string; lastName: string; telegramNumber: string; whatsappNumber: string };

const copy = {
  tg: {
    language: "Забон", socialKicker: "МОРО ПАЙГИРӢ КУНЕД", socialTitle: "Шабакаҳои иҷтимоӣ", socialDescription: "Дар шабакаҳои расмии мо навигариҳоро бинед.",
    missingAccount: "Аккаунт ҳанӯз танзим нашудааст", open: "Кушодан", socialUnavailable: "Истинод дастрас нест",
    pricingKicker: "НАҚШАҲОИ ИСТИФОДА", pricingTitle: "Нархнома", pricingDescription: "Нақшаи мувофиқро интихоб кунед. Пардохти онлайн ҳоло фаъол нест.",
    priceUnset: "Нарх муайян нашудааст", free: "Бепул", perMonth: "сомонӣ", features: {
      FREE: ["Дастрасӣ ба имкониятҳои ройгон", "Боргирии файлҳои дастрас", "Истифодаи функсияҳои асосӣ"],
      STANDARD: ["Имкониятҳои иловагӣ", "Дастрасии васеъ", "Дастгирии истифодабаранда"],
      PREMIUM: ["Ҳамаи имкониятҳо", "Хизматрасонии афзалиятнок", "Дастрасӣ ба функсияҳои Premium"],
    },
    contactTitle: "Маълумот барои тамос", contactDescription: "Ном, насаб ва рақамҳои Telegram ва WhatsApp-ро ворид кунед. Ин маълумот танҳо ба администратор дастрас мешавад.",
    firstName: "Ном", lastName: "Насаб", telegramNumber: "Рақами Telegram", whatsappNumber: "Рақами WhatsApp",
    submitContact: "Фиристодан", submittingContact: "Фиристода мешавад…", contactSuccess: "Маълумот фиристода шуд. Администратор бо шумо тамос мегирад.", contactError: "Маълумот фиристода нашуд. Баъдтар кӯшиш кунед.",
    loadError: "Маълумоти нақшаҳоро бор кардан нашуд.",
    paymentNote: "Нарх танҳо барои маълумот аст; пардохт ё обунаи автоматӣ иҷро намешавад.",
  },
  ru: {
    language: "Язык", socialKicker: "ПОДПИСЫВАЙТЕСЬ", socialTitle: "Социальные сети", socialDescription: "Следите за новостями в наших официальных сетях.",
    missingAccount: "Аккаунт ещё не настроен", open: "Открыть", socialUnavailable: "Ссылка недоступна",
    pricingKicker: "ПЛАНЫ ДОСТУПА", pricingTitle: "Тарифы", pricingDescription: "Выберите подходящий план. Онлайн-оплата пока не подключена.",
    priceUnset: "Цена не указана", free: "Бесплатно", perMonth: "сомони", features: {
      FREE: ["Доступ к бесплатным возможностям", "Загрузка доступных файлов", "Основные функции"],
      STANDARD: ["Дополнительные возможности", "Расширенный доступ", "Поддержка пользователей"],
      PREMIUM: ["Все возможности", "Приоритетное обслуживание", "Доступ к функциям Premium"],
    },
    contactTitle: "Контактные данные", contactDescription: "Укажите имя, фамилию и номера Telegram и WhatsApp. Эти данные доступны только администратору.",
    firstName: "Имя", lastName: "Фамилия", telegramNumber: "Номер Telegram", whatsappNumber: "Номер WhatsApp",
    submitContact: "Отправить", submittingContact: "Отправка…", contactSuccess: "Данные отправлены. Администратор свяжется с вами.", contactError: "Не удалось отправить данные. Попробуйте позже.",
    loadError: "Не удалось загрузить тарифы.",
    paymentNote: "Цены указаны для информации; оплата и автоматическая подписка не выполняются.",
  },
  en: {
    language: "Language", socialKicker: "FOLLOW OUR CHANNELS", socialTitle: "Social media", socialDescription: "Get updates from our official social accounts.",
    missingAccount: "Account is not configured yet", open: "Open", socialUnavailable: "Link unavailable",
    pricingKicker: "ACCESS PLANS", pricingTitle: "Pricing", pricingDescription: "Choose a plan. Online payments are not enabled.",
    priceUnset: "Price not set", free: "Free", perMonth: "TJS", features: {
      FREE: ["Access to free features", "Download available files", "Use core features"],
      STANDARD: ["Additional features", "Expanded access", "User support"],
      PREMIUM: ["All features", "Priority service", "Access to Premium features"],
    },
    contactTitle: "Contact information", contactDescription: "Enter your first name, last name, and Telegram and WhatsApp numbers. Only the administrator can view these details.",
    firstName: "First name", lastName: "Last name", telegramNumber: "Telegram number", whatsappNumber: "WhatsApp number",
    submitContact: "Send", submittingContact: "Sending…", contactSuccess: "Your details were sent. The administrator will contact you.", contactError: "Could not send your details. Please try again later.",
    loadError: "Could not load plan information.",
    paymentNote: "Prices are informational only; no payment or automatic subscription is processed.",
  },
} as const;

function TikTokMark() {
  return <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#25f4ee" d="M18.5 3h5.1c.3 2.8 1.8 4.9 5.4 5.7v5.1a14 14 0 0 1-5.3-1.6v9.2A9.1 9.1 0 1 1 15 12.3c.6 0 1.2.1 1.8.2v5.3a4.1 4.1 0 1 0 1.7 3.4z"/><path fill="#fe2c55" d="M16.5 5h5.1c.3 2.8 1.8 4.9 5.4 5.7v5.1a14 14 0 0 1-5.3-1.6v9.2A9.1 9.1 0 1 1 13 14.3c.6 0 1.2.1 1.8.2v5.3a4.1 4.1 0 1 0 1.7 3.4z"/><path fill="#111" d="M17.5 4h5.1c.3 2.8 1.8 4.9 5.4 5.7v5.1a14 14 0 0 1-5.3-1.6v9.2A9.1 9.1 0 1 1 14 13.3c.6 0 1.2.1 1.8.2v5.3a4.1 4.1 0 1 0 1.7 3.4z"/></svg>;
}

function InstagramMark() {
  return <svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="instagram-gradient" x1="0" y1="1" x2="1" y2="0"><stop stopColor="#ffbd43"/><stop offset=".48" stopColor="#e1306c"/><stop offset="1" stopColor="#833ab4"/></linearGradient></defs><rect x="3" y="3" width="26" height="26" rx="8" fill="url(#instagram-gradient)"/><rect x="9" y="9" width="14" height="14" rx="4" fill="none" stroke="white" strokeWidth="2.2"/><circle cx="16" cy="16" r="3.4" fill="none" stroke="white" strokeWidth="2.2"/><circle cx="23" cy="9.5" r="1.3" fill="white"/></svg>;
}

function TelegramMark() {
  return <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#229ed9"/><path fill="white" d="m7.2 15.3 16.4-6.1c.8-.3 1.4.2 1.1 1.3l-2.8 13.2c-.2.9-.8 1.1-1.6.7l-4.5-3.3-2.2 2.1c-.2.2-.4.4-.8.4l.3-4.6 8.4-7.6c.4-.4-.1-.6-.6-.3L10.1 18l-4.4-1.4c-1-.3-1-1 .2-1.3z"/></svg>;
}

function WhatsAppMark() {
  return <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#25d366" d="M16 2.5a13.3 13.3 0 0 0-11.4 20.2L3 29l6.5-1.7A13.5 13.5 0 1 0 16 2.5z"/><path fill="white" d="M22.8 19.2c-.4-.2-2.3-1.1-2.7-1.2-.4-.1-.6-.2-.9.2-.3.4-1 1.2-1.2 1.4-.2.3-.4.3-.8.1-.4-.2-1.6-.6-3-1.9-1.1-1-1.9-2.2-2.1-2.6-.2-.4 0-.6.2-.8.2-.2.4-.4.6-.7.2-.2.2-.4.4-.6.1-.3 0-.5 0-.7-.1-.2-.9-2.1-1.2-2.8-.3-.7-.6-.6-.9-.6h-.8c-.3 0-.7.1-1.1.5-.4.4-1.4 1.3-1.4 3.2s1.5 3.7 1.7 4c.2.3 2.9 4.5 7 6.3 1 .4 1.8.7 2.4.8 1 .3 1.9.2 2.6.1.8-.1 2.3-.9 2.6-1.8.3-.9.3-1.7.2-1.8-.1-.2-.4-.3-.8-.5z"/></svg>;
}

function TwitchMark() {
  return <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#9146ff" d="M5 3h24v17l-7 7h-5l-4 4v-4H7V7z"/><path fill="white" d="M10 8h3v9h-3zm9 0h3v9h-3z"/><path fill="#9146ff" d="M11 5h3v3h-3zm9 0h3v3h-3z"/></svg>;
}

function socialName(platform: SocialLink["platform"]) {
  if (platform === "tiktok") return "TikTok";
  if (platform === "instagram") return "Instagram";
  if (platform === "telegram") return "Telegram";
  if (platform === "whatsapp") return "WhatsApp";
  return "Twitch";
}

function socialMark(platform: SocialLink["platform"]) {
  if (platform === "tiktok") return <TikTokMark />;
  if (platform === "instagram") return <InstagramMark />;
  if (platform === "telegram") return <TelegramMark />;
  if (platform === "whatsapp") return <WhatsAppMark />;
  return <TwitchMark />;
}

export default function SiteFeatures() {
  const { locale, setLocale } = useLanguage();
  const [settings, setSettings] = useState<PublicSettings>({ socials: [], pricing: [] });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsError, setSettingsError] = useState(false);
  const [contactForm, setContactForm] = useState<ContactForm>({ firstName: "", lastName: "", telegramNumber: "", whatsappNumber: "" });
  const [isSubmittingContact, setIsSubmittingContact] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const text = copy[locale];

  useEffect(() => {
    let active = true;
    fetch("/api/site-settings", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as PublicSettings & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "settings");
        if (active) setSettings({ socials: result.socials ?? [], pricing: result.pricing ?? [] });
      })
      .catch(() => { if (active) setSettingsError(true); })
      .finally(() => { if (active) setSettingsLoaded(true); });
    return () => { active = false; };
  }, []);

  async function submitContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setIsSubmittingContact(true);
    try {
      const response = await fetch("/api/contact-requests", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contactForm),
      });
      const result = await response.json() as { success?: boolean };
      if (!response.ok || !result.success) throw new Error("contact");
      setContactForm({ firstName: "", lastName: "", telegramNumber: "", whatsappNumber: "" });
      setFeedback({ text: text.contactSuccess, error: false });
    } catch {
      setFeedback({ text: text.contactError, error: true });
    } finally {
      setIsSubmittingContact(false);
    }
  }

  const formatPrice = (plan: PricingPlan) => {
    if (plan.price === null) return text.priceUnset;
    if (plan.plan === "FREE" && plan.price === 0) return text.free;
    return new Intl.NumberFormat(locale === "tg" ? "tg-TJ" : locale === "ru" ? "ru-RU" : "en-US", {
      style: "currency", currency: plan.currency, maximumFractionDigits: 2,
    }).format(plan.price);
  };

  return (
    <>
      <section className="site-feature-section social-media-section" id="social-media" aria-labelledby="social-media-title">
        <div className="feature-section-heading">
          <div>
            <p className="public-eyebrow">{text.socialKicker}</p>
            <h2 id="social-media-title">{text.socialTitle}</h2>
            <p>{text.socialDescription}</p>
          </div>
          <label className="feature-language">{text.language}
            <select value={locale} onChange={(event) => setLocale(event.target.value as Locale)} aria-label={text.language}>
              <option value="tg">Тоҷикӣ</option><option value="ru">Русский</option><option value="en">English</option>
            </select>
          </label>
        </div>
        {settingsError ? <p className="public-empty" role="alert">{text.loadError}</p> : (
          <div className="social-media-grid" aria-live="polite">
            {settings.socials.map((social) => (
              <article className={`social-media-card social-${social.platform}`} key={social.platform}>
                <span className="social-media-mark">{socialMark(social.platform)}</span>
                <div className="social-media-copy">
                  <h3>{socialName(social.platform)}</h3>
                  <p>{social.username ? social.username.replace(/^@/, "@") : text.missingAccount}</p>
                </div>
                {social.url ? <a className="social-media-open" href={social.url} target="_blank" rel="noopener noreferrer">{text.open}<span aria-hidden="true">↗</span></a>
                  : <span className="social-media-disabled" aria-disabled="true">{text.socialUnavailable}</span>}
              </article>
            ))}
            {settingsLoaded && settings.socials.length === 0 && <p className="public-empty">{text.loadError}</p>}
          </div>
        )}
      </section>

      <section className="site-feature-section pricing-section" id="pricing" aria-labelledby="pricing-title">
        <div className="feature-section-heading">
          <div>
            <p className="public-eyebrow">{text.pricingKicker}</p>
            <h2 id="pricing-title">{text.pricingTitle}</h2>
            <p>{text.pricingDescription}</p>
          </div>
        </div>
        {settingsError ? <p className="public-empty" role="alert">{text.loadError}</p> : (
          <div className="pricing-plan-grid">
            {(["FREE", "STANDARD", "PREMIUM"] as const).map((plan) => {
              const details = settings.pricing.find((item) => item.plan === plan) ?? { plan, price: null, currency: "TJS" as const };
              return (
                <article className={`pricing-plan-card pricing-${plan.toLowerCase()}`} key={plan}>
                  <p className="pricing-plan-label">{plan}</p>
                  <p className="pricing-plan-price">{formatPrice(details)}{details.price !== null && details.price > 0 && <span> / {text.perMonth}</span>}</p>
                  <ul>{text.features[plan].map((feature) => <li key={feature}><span aria-hidden="true">✓</span>{feature}</li>)}</ul>
                </article>
              );
            })}
          </div>
        )}
        <p className="pricing-payment-note">{text.paymentNote}</p>
        <div className="contact-request-panel" id="contact">
          <div className="contact-request-copy">
            <p className="contact-request-title">{text.contactTitle}</p>
            <p>{text.contactDescription}</p>
          </div>
          <form className="contact-form" onSubmit={submitContact}>
            <div className="contact-form-grid">
              <label htmlFor="contact-first-name">{text.firstName}
                <input id="contact-first-name" name="firstName" autoComplete="given-name" maxLength={80} value={contactForm.firstName}
                  onChange={(event) => setContactForm((current) => ({ ...current, firstName: event.target.value }))} required />
              </label>
              <label htmlFor="contact-last-name">{text.lastName}
                <input id="contact-last-name" name="lastName" autoComplete="family-name" maxLength={80} value={contactForm.lastName}
                  onChange={(event) => setContactForm((current) => ({ ...current, lastName: event.target.value }))} required />
              </label>
              <label htmlFor="contact-telegram">{text.telegramNumber}
                <input id="contact-telegram" name="telegramNumber" type="tel" inputMode="tel" autoComplete="tel" maxLength={25} value={contactForm.telegramNumber}
                  onChange={(event) => setContactForm((current) => ({ ...current, telegramNumber: event.target.value }))} placeholder="+992 …" required />
              </label>
              <label htmlFor="contact-whatsapp">{text.whatsappNumber}
                <input id="contact-whatsapp" name="whatsappNumber" type="tel" inputMode="tel" autoComplete="tel" maxLength={25} value={contactForm.whatsappNumber}
                  onChange={(event) => setContactForm((current) => ({ ...current, whatsappNumber: event.target.value }))} placeholder="+992 …" required />
              </label>
            </div>
            <button type="submit" disabled={isSubmittingContact}>{isSubmittingContact ? text.submittingContact : text.submitContact}</button>
          </form>
          {feedback && <p className={`contact-feedback ${feedback.error ? "is-error" : "is-success"}`} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
        </div>
      </section>
    </>
  );
}

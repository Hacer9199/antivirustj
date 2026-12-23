"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatDate, formatFileSize, translate, useLanguage } from "../i18n";

type AppPlatform = "android" | "ios";
type PublishedApp = {
  id: string;
  platform: AppPlatform;
  name: string;
  description: string;
  version: string;
  category: string;
  package?: { kind: "apk" | "aab"; size: number };
  icon?: { id: string; name: string };
  screenshots: Array<{ id: string; name: string }>;
  appStoreUrl: string;
  testFlightUrl: string;
  createdAt: string;
};

type ApiResponse = { apps?: PublishedApp[]; error?: string };
type PlatformFilter = "all" | AppPlatform;

function PlatformMark({ platform }: { platform: AppPlatform }) {
  if (platform === "android") {
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M8.2 12.2a7.8 7.8 0 0 1 15.6 0v8.2H8.2z" />
        <path d="m10.5 6.7-2-2.6M21.5 6.7l2-2.6M5.5 13.5v7m21-7v7M11.5 22v4m9-4v4M10 15h.1m11.8 0h.1" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M20.8 16.8c0-3.1 2.5-4.6 2.6-4.7a5.7 5.7 0 0 0-4.5-2.4c-1.9-.2-3.7 1.1-4.7 1.1s-2.5-1.1-4.1-1.1a6.1 6.1 0 0 0-5.1 3.1c-2.2 3.8-.6 9.4 1.6 12.5 1.1 1.5 2.3 3.2 4 3.1 1.6-.1 2.2-1 4.1-1s2.5 1 4.1 1c1.7 0 2.8-1.5 3.8-3.1a14 14 0 0 0 1.7-3.5 5.5 5.5 0 0 1-3.5-5Z" />
      <path d="M18.1 6.8a5.5 5.5 0 0 0 1.3-4 5.7 5.7 0 0 0-3.7 1.9 5.2 5.2 0 0 0-1.4 3.9 4.8 4.8 0 0 0 3.8-1.8Z" />
    </svg>
  );
}

function AppCard({ app, locale }: { app: PublishedApp; locale: "tg" | "ru" | "en" }) {
  const t = (text: string) => translate(locale, text);
  const isAndroid = app.platform === "android";
  return (
    <article className={`public-app-card ${isAndroid ? "is-android" : "is-ios"}`}>
      <div className="public-app-card-head">
        {app.icon ? (
          <Image className="public-app-icon-image" src={`/api/apps/assets/${encodeURIComponent(app.icon.id)}`} alt={`${locale === "ru" ? "Логотип" : locale === "en" ? "Logo" : "Логотипи"} ${app.name}`} width={58} height={58} unoptimized />
        ) : (
          <span className="public-app-icon"><PlatformMark platform={app.platform} /></span>
        )}
        <span className="public-app-platform">{isAndroid ? "ANDROID APP" : "iOS · IPHONE / IPAD"}</span>
      </div>
      <p className="public-app-category">{app.category}</p>
      <h3>{app.name}</h3>
      <p className="public-app-description">{app.description || t("Тавсиф ҳоло илова нашудааст.")}</p>
      <div className="public-app-meta">
        <span>{t("Версия ")}<strong>{app.version}</strong></span>
         {isAndroid && app.package && <span>{app.package.kind.toUpperCase()} · <strong>{formatFileSize(locale, app.package.size)}</strong></span>}
        <time dateTime={app.createdAt}>{formatDate(locale, app.createdAt)}</time>
      </div>
      {app.screenshots.length > 0 && (
        <div className="public-app-screenshots" aria-label={`${t("Скриншотҳои ")}${app.name}`}>
          {app.screenshots.map((screenshot) => (
            <Image key={screenshot.id} src={`/api/apps/assets/${encodeURIComponent(screenshot.id)}`} alt={screenshot.name} width={92} height={132} unoptimized />
          ))}
        </div>
      )}
      <div className="public-app-actions">
        {isAndroid ? (
          app.package?.kind === "apk" ? (
              <a className="public-app-download" href={`/api/apps/${encodeURIComponent(app.id)}/download`}>
              {locale === "ru" ? "СКАЧАТЬ APK" : locale === "en" ? "DOWNLOAD APK" : "ЗЕРКАШИИ APK"} <span aria-hidden="true">↓</span>
            </a>
          ) : (
            <span className="public-app-coming">{t("AAB барои Google Play · APK дастрас нест")}</span>
          )
        ) : (
          <>
            {app.appStoreUrl && (
              <a className="public-app-store" href={app.appStoreUrl} target="_blank" rel="noopener noreferrer">
                {locale === "ru" ? "СКАЧАТЬ В APP STORE" : locale === "en" ? "DOWNLOAD ON APP STORE" : "БОРГИРИИ APP STORE"} <span aria-hidden="true">↗</span>
              </a>
            )}
            {app.testFlightUrl && (
              <a className="public-app-testflight" href={app.testFlightUrl} target="_blank" rel="noopener noreferrer">TestFlight <span aria-hidden="true">↗</span></a>
            )}
            {!app.appStoreUrl && !app.testFlightUrl && <span className="public-app-coming">{t("Coming Soon")}</span>}
          </>
        )}
      </div>
    </article>
  );
}

export default function AppDirectory({ featured = false }: { featured?: boolean }) {
  const { locale } = useLanguage();
  const t = (text: string) => translate(locale, text);
  const [apps, setApps] = useState<PublishedApp[]>([]);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/apps", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as ApiResponse;
        if (!response.ok) throw new Error(result.error ?? "Феҳристи барномаҳоро бор кардан нашуд.");
        if (active) setApps(result.apps ?? []);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Сервер дастрас нест.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredApps = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return apps.filter((app) => (platform === "all" || app.platform === platform) &&
      `${app.name} ${app.description} ${app.category}`.toLocaleLowerCase().includes(normalizedQuery));
  }, [apps, platform, query]);
  const shownApps = featured ? filteredApps.slice(0, 6) : filteredApps;

  return (
    <section className={`public-apps ${featured ? "public-apps-featured" : "public-apps-page"}`} id={featured ? "apps" : undefined} aria-labelledby={featured ? "home-apps-title" : "apps-page-title"}>
      <div className="public-section-heading">
        <div>
          <p className="public-eyebrow">{t("ANDROID & APPLE")}</p>
          <h2 id={featured ? "home-apps-title" : "apps-page-title"}>{featured ? <>{t("Барномаҳо ")}<span>{t("барои дастгоҳҳои шумо.")}</span></> : <>{t("Барномаҳои ")}<span>{t("мобилӣ.")}</span></>}</h2>
        </div>
         {featured ? <Link className="public-apps-more" href="/apps">{locale === "ru" ? "Все приложения" : locale === "en" ? "All apps" : "Ҳамаи барномаҳо"} <span aria-hidden="true">↗</span></Link> : <p>{t("Барномаҳои нашршуда бо версия ва андоза нишон дода мешаванд.")}</p>}
      </div>
      <div className="public-app-toolbar">
        <label className="public-search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Ҷустуҷӯи барнома...")} aria-label={t("Ҷустуҷӯи барномаҳо")} />
        </label>
        <div className="public-app-filters" role="group" aria-label={t("Филтр аз рӯи платформа")}>
          <button type="button" className={platform === "all" ? "active" : ""} onClick={() => setPlatform("all")}>{t("Ҳама")}</button>
          <button type="button" className={platform === "android" ? "active android-filter" : "android-filter"} onClick={() => setPlatform("android")}><PlatformMark platform="android" /> Android Apps</button>
          <button type="button" className={platform === "ios" ? "active ios-filter" : "ios-filter"} onClick={() => setPlatform("ios")}><PlatformMark platform="ios" /> iOS Apps</button>
        </div>
      </div>
      {isLoading ? (
        <div className="public-empty" role="status">{t("Барномаҳо бор шуда истодаанд…")}</div>
      ) : error ? (
          <div className="public-empty" role="alert">{t(error)}</div>
      ) : apps.length === 0 ? (
        <div className="public-empty">{t("Ҳоло барномаи нашршуда нест.")}</div>
      ) : shownApps.length > 0 ? (
        <div className="public-app-grid" aria-live="polite">{shownApps.map((app) => <AppCard key={app.id} app={app} locale={locale} />)}</div>
      ) : (
        <div className="public-empty" role="status">{t("Барнома ёфт нашуд. Филтр ё ҷустуҷӯро дигар кунед.")}</div>
      )}
      {featured && filteredApps.length > shownApps.length && <Link className="public-apps-more-bottom" href="/apps">{t("Дидани ")}{filteredApps.length - shownApps.length}{t(" барномаи дигар")} <span aria-hidden="true">→</span></Link>}
    </section>
  );
}

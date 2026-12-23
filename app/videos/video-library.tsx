"use client";

import { useEffect, useMemo, useState } from "react";
import VideoCard, { type PublishedVideo } from "./video-card";
import PublicHeader from "../public-header";
import { translate, useLanguage } from "../i18n";

export default function VideoLibrary() {
  const { locale } = useLanguage();
  const t = (text: string) => translate(locale, text);
  const [videos, setVideos] = useState<PublishedVideo[]>([]);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/videos", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { videos?: PublishedVideo[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Рӯйхати видеоҳоро бор кардан нашуд.");
        if (active) setVideos(result.videos ?? []);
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

  const filteredVideos = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return videos.filter((video) => video.title.toLocaleLowerCase().includes(normalizedQuery));
  }, [videos, query]);

  return (
    <main className="public-shell">
      <PublicHeader page="videos" />

      <section className="public-videos video-library-page" aria-labelledby="video-library-title">
        <div className="public-section-heading">
          <div>
            <p className="public-eyebrow">{t("КИТОБХОНАИ МУЛТИМЕДИА")}</p>
            <h1 id="video-library-title">{t("Ҳамаи ")}<span>{t("видеоҳо.")}</span></h1>
          </div>
          <p>{t("Видеоҳои нашршуда бо тартиби навтарин аввал нишон дода мешаванд.")}</p>
        </div>
        <label className="public-search video-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Ҷустуҷӯи видео аз рӯи ном...")}
            aria-label={t("Ҷустуҷӯи видео аз рӯи ном")}
          />
        </label>
        {isLoading ? (
          <div className="public-empty" role="status">{t("Видеоҳо бор шуда истодаанд…")}</div>
        ) : error ? (
          <div className="public-empty" role="alert">{t(error)}</div>
        ) : videos.length === 0 ? (
          <div className="public-empty">{t("Ҳоло видеои нашршуда нест.")}</div>
        ) : filteredVideos.length > 0 ? (
          <div className="public-video-grid">
            {filteredVideos.map((video) => <VideoCard key={video.id} video={video} />)}
          </div>
        ) : (
          <div className="public-empty" role="status">{t("Видео ёфт нашуд. Номи дигарро ҷустуҷӯ кунед.")}</div>
        )}
      </section>

      <footer className="public-footer"><span>© 2026 MAHMADALI SECURITY ULTIMATE</span><span>{t("Видеоҳои нашршудаи MAHMADALI SECURITY ULTIMATE")}</span></footer>
    </main>
  );
}

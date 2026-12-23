"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import VideoCard, { type PublishedVideo } from "./videos/video-card";
import AppDirectory from "./apps/app-directory";
import SiteFeatures from "./site-features";
import PublicHeader from "./public-header";
import { formatDate, formatFileSize, translate, useLanguage } from "./i18n";

type UploadedProgram = {
  id: string;
  name: string;
  title: string;
  description: string;
  category: string;
  size: number;
  createdAt: string;
};

type PublishedPost = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  image?: { id: string; name: string };
  attachment?: { id: string; name: string; size: number };
};

export default function PublicCatalog() {
  const { locale } = useLanguage();
  const t = (text: string) => translate(locale, text);
  const [query, setQuery] = useState("");
  const [programs, setPrograms] = useState<UploadedProgram[]>([]);
  const [programsLoading, setProgramsLoading] = useState(true);
  const [programsError, setProgramsError] = useState("");
  const [publishedPosts, setPublishedPosts] = useState<PublishedPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [postsError, setPostsError] = useState("");
  const [videos, setVideos] = useState<PublishedVideo[]>([]);
  const [videosLoading, setVideosLoading] = useState(true);
  const [videosError, setVideosError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/programs", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { programs?: UploadedProgram[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Феҳристи барномаҳоро бор кардан нашуд.");
        if (active) setPrograms(result.programs ?? []);
      })
      .catch((error: unknown) => {
        if (active) setProgramsError(error instanceof Error ? error.message : "Сервер дастрас нест.");
      })
      .finally(() => {
        if (active) setProgramsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/videos", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { videos?: PublishedVideo[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Видеоҳои нашршударо хондан нашуд.");
        if (active) setVideos(result.videos ?? []);
      })
      .catch((error: unknown) => {
        if (active) setVideosError(error instanceof Error ? error.message : "Сервер дастрас нест.");
      })
      .finally(() => {
        if (active) setVideosLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/posts", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { posts?: PublishedPost[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Постҳои нашршударо хондан нашуд.");
        if (active) setPublishedPosts(result.posts ?? []);
      })
      .catch((error: unknown) => {
        if (active) setPostsError(error instanceof Error ? error.message : "Сервер дастрас нест.");
      })
      .finally(() => {
        if (active) setPostsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visiblePrograms = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return programs.filter((program) => program.title.toLocaleLowerCase().includes(normalizedQuery));
  }, [programs, query]);

  return (
    <main className="public-shell">
      <PublicHeader page="home" />

      <section className="public-hero">
        <div className="public-hero-copy">
          <p className="public-eyebrow">{t("ФЕҲРИСТИ МАРКАЗОНИДА")}</p>
          <h1>{t("Муҳофизати рақамии ")}<span>{t("боэътимод.")}</span></h1>
          <p>{t("Нармафзори муфидро пайдо кунед ва маълумоти онро дар як ҷо бинед.")}</p>
          <a className="public-hero-button" href="#library">{t("Дидани феҳрист")} <span aria-hidden="true">↓</span></a>
        </div>
        <div className="public-shield" aria-hidden="true" />
      </section>

      <section className="public-stats" aria-label={t("Омори феҳрист")}>
        <div><strong>{programs.length}</strong><span>{t("барнома дар феҳрист")}</span></div>
        <div><strong>100%</strong><span>{t("интихоб аз ҷониби шумо")}</span></div>
        <p><span className="public-status-dot" /> {t("Бехатарӣ аз интихоби шумо оғоз мешавад")}</p>
      </section>

      <AppDirectory featured />

      <section className="public-library" id="library">
        <div className="public-section-heading">
          <div>
            <p className="public-eyebrow">{t("ФЕҲРИСТИ НАРМАФЗОР")}</p>
            <h2>{t("Ҳама чиз дар ")}<span>{t("як ҷо.")}</span></h2>
          </div>
          <p>{t("Барномаҳои боршудаи админро пайдо кунед ва мустақиман зеркашӣ намоед.")}</p>
        </div>
        <div className="public-toolbar">
          <label className="public-search">
            <span aria-hidden="true">⌕</span>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Ҷустуҷӯи барнома...")} aria-label={t("Ҷустуҷӯи барнома")} />
          </label>
        </div>
        {programsLoading ? (
          <div className="public-empty" role="status">{t("Барномаҳо бор шуда истодаанд…")}</div>
        ) : programsError ? (
          <div className="public-empty" role="alert">{t(programsError)}</div>
        ) : programs.length === 0 ? (
          <div className="public-empty">{t("Ҳоло барномаи боршуда нест.")}</div>
        ) : visiblePrograms.length > 0 ? (
          <div className="public-program-grid" aria-live="polite">
            {visiblePrograms.map((program) => (
              <article className="public-program-card" key={program.id}>
                <div className="public-program-top">
                  <span className="public-program-icon" aria-hidden="true">{program.title.charAt(0)}</span>
                  <span className="public-category">{program.category}</span>
                </div>
                <h3>{program.title}</h3>
                <p>{program.description || t("Файли барнома барои зеркашӣ.")} · {formatFileSize(locale, program.size)}</p>
                <div className="public-program-bottom"><span>{formatDate(locale, program.createdAt)}</span><strong>{formatFileSize(locale, program.size)}</strong></div>
                <a className="public-download-button" href={`/api/programs/${program.id}`}>{t("Боргирии барнома")} <span aria-hidden="true">↓</span></a>
              </article>
            ))}
          </div>
        ) : (
          <div className="public-empty" role="status">{t("Барнома ёфт нашуд. Калимаи ҷустуҷӯро дигар кунед.")}</div>
        )}
      </section>

      <section className="public-videos" id="latest-videos" aria-labelledby="latest-videos-title">
        <div className="public-section-heading">
          <div>
            <p className="public-eyebrow">{t("НАШРИ АДМИН")}</p>
            <h2 id="latest-videos-title">{t("Видеоҳои ")}<span>{t("охирин.")}</span></h2>
          </div>
          <Link className="public-videos-link" href="/videos">{t("Ҳамаи видеоҳо")} <span aria-hidden="true">↗</span></Link>
        </div>
        {videosLoading ? (
          <div className="public-empty" role="status">{t("Видеоҳои нашршуда бор шуда истодаанд…")}</div>
        ) : videosError ? (
          <div className="public-empty" role="alert">{t(videosError)}</div>
        ) : videos.length === 0 ? (
          <div className="public-empty">{t("Ҳоло видеоҳои нашршуда нестанд.")}</div>
        ) : (
          <div className="public-video-grid">
            {videos.slice(0, 3).map((video) => <VideoCard key={video.id} video={video} />)}
          </div>
        )}
      </section>

      <section className="public-posts" id="posts" aria-labelledby="published-posts-title">
        <div className="public-section-heading">
          <div>
            <p className="public-eyebrow">{t("НАШРИ АДМИН")}</p>
            <h2 id="published-posts-title">{t("Хабарҳо ва ")}<span>{t("маълумот.")}</span></h2>
          </div>
          <p>{t("Постҳои нашршуда аз сервер гирифта мешаванд ва барои ҳамаи меҳмонон дастрасанд.")}</p>
        </div>
        {postsLoading ? (
          <div className="public-empty" role="status">{t("Постҳои нашршуда бор шуда истодаанд…")}</div>
        ) : postsError ? (
          <div className="public-empty" role="alert">{t(postsError)}</div>
        ) : publishedPosts.length === 0 ? (
          <div className="public-empty">{t("Ҳоло постҳои нашршуда нестанд.")}</div>
        ) : (
          <div className="public-post-grid">
            {publishedPosts.map((post) => (
              <article className="public-post-card" key={post.id}>
                {post.image && (
                  <Image
                    className="public-post-image"
                    src={`/api/media/${post.image.id}`}
                    alt={post.image.name}
                    width={720}
                    height={405}
                    unoptimized
                  />
                )}
                <div className="public-post-copy">
                  <p className="public-eyebrow">{formatDate(locale, post.createdAt)}</p>
                  <h3>{post.title}</h3>
                  <p>{post.body}</p>
                  {post.attachment && (
                    <a className="public-post-attachment" href={`/api/media/${post.attachment.id}`}>
                      {t("Боргирии файл: ")}{post.attachment.name}
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <SiteFeatures />

      <section className="public-safety" id="safety">
        <span className="public-safety-icon" aria-hidden="true">✓</span>
        <div><p className="public-eyebrow">{t("АМНИЯТ АЗ ЭЪТИМОД ОҒОЗ МЕШАВАД")}</p><h2>{t("Маълумоти худро ")}<span>{t("бодиққат")}</span>{t(" идора кунед.")}</h2><p>{t("Файлҳои EXE аз ҷониби админ бор мешаванд, аммо сайт онҳоро аз вирус санҷида ё иҷро намекунад. Пеш аз кушодан манбаи файлро санҷед.")}</p></div>
      </section>

      <footer className="public-footer"><span>© 2026 MAHMADALI SECURITY ULTIMATE</span><span>{t("Феҳристи нармафзори муфид")}</span></footer>
    </main>
  );
}

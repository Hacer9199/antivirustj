"use client";

import { useEffect, useState, type FormEvent } from "react";

type VideoStatus = "draft" | "published";
type VideoAsset = { id: string; name: string; mimeType: string; size: number };
type Video = {
  id: string;
  title: string;
  description: string;
  status: VideoStatus;
  video: VideoAsset;
  thumbnail?: VideoAsset;
  createdAt: string;
  updatedAt: string;
};
type ApiResponse = { videos?: Video[]; video?: Video; asset?: VideoAsset; error?: string };

const MAX_VIDEO_SIZE = 1024 * 1024 * 1024;
const MAX_THUMBNAIL_SIZE = 8 * 1024 * 1024;

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} ГБ`;
}

export default function VideoManager() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [editing, setEditing] = useState<Video | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function loadVideos() {
    try {
      const response = await fetch("/api/videos", { credentials: "same-origin", cache: "no-store" });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Рӯйхати видеоҳоро хондан нашуд.");
      setVideos(result.videos ?? []);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/videos", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as ApiResponse;
        if (!response.ok) throw new Error(result.error ?? "Рӯйхати видеоҳоро хондан нашуд.");
        if (active) setVideos(result.videos ?? []);
      })
      .catch((error: unknown) => {
        if (active) setMessage({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function uploadAsset(file: File, kind: "video" | "thumbnail") {
    const query = new URLSearchParams({ kind, filename: file.name });
    const response = await fetch(`/api/videos/assets?${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      credentials: "same-origin",
      body: file,
    });
    const result = (await response.json()) as ApiResponse;
    if (!response.ok || !result.asset) throw new Error(result.error ?? "Файлро бор кардан нашуд.");
    return result.asset;
  }

  async function removeStagedAsset(asset: VideoAsset) {
    await fetch(`/api/videos/assets/${asset.id}`, { method: "DELETE", credentials: "same-origin" }).catch(() => undefined);
  }

  async function saveVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const videoFile = formData.get("video");
    const thumbnailFile = formData.get("thumbnail");
    const title = String(formData.get("title") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const status = String(formData.get("status")) as VideoStatus;

    if (!editing && (!(videoFile instanceof File) || videoFile.size === 0)) {
      setMessage({ text: "Видеоро барои боркунӣ интихоб кунед.", error: true });
      return;
    }
    if (videoFile instanceof File && videoFile.size > MAX_VIDEO_SIZE) {
      setMessage({ text: "Андозаи видео набояд аз 1 ГБ зиёд бошад.", error: true });
      return;
    }
    if (thumbnailFile instanceof File && thumbnailFile.size > MAX_THUMBNAIL_SIZE) {
      setMessage({ text: "Андозаи thumbnail набояд аз 8 МБ зиёд бошад.", error: true });
      return;
    }
    const hasThumbnail = (thumbnailFile instanceof File && thumbnailFile.size > 0) || Boolean(editing?.thumbnail);
    if (status === "published" && !hasThumbnail) {
      setMessage({ text: "Барои нашри видео thumbnail интихоб кунед.", error: true });
      return;
    }

    const stagedAssets: VideoAsset[] = [];
    setIsSaving(true);
    setMessage(null);
    try {
      const uploadedVideo = videoFile instanceof File && videoFile.size > 0 ? await uploadAsset(videoFile, "video") : null;
      if (uploadedVideo) stagedAssets.push(uploadedVideo);
      const uploadedThumbnail = thumbnailFile instanceof File && thumbnailFile.size > 0 ? await uploadAsset(thumbnailFile, "thumbnail") : null;
      if (uploadedThumbnail) stagedAssets.push(uploadedThumbnail);

      const input = {
        title,
        description,
        status,
        ...(uploadedVideo ? { videoAssetId: uploadedVideo.id } : {}),
        ...(uploadedThumbnail ? { thumbnailAssetId: uploadedThumbnail.id } : {}),
      };
      const response = await fetch(editing ? `/api/videos/${editing.id}` : "/api/videos", {
        method: editing ? "PUT" : "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Маълумоти видеоро сабт кардан нашуд.");
      setMessage({ text: editing ? "Тағйироти видео сабт шуд." : "Видео ба сервер бор шуд.", error: false });
      setEditing(null);
      form.reset();
      setIsLoading(true);
      await loadVideos();
    } catch (error) {
      await Promise.all(stagedAssets.map(removeStagedAsset));
      setMessage({ text: error instanceof Error ? error.message : "Видео сабт карда нашуд.", error: true });
    } finally {
      setIsSaving(false);
    }
  }

  async function changeStatus(video: Video, status: VideoStatus) {
    setMessage(null);
    try {
      const response = await fetch(`/api/videos/${video.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Ҳолати видео тағйир дода нашуд.");
      setMessage({ text: status === "published" ? "Видео нашр шуд." : "Видео муваққатан пинҳон шуд.", error: false });
      setIsLoading(true);
      await loadVideos();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Ҳолати видео тағйир дода нашуд.", error: true });
    }
  }

  async function deleteVideo(video: Video) {
    if (!window.confirm(`Видеои «${video.title}»-ро нест мекунед?`)) return;
    setMessage(null);
    try {
      const response = await fetch(`/api/videos/${video.id}`, { method: "DELETE", credentials: "same-origin" });
      const result = (await response.json()) as ApiResponse & { deleted?: boolean };
      if (!response.ok || !result.deleted) throw new Error(result.error ?? "Видео нест карда нашуд.");
      if (editing?.id === video.id) setEditing(null);
      setMessage({ text: "Видео ва файлҳои вобастааш нест карда шуданд.", error: false });
      setIsLoading(true);
      await loadVideos();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Видео нест карда нашуд.", error: true });
    }
  }

  return (
    <section className="site-shell video-manager-shell" aria-labelledby="video-manager-title">
      <div className="workspace video-manager">
        <div className="section-heading">
          <div>
            <p className="eyebrow">МУДИРИЯТИ МУНДАРИҶА</p>
            <h2 id="video-manager-title">Идоракунии видео</h2>
          </div>
          <span className="secure-badge">Боркунӣ дар сервер</span>
        </div>

        <form className="video-form" key={editing?.id ?? "new-video"} onSubmit={saveVideo}>
          <label className="field-label" htmlFor="video-title">Номи видео</label>
          <input id="video-title" name="title" type="text" maxLength={160} required defaultValue={editing?.title ?? ""} />

          <label className="field-label" htmlFor="video-description">Тавсиф</label>
          <textarea id="video-description" name="description" maxLength={3000} rows={4} defaultValue={editing?.description ?? ""} />

          <label className="field-label" htmlFor="video-status">Ҳолат</label>
          <select id="video-status" name="status" defaultValue={editing?.status ?? "draft"}>
            <option value="draft">Нақша — танҳо админ мебинад</option>
            <option value="published">Нашр — барои ҳамаи меҳмонон</option>
          </select>

          <div className="video-upload-grid">
            <div>
              <label className="field-label" htmlFor="video-file">Файли видео (MP4 ё WebM; то 1 ГБ){!editing && " *"}</label>
              <input id="video-file" name="video" type="file" accept="video/mp4,video/webm,.mp4,.webm" required={!editing} />
              {editing && <p className="current-media">Ҳоло: {editing.video.name} ({formatBytes(editing.video.size)}); барои иваз кардан файл интихоб кунед.</p>}
            </div>
            <div>
              <label className="field-label" htmlFor="video-thumbnail">Thumbnail (PNG, JPEG, WEBP ё GIF; то 8 МБ)</label>
              <input id="video-thumbnail" name="thumbnail" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
              {editing?.thumbnail && <p className="current-media">Thumbnail-и ҳозира: {editing.thumbnail.name}; барои иваз кардан тасвири нав интихоб кунед.</p>}
            </div>
          </div>
          <p className="video-upload-note">Барои нашр thumbnail лозим аст. Баъди боркунӣ видео ва маълумоти он дар сервер сабт мешаванд.</p>
          <div className="post-form-actions">
            <button className="button button-primary" type="submit" disabled={isSaving}>
              {isSaving ? "Бор шуда истодааст…" : editing ? "Сабти тағйирот" : "Сабт ва нашри видео"}
            </button>
            {editing && <button className="button button-secondary" type="button" onClick={() => { setEditing(null); setMessage(null); }}>Бекор кардан</button>}
          </div>
        </form>
        {message && <p className={`feedback ${message.error ? "feedback-error" : "feedback-success"}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
      </div>

      <section className="file-list-section video-admin-list" aria-labelledby="saved-videos-title">
        <div className="list-heading">
          <div>
            <p className="eyebrow">ВИДЕОҲОИ СЕРВЕР</p>
            <h2 id="saved-videos-title">Рӯйхати видеоҳо</h2>
          </div>
          <div className="post-list-actions">
            <button className="button button-secondary" type="button" onClick={() => { setIsLoading(true); void loadVideos(); }} disabled={isLoading}>
              {isLoading ? "Навсозӣ…" : "Нав кардани рӯйхат"}
            </button>
            <span className="count-badge">{videos.length} видео</span>
          </div>
        </div>
        {isLoading ? <p className="post-list-empty" role="status">Рӯйхати видеоҳо бор шуда истодааст…</p> : videos.length === 0 ? (
          <p className="post-list-empty">Ҳоло видео бор нашудааст.</p>
        ) : (
          <div className="admin-video-grid">
            {videos.map((video) => (
              <article className="admin-video-card" key={video.id}>
                <video controls playsInline preload="none" poster={video.thumbnail ? `/api/videos/${video.id}/media/thumbnail` : undefined}>
                  <source src={`/api/videos/${video.id}/media/video`} type={video.video.mimeType} />
                </video>
                <div className="admin-video-copy">
                  <div className="admin-post-card-heading">
                    <span className={`post-status-badge ${video.status === "published" ? "is-published" : "is-draft"}`}>
                      {video.status === "published" ? "Нашр шудааст" : "Пинҳон"}
                    </span>
                    <time dateTime={video.updatedAt}>{new Date(video.updatedAt).toLocaleString("tg-TJ")}</time>
                  </div>
                  <h3>{video.title}</h3>
                  <p className="admin-video-description">{video.description || "Тавсиф нест."}</p>
                  <p className="current-media">{video.video.name} · {formatBytes(video.video.size)}</p>
                  <div className="admin-post-actions">
                    <button className="button button-secondary" type="button" onClick={() => { setEditing(video); setMessage(null); }}>Таҳрир</button>
                    <button className="button button-secondary" type="button" onClick={() => void changeStatus(video, video.status === "published" ? "draft" : "published")}>
                      {video.status === "published" ? "Пинҳон кардан" : "Нашр кардан"}
                    </button>
                    <button className="button button-danger" type="button" onClick={() => void deleteVideo(video)}>Нест кардан</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}

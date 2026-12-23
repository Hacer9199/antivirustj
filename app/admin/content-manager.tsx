"use client";

import { useEffect, useState, type FormEvent } from "react";

type PostStatus = "draft" | "published";

type Media = {
  id: string;
  name: string;
  size: number;
};

type Post = {
  id: string;
  title: string;
  body: string;
  status: PostStatus;
  image?: Media;
  attachment?: Media;
  createdAt: string;
  updatedAt: string;
};

type ApiResponse = {
  posts?: Post[];
  post?: Post;
  error?: string;
};

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_ATTACHMENT_SIZE = 25 * 1024 * 1024;

function formatBytes(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} КБ`
    : `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export default function ContentManager() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [editing, setEditing] = useState<Post | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function loadPosts() {
    try {
      const response = await fetch("/api/posts", { credentials: "same-origin", cache: "no-store" });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Постҳоро аз сервер хондан нашуд.");
      setPosts(result.posts ?? []);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/posts", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as ApiResponse;
        if (!response.ok) throw new Error(result.error ?? "Постҳоро аз сервер хондан нашуд.");
        if (active) setPosts(result.posts ?? []);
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

  async function savePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const image = formData.get("image");
    const attachment = formData.get("attachment");
    if (image instanceof File && image.size > MAX_IMAGE_SIZE) {
      setMessage({ text: "Андозаи тасвир набояд аз 8 МБ зиёд бошад.", error: true });
      return;
    }
    if (attachment instanceof File && attachment.size > MAX_ATTACHMENT_SIZE) {
      setMessage({ text: "Андозаи файл набояд аз 25 МБ зиёд бошад.", error: true });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetch(editing ? `/api/posts/${editing.id}` : "/api/posts", {
        method: editing ? "PUT" : "POST",
        credentials: "same-origin",
        body: formData,
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Постро сабт кардан нашуд.");
      setMessage({ text: editing ? "Тағйироти пост сабт шуд." : "Пост сабт шуд.", error: false });
      setEditing(null);
      form.reset();
      setIsLoading(true);
      await loadPosts();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Постро сабт кардан нашуд.", error: true });
    } finally {
      setIsSaving(false);
    }
  }

  async function changeStatus(post: Post, status: PostStatus) {
    setMessage(null);
    try {
      const response = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Ҳолати пост тағйир дода нашуд.");
      setMessage({ text: status === "published" ? "Пост нашр шуд." : "Пост аз нашр гирифта шуд.", error: false });
      setIsLoading(true);
      await loadPosts();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Ҳолати пост тағйир дода нашуд.", error: true });
    }
  }

  async function removePost(post: Post) {
    if (!window.confirm("Шумо мутмаин ҳастед, ки ин постро нест кардан мехоҳед?")) return;
    setMessage(null);
    try {
      const response = await fetch(`/api/posts/${post.id}`, { method: "DELETE", credentials: "same-origin" });
      const result = (await response.json()) as { deleted?: boolean; error?: string };
      if (!response.ok || !result.deleted) throw new Error(result.error ?? "Пост нест карда нашуд.");
      if (editing?.id === post.id) setEditing(null);
      setMessage({ text: "Пост бомуваффақият нест карда шуд", error: false });
      setIsLoading(true);
      await loadPosts();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Пост нест карда нашуд.", error: true });
    }
  }

  return (
    <main className="site-shell content-manager-shell">
      <section className="workspace content-manager" aria-labelledby="posts-manager-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">МУДИРИЯТИ МУНДАРИҶА</p>
            <h2 id="posts-manager-title">Постҳо ва нашр</h2>
          </div>
          <span className="secure-badge">Нигоҳдорӣ дар сервер</span>
        </div>

        <form className="post-form" key={editing?.id ?? "new-post"} onSubmit={savePost}>
          <label className="field-label" htmlFor="post-title">Сарлавҳа</label>
          <input id="post-title" name="title" type="text" maxLength={120} required defaultValue={editing?.title ?? ""} />

          <label className="field-label" htmlFor="post-body">Матни пост</label>
          <textarea id="post-body" name="body" maxLength={5000} rows={5} required defaultValue={editing?.body ?? ""} />

          <label className="field-label" htmlFor="post-status">Ҳолат</label>
          <select id="post-status" name="status" defaultValue={editing?.status ?? "draft"}>
            <option value="draft">Нақша (танҳо админ мебинад)</option>
            <option value="published">Нашр (барои ҳама намоён)</option>
          </select>

          <div className="post-upload-grid">
            <div>
              <label className="field-label" htmlFor="post-image">Тасвир (PNG, JPEG, WEBP ё GIF; то 8 МБ)</label>
              <input id="post-image" name="image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
              {editing?.image && (
                <label className="remove-media"><input name="removeImage" type="checkbox" value="true" /> Тасвири ҳозираро нест кунед</label>
              )}
            </div>
            <div>
              <label className="field-label" htmlFor="post-attachment">Файл (PDF, TXT, ZIP ё ҳуҷҷат; то 25 МБ)</label>
              <input id="post-attachment" name="attachment" type="file" accept=".pdf,.txt,.csv,.zip,.7z,.doc,.docx,.xls,.xlsx,.ppt,.pptx" />
              {editing?.attachment && (
                <label className="remove-media"><input name="removeAttachment" type="checkbox" value="true" /> Файли ҳозираро нест кунед</label>
              )}
            </div>
          </div>
          {editing && <p className="current-media">Ҳоло: {editing.image?.name ?? "бе тасвир"} · {editing.attachment?.name ?? "бе файл"}; файли нав интихоб кунед, то иваз шавад.</p>}
          <div className="post-form-actions">
            <button className="button button-primary" type="submit" disabled={isSaving}>
              {isSaving ? "Сабт шуда истодааст…" : editing ? "Сабти тағйирот" : "Сабти пост"}
            </button>
            {editing && <button className="button button-secondary" type="button" onClick={() => setEditing(null)}>Бекор кардан</button>}
          </div>
        </form>
        {message && <p className={`feedback ${message.error ? "feedback-error" : "feedback-success"}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
      </section>

      <section className="file-list-section content-post-list" aria-labelledby="saved-posts-title">
        <div className="list-heading">
          <div>
            <p className="eyebrow">МУНДАРИҶАИ САБТШУДА</p>
            <h2 id="saved-posts-title">Постҳои шумо</h2>
          </div>
          <div className="post-list-actions">
            <button className="button button-secondary" type="button" onClick={() => { setIsLoading(true); void loadPosts(); }} disabled={isLoading}>
              {isLoading ? "Навсозӣ…" : "Нав кардани рӯйхат"}
            </button>
            <span className="count-badge">{posts.length} пост</span>
          </div>
        </div>
        {isLoading ? <p className="post-list-empty" role="status">Рӯйхат бор шуда истодааст…</p> : posts.length === 0 ? (
          <p className="post-list-empty">Пост ҳоло илова нашудааст.</p>
        ) : (
          <div className="admin-post-grid">
            {posts.map((post) => (
              <article className="admin-post-card" key={post.id}>
                <div className="admin-post-card-heading">
                  <span className={`post-status-badge ${post.status === "published" ? "is-published" : "is-draft"}`}>
                    {post.status === "published" ? "Нашр шудааст" : "Нақша"}
                  </span>
                  <time dateTime={post.updatedAt}>{new Date(post.updatedAt).toLocaleString("tg-TJ")}</time>
                </div>
                <h3>{post.title}</h3>
                <p className="admin-post-body">{post.body}</p>
                {(post.image || post.attachment) && (
                  <p className="admin-post-media">
                    {post.image && <a href={`/api/media/${post.image.id}`} target="_blank" rel="noreferrer">Тасвир: {post.image.name}</a>}
                    {post.image && post.attachment && <span> · </span>}
                    {post.attachment && <a href={`/api/media/${post.attachment.id}`}>Файл: {post.attachment.name} ({formatBytes(post.attachment.size)})</a>}
                  </p>
                )}
                <div className="admin-post-actions">
                  <button className="button button-secondary" type="button" onClick={() => { setEditing(post); setMessage(null); }}>Таҳрир</button>
                  <button className="button button-secondary" type="button" onClick={() => void changeStatus(post, post.status === "published" ? "draft" : "published")}>
                    {post.status === "published" ? "Боздоштан" : "Нашр кардан"}
                  </button>
                  <button className="button button-danger" type="button" onClick={() => void removePost(post)}>Нест кардан</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

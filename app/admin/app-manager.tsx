"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type AppPlatform = "android" | "ios";
type AppStatus = "published" | "hidden";
type AssetKind = "apk" | "aab" | "ipa" | "icon" | "screenshot";
type AppAsset = { id: string; name: string; kind: AssetKind; mimeType: string; size: number };
type AppItem = {
  id: string;
  platform: AppPlatform;
  name: string;
  description: string;
  version: string;
  category: string;
  status: AppStatus;
  package?: AppAsset;
  icon?: AppAsset;
  screenshots: AppAsset[];
  appStoreUrl: string;
  testFlightUrl: string;
  createdAt: string;
  updatedAt: string;
};
type ApiResponse = { apps?: AppItem[]; app?: AppItem; asset?: AppAsset; error?: string };

const MAX_PACKAGE_SIZE = 4 * 1024 * 1024 * 1024;
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_SCREENSHOTS = 6;
const categories = ["Амният", "Восита", "Муошират", "Бозӣ", "Таълим", "Дигар"];

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} ГБ`;
}

export default function AppManager() {
  const [apps, setApps] = useState<AppItem[]>([]);
  const [editing, setEditing] = useState<AppItem | null>(null);
  const [platform, setPlatform] = useState<AppPlatform>("android");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const loadApps = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/apps", { credentials: "same-origin", cache: "no-store" });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Рӯйхати барномаҳоро хондан нашуд.");
      setApps(result.apps ?? []);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Сервер дастрас нест.", error: true });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/apps", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as ApiResponse;
        if (!response.ok) throw new Error(result.error ?? "Рӯйхати барномаҳоро хондан нашуд.");
        if (active) setApps(result.apps ?? []);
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

  async function uploadAsset(file: File, kind: AssetKind) {
    const query = new URLSearchParams({ kind, platform, filename: file.name });
    const response = await fetch(`/api/admin/apps/assets?${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      credentials: "same-origin",
      body: file,
    });
    const result = (await response.json()) as ApiResponse;
    if (!response.ok || !result.asset) throw new Error(result.error ?? "Файлро бор кардан нашуд.");
    return result.asset;
  }

  async function removeStagedAsset(asset: AppAsset) {
    await fetch(`/api/admin/apps/assets/${encodeURIComponent(asset.id)}`, { method: "DELETE", credentials: "same-origin" }).catch(() => undefined);
  }

  async function saveApp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const fileFor = (name: string) => {
      const value = data.get(name);
      return value instanceof File && value.size > 0 ? value : null;
    };
    const packageFile = fileFor("package");
    const iconFile = fileFor("icon");
    const screenshots = data.getAll("screenshots").filter((value): value is File => value instanceof File && value.size > 0);
    const name = String(data.get("name") ?? "").trim();
    const version = String(data.get("version") ?? "").trim();
    const description = String(data.get("description") ?? "").trim();
    const category = String(data.get("category") ?? "");
    const status = String(data.get("status")) as AppStatus;
    const appStoreUrl = String(data.get("appStoreUrl") ?? "").trim();
    const testFlightUrl = String(data.get("testFlightUrl") ?? "").trim();

    if (!editing && platform === "android" && !packageFile) {
      setMessage({ text: "Барои Android файли APK ё AAB-ро интихоб кунед.", error: true });
      return;
    }
    if (packageFile && packageFile.size > MAX_PACKAGE_SIZE) {
      setMessage({ text: "Андозаи пакет набояд аз 4 ГБ зиёд бошад.", error: true });
      return;
    }
    if (iconFile && iconFile.size > MAX_IMAGE_SIZE) {
      setMessage({ text: "Лого набояд аз 8 МБ зиёд бошад.", error: true });
      return;
    }
    if (screenshots.length > MAX_SCREENSHOTS || screenshots.some((file) => file.size > MAX_IMAGE_SIZE)) {
      setMessage({ text: "То 6 скриншот, ҳар кадом на бештар аз 8 МБ, интихоб кунед.", error: true });
      return;
    }

    const stagedAssets: AppAsset[] = [];
    setIsSaving(true);
    setMessage(null);
    try {
      const packageAsset = packageFile ? await uploadAsset(packageFile, platform === "ios" ? "ipa" : packageFile.name.toLowerCase().endsWith(".aab") ? "aab" : "apk") : null;
      if (packageAsset) stagedAssets.push(packageAsset);
      const iconAsset = iconFile ? await uploadAsset(iconFile, "icon") : null;
      if (iconAsset) stagedAssets.push(iconAsset);
      const screenshotAssets: AppAsset[] = [];
      for (const screenshot of screenshots) {
        const asset = await uploadAsset(screenshot, "screenshot");
        screenshotAssets.push(asset);
        stagedAssets.push(asset);
      }

      const payload = {
        platform,
        name,
        version,
        description,
        category,
        status,
        appStoreUrl,
        testFlightUrl,
        ...(packageAsset ? { packageAssetId: packageAsset.id } : {}),
        ...(iconAsset ? { iconAssetId: iconAsset.id } : {}),
        ...(screenshotAssets.length > 0 ? { screenshotAssetIds: screenshotAssets.map((asset) => asset.id) } : {}),
        ...(data.get("removeIcon") === "true" ? { removeIcon: true } : {}),
        ...(data.get("removeScreenshots") === "true" ? { removeScreenshots: true } : {}),
      };
      const response = await fetch(editing ? `/api/admin/apps/${encodeURIComponent(editing.id)}` : "/api/admin/apps", {
        method: editing ? "PUT" : "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok || !result.app) throw new Error(result.error ?? "Маълумоти барномаро сабт кардан нашуд.");

      setMessage({ text: editing ? "Тағйироти барнома сабт шуд." : "Барнома ба сервер сабт шуд.", error: false });
      setEditing(null);
      setPlatform("android");
      form.reset();
      setIsLoading(true);
      await loadApps();
    } catch (error) {
      await Promise.all(stagedAssets.map(removeStagedAsset));
      setMessage({ text: error instanceof Error ? error.message : "Барнома сабт карда нашуд.", error: true });
    } finally {
      setIsSaving(false);
    }
  }

  async function changeStatus(app: AppItem, status: AppStatus) {
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/apps/${encodeURIComponent(app.id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Ҳолати барнома тағйир дода нашуд.");
      setMessage({ text: status === "published" ? "Барнома нашр шуд." : "Барнома муваққатан пинҳон шуд.", error: false });
      setIsLoading(true);
      await loadApps();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Ҳолати барнома тағйир дода нашуд.", error: true });
    }
  }

  async function deleteApp(app: AppItem) {
    if (!window.confirm(`Оё мутмаин ҳастед, ки барномаи «${app.name}»-ро пурра нест кардан мехоҳед?`)) return;
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/apps/${encodeURIComponent(app.id)}`, { method: "DELETE", credentials: "same-origin" });
      const result = (await response.json()) as ApiResponse & { deleted?: boolean };
      if (!response.ok || !result.deleted) throw new Error(result.error ?? "Барнома нест карда нашуд.");
      if (editing?.id === app.id) setEditing(null);
      setMessage({ text: "Барнома ва файлҳои вобастааш нест карда шуданд.", error: false });
      setIsLoading(true);
      await loadApps();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Барнома нест карда нашуд.", error: true });
    }
  }

  function startEditing(app: AppItem) {
    setEditing(app);
    setPlatform(app.platform);
    setMessage(null);
  }

  function cancelEditing() {
    setEditing(null);
    setPlatform("android");
    setMessage(null);
  }

  return (
    <section className="site-shell app-manager-shell" aria-labelledby="app-manager-title">
      <div className="workspace app-manager">
        <div className="section-heading">
          <div>
            <p className="eyebrow">МАЪМУРИЯТИ МОБИЛӢ</p>
            <h2 id="app-manager-title">Идоракунии барномаҳо</h2>
          </div>
          <span className="secure-badge">Файлҳо дар сервер</span>
        </div>

        <form className="app-admin-form" key={editing?.id ?? "new-app"} onSubmit={saveApp}>
          <div className="app-admin-form-grid">
            <div>
              <label className="field-label" htmlFor="managed-app-platform">Платформа</label>
              <select id="managed-app-platform" value={platform} onChange={(event) => setPlatform(event.target.value as AppPlatform)} disabled={Boolean(editing)}>
                <option value="android">Android Apps</option>
                <option value="ios">iOS Apps (iPhone / iPad)</option>
              </select>
              {editing && <input type="hidden" name="platform" value={platform} />}
            </div>
            <div>
              <label className="field-label" htmlFor="managed-app-category">Категория</label>
              <select id="managed-app-category" name="category" defaultValue={editing?.category ?? categories[0]} required>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="managed-app-name">Номи барнома</label>
              <input id="managed-app-name" name="name" type="text" maxLength={120} required defaultValue={editing?.name ?? ""} placeholder="Масалан, Safe App" />
            </div>
            <div>
              <label className="field-label" htmlFor="managed-app-version">Версия</label>
              <input id="managed-app-version" name="version" type="text" maxLength={32} required defaultValue={editing?.version ?? "1.0.0"} placeholder="1.0.0" />
            </div>
          </div>

          <label className="field-label" htmlFor="managed-app-description">Тавсиф</label>
          <textarea id="managed-app-description" name="description" rows={3} maxLength={3000} defaultValue={editing?.description ?? ""} placeholder="Тавсифи кӯтоҳи барнома..." />

          <div className="app-admin-form-grid">
            <div>
              <label className="field-label" htmlFor="managed-app-status">Ҳолат</label>
              <select id="managed-app-status" name="status" defaultValue={editing?.status ?? "published"}>
                <option value="published">Нашр — барои меҳмонон</option>
                <option value="hidden">Пинҳон — танҳо админ</option>
              </select>
            </div>
            {platform === "ios" && (
              <>
                <div>
                  <label className="field-label" htmlFor="managed-app-store-url">App Store URL</label>
                  <input id="managed-app-store-url" name="appStoreUrl" type="url" maxLength={2048} defaultValue={editing?.appStoreUrl ?? ""} placeholder="https://apps.apple.com/..." />
                </div>
                <div>
                  <label className="field-label" htmlFor="managed-testflight-url">TestFlight URL</label>
                  <input id="managed-testflight-url" name="testFlightUrl" type="url" maxLength={2048} defaultValue={editing?.testFlightUrl ?? ""} placeholder="https://testflight.apple.com/..." />
                </div>
              </>
            )}
          </div>

          <div className="app-admin-upload-grid">
            <div>
              <label className="field-label" htmlFor="managed-app-package">
                {platform === "android" ? "Android package (.apk ё .aab; то 4 ГБ)" : "Файли IPA (ихтиёрӣ; то 4 ГБ, танҳо барои нигоҳдории хусусии админ)"}
                {!editing && platform === "android" && " *"}
              </label>
              <input
                id="managed-app-package"
                name="package"
                type="file"
                accept={platform === "ios" ? ".ipa,application/octet-stream" : ".apk,.aab,application/vnd.android.package-archive,application/octet-stream"}
                required={!editing && platform === "android"}
              />
              {editing?.package && <p className="current-media">Ҳоло: {editing.package.name} · {formatBytes(editing.package.size)}. Барои иваз кардан файл интихоб кунед.</p>}
              {platform === "ios" && <p className="app-admin-note">IPA ба меҳмонон намоиш ё зеркашӣ дода намешавад; насб танҳо аз App Store ё TestFlight мебошад.</p>}
            </div>
            <div>
              <label className="field-label" htmlFor="managed-app-icon">Логотип (PNG, JPEG, WEBP ё GIF; то 8 МБ)</label>
              <input id="managed-app-icon" name="icon" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
              {editing?.icon && <p className="current-media">Логотипи ҳозира: {editing.icon.name}</p>}
              {editing?.icon && <label className="app-remove-asset"><input name="removeIcon" type="checkbox" value="true" /> Логотипи ҳозираро нест кунед</label>}
            </div>
            <div>
              <label className="field-label" htmlFor="managed-app-screenshots">Скриншотҳо (то 6 файл, ҳар кадом то 8 МБ)</label>
              <input id="managed-app-screenshots" name="screenshots" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple />
              {editing?.screenshots.length ? <p className="current-media">Скриншотҳои ҳозира: {editing.screenshots.length}; интихоб кардани навҳо ҳамаи онҳоро иваз мекунад.</p> : null}
              {editing?.screenshots.length ? <label className="app-remove-asset"><input name="removeScreenshots" type="checkbox" value="true" /> Скриншотҳои ҳозираро нест кунед</label> : null}
            </div>
          </div>
          <p className="app-admin-note">APK ҳамчун download-и Android хизмат мекунад. AAB барои Google Play аст ва ҳамчун APK нишон дода намешавад. Ҳамаи metadata ва файлҳо дар сервери ҳамин лоиҳа сабт мешаванд.</p>
          <div className="post-form-actions">
            <button className="button button-primary" type="submit" disabled={isSaving}>
              {isSaving ? "Бор шуда истодааст…" : editing ? "Сабти тағйирот" : "Сабт ва нашри барнома"}
            </button>
            {editing && <button className="button button-secondary" type="button" onClick={cancelEditing}>Бекор кардан</button>}
          </div>
        </form>
        {message && <p className={`feedback ${message.error ? "feedback-error" : "feedback-success"}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
      </div>

      <section className="file-list-section app-admin-list" aria-labelledby="managed-apps-list-title">
        <div className="list-heading">
          <div>
            <p className="eyebrow">БАРНОМАҲОИ СЕРВЕР</p>
            <h2 id="managed-apps-list-title">Рӯйхати ҳамаи барномаҳо</h2>
          </div>
          <div className="post-list-actions">
            <button className="button button-secondary" type="button" onClick={() => { setIsLoading(true); void loadApps(); }} disabled={isLoading}>{isLoading ? "Навсозӣ…" : "Нав кардани рӯйхат"}</button>
            <span className="count-badge">{apps.length} барнома</span>
          </div>
        </div>
        {isLoading ? <p className="post-list-empty" role="status">Рӯйхати барномаҳо бор шуда истодааст…</p> : apps.length === 0 ? (
          <p className="post-list-empty">Ҳоло барнома бор нашудааст.</p>
        ) : (
          <div className="app-admin-grid">
            {apps.map((app) => (
              <article className={`app-admin-card ${app.status === "hidden" ? "is-hidden" : ""}`} key={app.id}>
                <div className={`app-admin-icon ${app.platform}`}>
                  {app.icon ? <Image src={`/api/apps/assets/${encodeURIComponent(app.icon.id)}`} alt="" width={48} height={48} unoptimized /> : <span>{app.platform === "android" ? "A" : "i"}</span>}
                </div>
                <div className="app-admin-copy">
                  <div className="admin-post-card-heading">
                    <span className={`post-status-badge ${app.status === "published" ? "is-published" : "is-draft"}`}>{app.status === "published" ? "Нашр шудааст" : "Пинҳон"}</span>
                    <time dateTime={app.updatedAt}>{new Date(app.updatedAt).toLocaleString("tg-TJ")}</time>
                  </div>
                  <h3>{app.name}</h3>
                  <p>{app.platform === "android" ? "Android Apps" : "iOS Apps"} · {app.category} · версияи {app.version}</p>
                  <p className="app-admin-description">{app.description || "Тавсиф нест."}</p>
                  {app.package && <p className="current-media">{app.package.name} · {formatBytes(app.package.size)}{app.package.kind === "ipa" ? " · танҳо хусусӣ" : ""}</p>}
                  {app.platform === "ios" && (app.appStoreUrl || app.testFlightUrl) && <p className="app-admin-note">{app.appStoreUrl ? "App Store пайваст аст." : "App Store нест."}{app.testFlightUrl ? " TestFlight дастрас аст." : ""}</p>}
                  <div className="app-admin-actions">
                    <button className="button button-secondary" type="button" onClick={() => startEditing(app)}>Таҳрир</button>
                    <button className="button button-secondary" type="button" onClick={() => void changeStatus(app, app.status === "published" ? "hidden" : "published")}>{app.status === "published" ? "Пинҳон кардан" : "Намоиш додан"}</button>
                    <button className="button button-danger" type="button" onClick={() => void deleteApp(app)}>Нест кардан</button>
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

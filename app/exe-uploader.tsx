"use client";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import Link from "next/link";

type UploadedProgram = {
  id: string;
  name: string;
  title: string;
  description: string;
  category: string;
  status: "published" | "hidden";
  size: number;
  sha256: string;
  createdAt: string;
};

type ApiResponse = {
  file?: UploadedProgram;
  files?: UploadedProgram[];
  error?: string;
};

const MAX_FILE_SIZE = 4 * 1024 * 1024 * 1024;

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} ГБ`;
}

async function fetchUploads(): Promise<UploadedProgram[]> {
  const response = await fetch("/api/uploads", {
    credentials: "same-origin",
    cache: "no-store",
  });
  const result = (await response.json()) as ApiResponse;
  if (!response.ok) throw new Error(result.error ?? "Рӯйхатро бор кардан нашуд.");
  return result.files ?? [];
}

export default function ExeUploader() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploads, setUploads] = useState<UploadedProgram[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Барномаи боршуда");
  const [isUploading, setIsUploading] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [editingProgram, setEditingProgram] = useState<UploadedProgram | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [busyUploadId, setBusyUploadId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setMessage(null);

    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".exe")) {
      setSelectedFile(null);
      setMessage({ text: "Лутфан танҳо файли .exe интихоб кунед.", error: true });
      event.target.value = "";
    } else if (file.size > MAX_FILE_SIZE) {
      setSelectedFile(null);
      setMessage({ text: "Андозаи файл набояд аз 4 ГБ зиёд бошад.", error: true });
      event.target.value = "";
    } else {
      setTitle((current) => current.trim() || file.name.replace(/\.exe$/i, ""));
    }
  }

  const loadUploads = useCallback(async () => {
    try {
      setUploads(await fetchUploads());
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Хатои номаълум.", error: true });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchUploads()
      .then((files) => {
        if (active) setUploads(files);
      })
      .catch((error: unknown) => {
        if (active) setMessage({ text: error instanceof Error ? error.message : "Хатои номаълум.", error: true });
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function uploadFile() {
    if (!selectedFile) {
      setMessage({ text: "Аввал файли .exe-ро интихоб кунед.", error: true });
      return;
    }
    setIsUploading(true);
    setMessage(null);
    try {
      const query = new URLSearchParams({
        filename: selectedFile.name,
        title,
        description,
        category,
      });
      const response = await fetch(`/api/uploads?${query}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
        },
        credentials: "same-origin",
        body: selectedFile,
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(result.error ?? "Файлро бор кардан нашуд.");
      if (result.file) setUploads((current) => [result.file!, ...current]);
      setSelectedFile(null);
      setTitle("");
      setDescription("");
      setCategory("Барномаи боршуда");
      setMessage({ text: "Барнома бор шуд ва дар саҳифаи асосӣ барои ҳама намоён аст.", error: false });
      const input = document.getElementById("exe-file") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Хатои номаълум.", error: true });
    } finally {
      setIsUploading(false);
    }
  }

  function openEditor(program: UploadedProgram) {
    setEditingProgram(program);
    setEditTitle(program.title);
    setEditDescription(program.description);
    setEditCategory(program.category);
    setReplacementFile(null);
    setMessage(null);
  }

  function chooseReplacement(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setReplacementFile(file);
    setMessage(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".exe")) {
      setReplacementFile(null);
      setMessage({ text: "Лутфан танҳо файли .exe интихоб кунед.", error: true });
      event.target.value = "";
    } else if (file.size > MAX_FILE_SIZE) {
      setReplacementFile(null);
      setMessage({ text: "Андозаи файл набояд аз 4 ГБ зиёд бошад.", error: true });
      event.target.value = "";
    }
  }

  async function saveEdit() {
    if (!editingProgram) return;
    setIsSavingEdit(true);
    setMessage(null);
    try {
      const metadata = { title: editTitle, description: editDescription, category: editCategory };
      const response = replacementFile
        ? await fetch(`/api/uploads/${encodeURIComponent(editingProgram.id)}/file?${new URLSearchParams({ filename: replacementFile.name })}`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/octet-stream",
              "X-Program-Metadata": encodeURIComponent(JSON.stringify(metadata)),
            },
            credentials: "same-origin",
            body: replacementFile,
          })
        : await fetch(`/api/uploads/${encodeURIComponent(editingProgram.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(metadata),
          });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok || !result.file) throw new Error(result.error ?? "Тағйиротро нигоҳ доштан нашуд.");
      setUploads((current) => current.map((file) => file.id === result.file!.id ? result.file! : file));
      setEditingProgram(null);
      setReplacementFile(null);
      setMessage({ text: "Тағйироти файл бомуваффақият нигоҳ дошта шуд.", error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Хатои номаълум.", error: true });
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function toggleVisibility(program: UploadedProgram) {
    setBusyUploadId(program.id);
    setMessage(null);
    try {
      const response = await fetch(`/api/uploads/${encodeURIComponent(program.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: program.status === "published" ? "hidden" : "published" }),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok || !result.file) throw new Error(result.error ?? "Ҳолати файлро тағйир додан нашуд.");
      setUploads((current) => current.map((file) => file.id === result.file!.id ? result.file! : file));
      setMessage({
        text: result.file.status === "hidden" ? "Файл пинҳон карда шуд." : "Файл боз барои ҳама намоён аст.",
        error: false,
      });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Хатои номаълум.", error: true });
    } finally {
      setBusyUploadId(null);
    }
  }

  async function deleteProgram(program: UploadedProgram) {
    if (!window.confirm("Оё мутмаин ҳастед, ки ин файлро пурра нест кардан мехоҳед?")) return;
    setBusyUploadId(program.id);
    setMessage(null);
    try {
      const response = await fetch(`/api/uploads/${encodeURIComponent(program.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const result = (await response.json()) as { deleted?: boolean; error?: string };
      if (!response.ok || !result.deleted) throw new Error(result.error ?? "Файлро нест кардан нашуд.");
      setUploads((current) => current.filter((file) => file.id !== program.id));
      setMessage({ text: "Файл пурра нест карда шуд.", error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Хатои номаълум.", error: true });
    } finally {
      setBusyUploadId(null);
    }
  }

  return (
    <main className="site-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="MAHMADALI SECURITY ULTIMATE — саҳифаи асосӣ">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span className="brand-label">MAHMADALI <span>SECURITY ULTIMATE</span></span>
        </Link>
        <span className="topbar-label"><span className="status-dot" /> Панели идоракунӣ</span>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">МУДИРИЯТИ БАРНОМАҲО</p>
          <h1>Файлҳои барномаро<br /><span>илова кунед</span></h1>
          <p className="hero-description">
            Файли насбкунии EXE-ро аз компютер интихоб кунед; баъди боркунӣ он дар саҳифаи асосӣ намоён мешавад.
          </p>
        </div>
        <div className="hero-graphic" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="shield-symbol">✓</div>
          <span className="graphic-spark spark-one">✦</span>
          <span className="graphic-spark spark-two">✧</span>
        </div>
      </section>

      <section className="workspace" aria-label="Боркунии файл">
        <div className="section-heading">
          <div>
            <p className="eyebrow">БОРКУНИИ НАВ</p>
            <h2>Иловаи файли EXE</h2>
          </div>
          <span className="secure-badge"><span aria-hidden="true">▣</span> Намоиш барои ҳама</span>
        </div>

        <div className="upload-grid">
          <div className="upload-column">
            <div className="exe-metadata-fields">
              <label className="field-label" htmlFor="exe-title">Номи барнома</label>
              <input id="exe-title" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="Масалан, MAHMADALI SECURITY ULTIMATE Setup" />
              <label className="field-label" htmlFor="exe-description">Тавсиф</label>
              <textarea id="exe-description" value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} placeholder="Маълумоти кӯтоҳ дар бораи барнома" rows={3} />
              <label className="field-label" htmlFor="exe-category">Категория</label>
              <input id="exe-category" value={category} maxLength={80} onChange={(event) => setCategory(event.target.value)} placeholder="Масалан, Амният" />
            </div>
            <label className="field-label file-label" htmlFor="exe-file">Файли барнома</label>
            <div className="file-picker">
              <input
                id="exe-file"
                className="visually-hidden"
                type="file"
                accept=".exe,application/vnd.microsoft.portable-executable,application/x-msdownload"
                onChange={chooseFile}
              />
              <label className="dropzone" htmlFor="exe-file">
                <span className="upload-icon" aria-hidden="true">↑</span>
                <span className="dropzone-title">{selectedFile ? selectedFile.name : "Файли .exe-ро интихоб кунед"}</span>
                <span className="dropzone-hint">
                  {selectedFile ? `${formatBytes(selectedFile.size)} · тайёр барои боркунӣ` : "Аз C:, D: ё ягон ҷузвдони компютер интихоб кунед"}
                </span>
                <span className="browse-link">Интихоби файл</span>
              </label>
            </div>

            <button className="button button-primary" type="button" onClick={uploadFile} disabled={isUploading}>
              <span aria-hidden="true">↑</span> {isUploading ? "Бор шуда истодааст…" : "Бор кардани файл"}
            </button>
            {message && !editingProgram && <p className={`feedback ${message.error ? "feedback-error" : "feedback-success"}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
          </div>

          <aside className="upload-notes">
            <div className="note-icon" aria-hidden="true">i</div>
            <h3>Чӣ тавр кор мекунад?</h3>
            <ul>
              <li>Тугмаи интихобро пахш карда, файлро дар диски C: ё D: пайдо кунед.</li>
              <li>Танҳо файлҳои `.exe` то 4 ГБ қабул мешаванд.</li>
              <li>Пас аз боркунӣ барнома дар саҳифаи асосӣ намоён ва барои зеркашӣ дастрас мешавад.</li>
            </ul>
            <div className="security-note">
              <span aria-hidden="true">◇</span>
              <p>Сайт EXE-ро иҷро ё аз вирус санҷида наметавонад; пеш аз кушодан манбаи онро санҷед.</p>
            </div>
            <p className="setup-note">Барои фаъол кардан, дар `.env.local` `ADMIN_PASSWORD`-и шахсии ҳадди ақал 16-аломатӣ ва калиди сессияи ҳадди ақал 32-аломатиро муайян кунед.</p>
          </aside>
        </div>
      </section>

      <section className="file-list-section" aria-labelledby="uploads-title">
        <div className="list-heading">
          <div>
            <p className="eyebrow">АРХИВ</p>
            <h2 id="uploads-title">Файлҳои боршуда</h2>
          </div>
          <div className="post-list-actions">
            <button className="button button-secondary" type="button" onClick={() => { setIsLoading(true); setMessage(null); void loadUploads(); }} disabled={isLoading}>
              {isLoading ? "Навсозӣ…" : "Нав кардани рӯйхат"}
            </button>
            <span className="count-badge">{uploads.length} файл</span>
          </div>
        </div>
        {uploads.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">▤</span>
            <p>Ҳоло файл нест</p>
            <span>Барои дидани файлҳои сабтшуда тугмаи «Нав кардани рӯйхат»-ро пахш кунед.</span>
          </div>
        ) : (
          <div className="file-list">
            {uploads.map((file) => (
              <article className={`file-card exe-managed-card ${file.status}`} key={file.id}>
                <span className="exe-icon" aria-hidden="true">EXE</span>
                <div className="file-info">
                  <h3>{file.title}</h3>
                  <p>{file.description || "Тавсиф илова нашудааст."}</p>
                  <div className="exe-metadata-line">
                    <span>{file.category}</span><span>{formatBytes(file.size)}</span><span>{new Date(file.createdAt).toLocaleString("tg-TJ")}</span>
                  </div>
                  <code>{file.name} · SHA-256: {file.sha256}</code>
                </div>
                <div className="exe-admin-actions">
                  <span className={`stored-badge ${file.status === "hidden" ? "hidden-badge" : ""}`}>
                    {file.status === "hidden" ? "Пинҳон · Hidden" : "Нашр шудааст · Published"}
                  </span>
                  <div className="exe-action-buttons">
                    <button className="button button-secondary" type="button" onClick={() => openEditor(file)} disabled={busyUploadId === file.id}>✏️ Таҳрир</button>
                    <button className="button button-secondary" type="button" onClick={() => void toggleVisibility(file)} disabled={busyUploadId === file.id}>
                      👁 {file.status === "published" ? "Пинҳон кардан" : "Намоиш додан"}
                    </button>
                    <button className="button button-danger" type="button" onClick={() => void deleteProgram(file)} disabled={busyUploadId === file.id}>🗑 Нест кардан</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
        {editingProgram && (
          <div className="exe-edit-backdrop">
            <section className="exe-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="exe-edit-title">
              <div className="exe-edit-heading">
                <div>
                  <p className="eyebrow">ТАҲРИРИ ФАЙЛ</p>
                  <h2 id="exe-edit-title">{editingProgram.title}</h2>
                </div>
                <button className="exe-edit-close" type="button" aria-label="Пӯшидан" onClick={() => { setEditingProgram(null); setMessage(null); }}>×</button>
              </div>
              <div className="exe-edit-fields">
                <label className="field-label" htmlFor="edit-exe-title">Номи барнома</label>
                <input id="edit-exe-title" value={editTitle} maxLength={120} onChange={(event) => setEditTitle(event.target.value)} />
                <label className="field-label" htmlFor="edit-exe-description">Тавсиф</label>
                <textarea id="edit-exe-description" value={editDescription} maxLength={1000} onChange={(event) => setEditDescription(event.target.value)} rows={4} />
                <label className="field-label" htmlFor="edit-exe-category">Категория</label>
                <input id="edit-exe-category" value={editCategory} maxLength={80} onChange={(event) => setEditCategory(event.target.value)} />
                <label className="field-label" htmlFor="replace-exe-file">Иваз кардани файли EXE (ихтиёрӣ)</label>
                <input id="replace-exe-file" className="exe-replacement-input" type="file" accept=".exe,application/vnd.microsoft.portable-executable,application/x-msdownload" onChange={chooseReplacement} />
                <small>{replacementFile ? `${replacementFile.name} · ${formatBytes(replacementFile.size)}` : `Файли ҷорӣ: ${editingProgram.name}. Ҳаҷми файл то 4 ГБ.`}</small>
              </div>
              {message && <p className={`feedback ${message.error ? "feedback-error" : "feedback-success"}`} role={message.error ? "alert" : "status"}>{message.text}</p>}
              <div className="exe-edit-footer">
                <button className="button button-secondary" type="button" onClick={() => { setEditingProgram(null); setMessage(null); }} disabled={isSavingEdit}>Бекор кардан</button>
                <button className="button button-primary" type="button" onClick={() => void saveEdit()} disabled={isSavingEdit}>
                  {isSavingEdit ? "Захира шуда истодааст…" : "Захира кардани тағйирот"}
                </button>
              </div>
            </section>
          </div>
        )}
      </section>

      <footer className="footer">
        <span>© 2026 MAHMADALI SECURITY ULTIMATE</span>
        <span>Нигоҳдории бехатари файлҳо</span>
      </footer>
    </main>
  );
}

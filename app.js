const STORAGE_KEY = 'safeshield.apps.v1';
const DB_NAME = 'safeshield.media.v1';
const STORE_NAME = 'videos';

const initialApps = [
  { id: 'seed-1', name: 'Microsoft Defender', version: 'Windows', category: 'security', description: 'Муҳофизати дарунсохт барои файлҳо, шабака ва барномаҳои Windows.', location: 'Windows Security' },
  { id: 'seed-2', name: '7-Zip', version: '24.09', category: 'utility', description: 'Фишурдан ва кушодани бойгониҳои файл бо форматҳои гуногун.', location: '' },
  { id: 'seed-3', name: 'LibreOffice', version: '24.8', category: 'office', description: 'Маҷмӯи ройгони барномаҳо барои ҳуҷҷат, ҷадвал ва муаррифӣ.', location: '' },
  { id: 'seed-4', name: 'VLC media player', version: '3.0', category: 'media', description: 'Плеери мултимедиа барои навохтани бисёр форматҳои аудио ва видео.', location: '' },
  { id: 'seed-5', name: 'Windows Security', version: 'Дарунсохт', category: 'security', description: 'Санҷиши ҳолати амнияти дастгоҳ ва идоракунии муҳофизати Windows.', location: 'Танзимот' },
  { id: 'seed-6', name: 'Everything Search', version: '1.4', category: 'utility', description: 'Ҷустуҷӯи фаврии файлҳо аз рӯи ном дар компютер.', location: '' }
];

const categoryNames = { security: 'Амният', utility: 'Воситаҳо', office: 'Идора', media: 'Мултимедиа', other: 'Дигар' };
const iconThemes = [
  ['#e7f7ee', '#14986c', '✳'], ['#edf3fc', '#5682bb', '▧'], ['#fff3e5', '#d29138', '▤'],
  ['#f0edfc', '#7a69bc', '▷'], ['#e5f7f5', '#278e89', '◉'], ['#fcecf1', '#c66183', '⌕']
];
let apps = loadApps();
let videos = [];
let dbPromise;
let activeObjectUrls = [];

function loadApps() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(stored) ? stored : [...initialApps];
  } catch {
    return [...initialApps];
  }
}

function openVideoDb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('Браузер нигоҳдории видеоҳои маҳаллиро дастгирӣ намекунад.'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Пойгоҳи видео кушода нашуд.'));
    });
  }
  return dbPromise;
}

async function videoTransaction(mode, action) {
  const database = await openVideoDb();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Амалиёт иҷро нашуд.'));
    transaction.onabort = () => reject(transaction.error || new Error('Амалиёт бекор шуд.'));
  });
}

const getVideos = () => videoTransaction('readonly', store => store.getAll());

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function iconFor(app, index) {
  const theme = iconThemes[index % iconThemes.length];
  const letter = app.name.trim().charAt(0).toUpperCase() || '•';
  return `<span class="app-brand-icon" style="background:${theme[0]};color:${theme[1]}">${app.isSeed ? theme[2] : escapeHtml(letter)}</span>`;
}

function renderApps() {
  const query = document.getElementById('searchInput').value.trim().toLocaleLowerCase();
  const category = document.getElementById('categoryFilter').value;
  const filtered = apps.filter(app => {
    const matchesText = `${app.name} ${app.description} ${app.location || ''} ${app.version || ''}`.toLocaleLowerCase().includes(query);
    return matchesText && (category === 'all' || app.category === category);
  });
  document.getElementById('appCount').textContent = apps.length;
  document.getElementById('appGrid').innerHTML = filtered.map((app, index) => `
    <article class="app-card">
      <div class="app-card-top">${iconFor(app, index)}<span class="app-badge">${escapeHtml(categoryNames[app.category] || categoryNames.other)}</span></div>
      <h3>${escapeHtml(app.name)}</h3>
      <p>${escapeHtml(app.description)}</p>
      <div class="app-card-bottom"><span class="app-location">${escapeHtml(app.location || 'Ба феҳрист дастӣ илова шудааст')}</span><span class="app-version">${escapeHtml(app.version || '—')}</span></div>
    </article>`).join('');
  document.getElementById('appEmpty').hidden = filtered.length !== 0;
}

function releaseVideoUrls() {
  activeObjectUrls.forEach(url => URL.revokeObjectURL(url));
  activeObjectUrls = [];
}

function renderVideos() {
  releaseVideoUrls();
  const grid = document.getElementById('videoGrid');
  document.getElementById('videoCount').textContent = videos.length;
  document.getElementById('videoEmpty').hidden = videos.length > 0;
  grid.innerHTML = videos.map(video => {
    const url = URL.createObjectURL(video.blob);
    activeObjectUrls.push(url);
    const size = `${Math.max(1, Math.round(video.size / (1024 * 1024)))} МБ`;
    return `<article class="video-card"><video controls preload="metadata" src="${url}" aria-label="${escapeHtml(video.title)}"></video><div class="video-card-info"><h3>${escapeHtml(video.title)}</h3><small>${escapeHtml(video.type || 'Видео')} · ${size}</small></div></article>`;
  }).join('');
}

async function loadPublishedPosts() {
  const grid = document.getElementById('publishedPostsGrid');
  const status = document.getElementById('publishedPostsStatus');
  try {
    const response = await fetch('/api/posts', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) {
      grid.replaceChildren();
      status.hidden = false;
      status.setAttribute('role', 'alert');
      status.querySelector('h3').textContent = 'Постҳоро аз сервер хондан нашуд.';
      status.querySelector('p').textContent = result.error || 'Постҳои нашршударо аз сервер хондан нашуд.';
      return;
    }

    const posts = Array.isArray(result.posts) ? result.posts : [];
    if (posts.length === 0) {
      status.hidden = false;
      status.setAttribute('role', 'status');
      status.querySelector('h3').textContent = 'Ҳоло пости нашршуда нест.';
      status.querySelector('p').textContent = 'Пости навро аз панели админ нашр кунед.';
      return;
    }

    grid.innerHTML = posts.map(post => {
      const date = new Date(post.createdAt);
      const displayDate = Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('tg-TJ').format(date);
      const image = post.image?.id
        ? `<img src="/api/media/${encodeURIComponent(post.image.id)}" alt="${escapeHtml(post.image.name || '')}">`
        : '';
      const attachment = post.attachment?.id
        ? `<a class="published-post-attachment" href="/api/media/${encodeURIComponent(post.attachment.id)}">Боргирии файл: ${escapeHtml(post.attachment.name || 'Файл')}</a>`
        : '';

      return `<article class="published-post-card">${image}<div class="published-post-copy"><time>${escapeHtml(displayDate)}</time><h3>${escapeHtml(post.title || '')}</h3><p>${escapeHtml(post.body || '')}</p>${attachment}</div></article>`;
    }).join('');
    status.hidden = true;
  } catch (error) {
    grid.replaceChildren();
    status.hidden = false;
    status.setAttribute('role', 'alert');
    status.querySelector('h3').textContent = 'Постҳоро аз сервер хондан нашуд.';
    status.querySelector('p').textContent = error instanceof Error ? error.message : 'Сервер дастрас нест.';
  }
}

document.getElementById('searchInput').addEventListener('input', renderApps);
document.getElementById('categoryFilter').addEventListener('change', renderApps);

void loadPublishedPosts();

(async function initialize() {
  renderApps();
  try {
    videos = await getVideos();
    renderVideos();
  } catch (error) {
    document.getElementById('videoEmpty').hidden = false;
    document.getElementById('videoEmpty').querySelector('h3').textContent = 'Нигоҳдории видео дастгирӣ намешавад';
    document.getElementById('videoEmpty').querySelector('p').textContent = error.message;
  }
})();

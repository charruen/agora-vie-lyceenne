export const APP_NAME = 'Agora — Vie lycéenne';
export const DEFAULT_SCHOOL = 'Lycée Jean Perrin · Marseille';
export const PROMOTION_LABEL = 'Promotion 2027';
export const THRESHOLD = 0;

export const ORG_LABELS = {
  cvl: 'CVL',
  mdle: 'MDLE',
};

export const STATUS_LABELS = {
  draft: 'Brouillon',
  open: 'Ouverte',
  closed: 'Clôturée',
};

export const ROLE_LABELS = {
  student: 'Élève',
  cvl: 'CVL',
  mdle: 'MDLE',
  admin: 'Administrateur',
};

export const TYPE_LABELS = {
  simple: 'Pour / Abstention / Contre',
  single: 'Choix unique',
  multiple: 'Choix multiples',
  scale: 'Échelle 1 à 5',
};

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

export function formatPollNum(id) {
  return '#' + String(id ?? 0).padStart(4, '0');
}

export function formatDateFR(iso) {
  if (!iso) return new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function closesBadge(poll) {
  if (!poll.closes_at) return '';
  if (poll.status === 'closed') return '';
  const diff = new Date(poll.closes_at).getTime() - Date.now();
  if (diff <= 0) return '<span class="badge badge-closed">Clôturée</span>';
  const days = Math.ceil(diff / 86400000);
  if (days <= 1) return '<span class="badge badge-time">Ferme bientôt</span>';
  return `<span class="badge badge-time">Ferme dans ${days} jours</span>`;
}

export function optionColor(label, index) {
  const l = String(label || '').trim().toLowerCase();
  if (l === 'pour' || l === 'oui') return '#1d5fd6';
  if (l === 'contre' || l === 'non') return '#dc2626';
  if (l.includes('abstention') || l.includes('sans avis')) return '#64748b';
  const palette = ['#1d5fd6', '#dc2626', '#0f766e', '#d97706', '#6d28d9', '#475569', '#0284c7', '#be185d'];
  return palette[index % palette.length];
}

export async function api(action, body) {
  let res;
  try {
    res = await fetch(
      '/api/' + encodeURIComponent(action),
      body !== undefined
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body),
          }
        : { credentials: 'same-origin' }
    );
  } catch {
    throw new Error('Serveur momentanément indisponible, réessaie dans un instant.');
  }

  let data = {};
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Réponse invalide du serveur (${res.status}).`);
    }
  }

  if (!res.ok) {
    const err = new Error(data.error || `Erreur serveur (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function loadConfig() {
  try {
    const cfg = await api('config');
    return {
      school: cfg.school || DEFAULT_SCHOOL,
      niveau: Array.isArray(cfg.niveau) ? cfg.niveau : [],
      voie: Array.isArray(cfg.voie) ? cfg.voie : [],
      cursus: Array.isArray(cfg.cursus) ? cfg.cursus : [],
      classes: Array.isArray(cfg.classes) ? cfg.classes : [],
      th: Number(cfg.th) || THRESHOLD,
      code: !!cfg.code,
    };
  } catch (err) {
    return {
      school: DEFAULT_SCHOOL,
      niveau: ['Seconde', 'Première', 'Terminale', '1re année sup', '2e année sup'],
      voie: ['Générale', 'Technologique', 'Professionnelle', 'Supérieure'],
      cursus: [],
      classes: [],
      th: THRESHOLD,
      code: false,
      _error: err.message,
    };
  }
}

export async function getMe() {
  const data = await api('me');
  return data.user || null;
}

export function redirectToLogin(targetUrl) {
  const next = targetUrl || location.pathname + location.search;
  location.replace('/login.html?url=' + encodeURIComponent(next));
}

export function safeReturnUrl(raw) {
  if (!raw || typeof raw !== 'string') return '/';
  try {
    const parsed = new URL(raw, location.origin);
    if (parsed.origin !== location.origin) return '/';
    if (raw.includes('\\')) return '/';
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return '/';
  }
}

export async function logout() {
  try {
    await api('logout', {});
  } finally {
    location.replace('/login.html');
  }
}

export function mountNav(activePath, me, cfg) {
  const header = document.getElementById('topnav');
  if (!header) return;

  const isStaff = me && me.role !== 'student';
  const isAdmin = me && me.role === 'admin';

  const links = [];
  if (me) {
    links.push({ href: '/', label: 'Accueil' });
    links.push({ href: '/scrutin/', label: 'Rapports' });
    if (isStaff) links.push({ href: '/scrutin/back.html', label: 'Back-office' });
    if (isAdmin) links.push({ href: '/admin.html', label: 'Admin' });
  } else {
    links.push({ href: '/login.html', label: 'Connexion' });
    links.push({ href: '/register.html', label: 'Inscription' });
  }

  header.innerHTML = `
    <div class="topnav-inner">
      <a class="brand" href="${me ? '/' : '/login.html'}">
        <span>${esc(APP_NAME)}</span>
        <span class="brand-sub">${esc(cfg?.school || DEFAULT_SCHOOL)}</span>
      </a>
      <nav class="nav-links" aria-label="Navigation principale">
        ${links
          .map(
            (l) =>
              `<a class="nav-link" href="${l.href}"${
                l.href === activePath ? ' aria-current="page"' : ''
              }>${esc(l.label)}</a>`
          )
          .join('')}
      </nav>
    </div>
  `;
}

export function statusBadge(status) {
  const cls =
    status === 'open'
      ? 'badge-open'
      : status === 'draft'
      ? 'badge-draft'
      : 'badge-closed';
  return `<span class="badge ${cls}">${esc(STATUS_LABELS[status] || status)}</span>`;
}

export async function copyLink(url, btn) {
  try {
    await navigator.clipboard.writeText(url);
    if (btn) {
      const old = btn.textContent;
      btn.textContent = 'Lien copié !';
      setTimeout(() => (btn.textContent = old), 1800);
    }
  } catch {
    prompt('Copie ce lien :', url);
  }
}

export function openQrModal(url, title) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(url)}`;
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="QR code">
      <h3>${esc(title || 'QR code de la consultation')}</h3>
      <p class="muted small">Scannez ce code pour ouvrir directement la consultation.</p>
      <img src="${qrSrc}" alt="QR code" width="240" height="240" style="border:1px solid #e2e8f0;border-radius:10px;margin:0.5rem auto;display:block;">
      <p class="small muted" style="word-break:break-all;margin:0.5rem 0 1rem;">${esc(url)}</p>
      <div class="actions" style="justify-content:center;">
        <button type="button" class="btn-secondary btn-sm" id="qr-print">Imprimer</button>
        <button type="button" class="btn-sm" id="qr-close">Fermer</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
  backdrop.querySelector('#qr-close').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#qr-print').addEventListener('click', () => window.print());
}

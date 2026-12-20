export const APP_NAME = 'Agora — Vie lycéenne';
export const DEFAULT_SCHOOL = 'Lycée Jean Perrin · Marseille';
export const THRESHOLD = 10;

export const ORG_LABELS = {
  cvl: 'CVL',
  mdle: 'MDLE',
};

export const STATUS_LABELS = {
  draft: 'Brouillon',
  open: 'Ouvert',
  closed: 'Clôturé',
};

export const ROLE_LABELS = {
  student: 'Élève',
  cvl: 'CVL',
  mdle: 'MDLE',
  admin: 'Administrateur',
};

export const TYPE_LABELS = {
  single: 'Choix unique',
  multiple: 'Choix multiple',
  scale: 'Échelle de 1 à 5',
};

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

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
    throw new Error('Serveur injoignable. Vérifie que `npx vercel dev` est lancé.');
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
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  return '/';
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
    links.push({ href: '/', label: 'Tableau de bord' });
    links.push({ href: '/scrutin/', label: 'Consultations' });
    if (isStaff) links.push({ href: '/scrutin/back.html', label: 'Back-office' });
    if (isAdmin) links.push({ href: '/admin.html', label: 'Administration' });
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
        ${
          me
            ? `<button type="button" class="btn-secondary btn-sm" id="btn-logout">Déconnexion</button>`
            : ''
        }
      </nav>
    </div>
  `;

  const outBtn = document.getElementById('btn-logout');
  if (outBtn) {
    outBtn.addEventListener('click', () => {
      outBtn.disabled = true;
      logout();
    });
  }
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

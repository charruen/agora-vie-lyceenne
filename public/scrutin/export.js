import { ORG_LABELS, STATUS_LABELS, THRESHOLD } from '../config.js';

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(str) {
  return String(str || 'consultation')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function csvCell(v) {
  const s = String(v ?? '');
  if (/[;"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportPollJSON(poll, threshold = THRESHOLD) {
  const payload = {
    id: poll.id,
    titre: poll.title,
    description: poll.descr || '',
    organisation: ORG_LABELS[poll.org] || poll.org,
    statut: STATUS_LABELS[poll.status] || poll.status,
    publie: !!poll.published,
    seuil_confidentialite: threshold,
    options: poll.options,
    resultats_agreges: poll.results || null,
    exported_at: new Date().toISOString().slice(0, 10),
  };
  const name = `agora-${poll.id}-${slug(poll.title)}.json`;
  downloadBlob(JSON.stringify(payload, null, 2), name, 'application/json;charset=utf-8');
}

export function exportPollCSV(poll, threshold = THRESHOLD) {
  const lines = [];
  const header = ['groupe_type', 'groupe_nom', 'votants', 'statut_affichage', ...poll.options];
  lines.push(header.map(csvCell).join(';'));

  const res = poll.results;
  if (!res || !res.total) {
    lines.push(['total', 'Tous', '', `Masqué (< ${threshold} réponses)`, ...poll.options.map(() => '')].map(csvCell).join(';'));
  } else {
    lines.push(
      ['total', 'Tous', res.total.n, 'Visible', ...res.total.c].map(csvCell).join(';')
    );
  }

  if (res && res.by) {
    for (const dim of ['voie', 'niveau', 'cursus', 'classe']) {
      const groups = res.by[dim] || {};
      for (const [label, data] of Object.entries(groups)) {
        if (!data) {
          lines.push(
            [dim, label, '', `Masqué (< ${threshold} réponses)`, ...poll.options.map(() => '')]
              .map(csvCell)
              .join(';')
          );
        } else {
          lines.push([dim, label, data.n, 'Visible', ...data.c].map(csvCell).join(';'));
        }
      }
    }
  }

  const name = `agora-${poll.id}-${slug(poll.title)}.csv`;
  downloadBlob('\uFEFF' + lines.join('\r\n'), name, 'text/csv;charset=utf-8');
}

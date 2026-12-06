// App controller: boot, routing, layout and actions.

import { Store } from './store.js';
import { html, $, $$, download, toast } from './ui/dom.js';
import { openForm, confirmDialog, readFileText } from './ui/forms.js';
import * as V from './ui/views.js';
import * as R from './ui/views-registry.js';
import * as M from './core/model.js';
import { runIntegrity } from './core/integrity.js';
import { createSnapshot } from './core/snapshots.js';
import { consolidatedVersionDocument, continuityBrief, masterIndexDocument } from './core/export.js';
import { seedState } from './core/seed.js';
import * as Reader from './ui/reader.js';
import * as Studio from './ui/voice-studio.js';
import { displayVersion, versionFilename } from './core/ids.js';
import {
  LABELS, LABEL_HELP, VERIFICATIONS, PROTOCOL_STATUSES, MODALITY_STATUSES, VERSION_STATUSES,
  MANUSCRIPT_AVAILABILITY, PROJECT_STATUSES, PIECE_STATUSES, SOURCE_TYPES, ISSUE_KINDS, STAGE_ZERO_MODES, LEVELS,
} from './core/vocab.js';

const store = new Store();
const ui = { pieceVersion: {}, findings: [], query: '', modFilter: '', activityQuery: '', registryTab: 'protocols', persisted: false, memoryOnly: false };
const S = () => store.state;
const ctx = () => ({ now: new Date().toISOString(), actor: S().meta.author });
const today = () => new Date().toISOString().slice(0, 10);
const run = (fn) => store.commit((draft) => fn(draft, ctx()));
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

// ───────────── Routing ─────────────

const routes = [
  [/^#?\/?$/, V.dashboardView, 'home'],
  [/^#\/projects$/, V.projectsView, 'projects'],
  [/^#\/project\/([^/]+)$/, V.projectView, 'projects', ['id']],
  [/^#\/pieces$/, V.piecesView, 'pieces'],
  [/^#\/piece\/([^/]+)$/, V.pieceView, 'pieces', ['id']],
  [/^#\/version\/([^/]+)$/, V.versionView, 'pieces', ['id']],
  [/^#\/compare\/([^/]+)\/([^/]+)$/, V.compareView, 'pieces', ['a', 'b']],
  [/^#\/registry$/, (s, p) => { ui.registryTab = 'protocols'; return R.registryView(s, p, ui); }, 'registry'],
  [/^#\/modalities$/, (s, p) => { ui.registryTab = 'modalities'; return R.registryView(s, p, ui); }, 'registry'],
  [/^#\/protocol\/([^/]+)$/, R.protocolView, 'registry', ['id']],
  [/^#\/modality\/([^/]+)$/, R.modalityView, 'registry', ['id']],
  [/^#\/form\/([^/]+)$/, R.formView, 'registry', ['id']],
  [/^#\/snapshots$/, R.snapshotsView, 'more'],
  [/^#\/snapshot\/([^/]+)$/, R.snapshotView, 'more', ['id']],
  [/^#\/integrity$/, R.integrityView, 'more'],
  [/^#\/activity$/, R.activityView, 'more'],
  [/^#\/settings$/, R.settingsView, 'more'],
  [/^#\/voice$/, Studio.voiceView, 'more'],
  [/^#\/more$/, moreView, 'more'],
];

function moreView() {
  return html`<header class="page-head"><h1>More</h1></header>
  <nav class="more-list">
    <a href="#/snapshots">Master Index snapshots</a>
    <a href="#/integrity">Integrity checks</a>
    <a href="#/activity">Activity log</a>
    <a href="#/voice">My voice</a>
    <a href="#/settings">Settings & data</a>
  </nav>`;
}

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  projects: '<path d="M3 7h6l2 2h10v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  pieces: '<path d="M7 3h8l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M9 12h7M9 16h7"/>',
  registry: '<path d="M4 5h16M4 12h16M4 19h16"/><circle cx="8" cy="5" r="1.5"/><circle cx="14" cy="12" r="1.5"/><circle cx="10" cy="19" r="1.5"/>',
  snapshots: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',
  integrity: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  voice: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

function shell() {
  const side = [
    ['#/', 'home', 'Overview'], ['#/projects', 'projects', 'Projects'], ['#/pieces', 'pieces', 'Pieces'],
    ['#/registry', 'registry', 'Registry'], ['#/snapshots', 'snapshots', 'Snapshots'], ['#/integrity', 'integrity', 'Integrity'],
    ['#/activity', 'activity', 'Activity'], ['#/voice', 'voice', 'My voice'], ['#/settings', 'settings', 'Settings'],
  ];
  const bottom = [['#/', 'home', 'Overview'], ['#/pieces', 'pieces', 'Pieces'], ['#/projects', 'projects', 'Projects'], ['#/registry', 'registry', 'Registry'], ['#/more', 'more', 'More']];
  document.getElementById('app').innerHTML = `
    <aside class="sidebar" aria-label="Main navigation">
      <div class="brand"><span class="logo">PCP</span><span class="brand-text">Project Control<small>Protocol registry</small></span></div>
      <nav>${side.map(([h, k, l]) => `<a href="${h}" data-nav="${k}">${icon(k)}<span>${l}</span></a>`).join('')}</nav>
      <button class="btn ghost small install" id="installBtn" hidden>Install app</button>
    </aside>
    <main id="main" tabindex="-1"></main>
    <nav class="bottombar" aria-label="Main navigation">${bottom.map(([h, k, l]) => `<a href="${h}" data-bnav="${k}">${icon(k)}<span>${l}</span></a>`).join('')}</nav>`;
}

function render() {
  const hash = location.hash || '#/';
  let view = () => V.notFound('Page');
  let section = '';
  let params = {};
  for (const [re, fn, sec, names] of routes) {
    const m = re.exec(hash);
    if (m) {
      view = fn; section = sec;
      (names || []).forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); });
      break;
    }
  }
  const main = $('#main');
  const focused = document.activeElement && document.activeElement.id;
  const caret = focused && document.activeElement.selectionStart;
  main.innerHTML = String(view(S(), params, ui));
  // Active nav
  const sideKey = { more: hash.includes('snapshot') ? 'snapshots' : hash.includes('integrity') ? 'integrity' : hash.includes('activity') ? 'activity' : hash.includes('voice') ? 'voice' : 'settings' }[section] || section;
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === sideKey));
  $$('[data-bnav]').forEach((a) => a.classList.toggle('active', a.dataset.bnav === section));
  // Live inputs
  bindInput('#pieceSearch', (v) => { ui.query = v; });
  bindInput('#activitySearch', (v) => { ui.activityQuery = v; });
  const vp = $('#versionPicker');
  if (vp) vp.addEventListener('change', () => {
    ui.pieceVersion[vp.dataset.piece] = vp.value;
    if (Reader.readerVersionId() && Reader.readerVersionId() !== vp.value) Reader.close();
    render();
  });
  const mf = $('#modFilter');
  if (mf) mf.addEventListener('change', () => { ui.modFilter = mf.value; render(); });
  const studio = $('#voiceStudio');
  if (studio) Studio.mount(studio, S());
  else Studio.unmount();
  Reader.sync();
  if (focused && $(`#${focused}`)) { const el = $(`#${focused}`); el.focus(); try { el.setSelectionRange(caret, caret); } catch { /* not text */ } }
}

function bindInput(sel, set) {
  const el = $(sel);
  if (el) el.addEventListener('input', () => { set(el.value); render(); });
}

let lastHash = '';
function onRoute() {
  if (location.hash !== lastHash) ui.pieceVersion = {}; // a piece always opens on its canonical version
  const reading = Reader.readerVersionId();
  if (reading && location.hash !== `#/version/${reading}` && location.hash !== `#/piece/${reading.slice(0, 10)}`) Reader.close();
  render();
  if (location.hash !== lastHash) { window.scrollTo(0, 0); lastHash = location.hash; }
}

// ───────────── Option helpers ─────────────

const opt = (value, label) => ({ value, label });
const projectOptions = (none = 'Independent piece (no project)') => [opt('', none), ...Object.values(S().projects).sort((a, b) => a.title.localeCompare(b.title)).map((p) => opt(p.id, p.title))];
const modalityOptions = () => [opt('', '[UNRESOLVED] Not classified yet'), ...Object.values(S().modalities).map((m) => opt(m.id, `${m.name} (${m.status})`))];
const formOptions = () => [opt('', '[UNRESOLVED] Not classified yet'), ...Object.values(S().forms).map((f) => opt(f.id, `${S().modalities[f.modalityId]?.name} — ${f.name}`))];
const protocolOptions = (none = '— none —', exclude) => [opt('', none), ...Object.values(S().protocols).filter((p) => p.id !== exclude).map((p) => opt(p.id, `${p.name}${p.acronym ? ` (${p.acronym})` : ''}`))];
const versionOptions = (pieceId, none) => [opt('', none), ...M.versionsOf(S(), pieceId).map((v) => opt(v.id, `${displayVersion(v.major, v.minor)} — ${v.id}`))];
const parseTarget = (s) => { const [type, ...rest] = String(s).split(':'); return { type, id: rest.join(':') }; };

function identityDetails(err) {
  const d = err.details;
  if (!d || !(err.code === 'IDENTITY_EXISTS' || err.code === 'IDENTITY_VERIFY')) return err;
  const ids = [...(d.exact || []), ...(d.alias || []), ...(d.similar || []).map((x) => x.id)];
  const isProject = ids.some((id) => S().projects[id]);
  err.detailsHtml = String(html`<ul class="plain">${ids.map((id) => {
    const item = S().pieces[id] || S().projects[id];
    return html`<li><a href="#/${isProject ? 'project' : 'piece'}/${id}" target="_self">${item?.title}</a> ${S().pieces[id] ? html`<code>${id}</code>` : ''}${item?.aliases?.length ? html` <span class="muted small">aka ${item.aliases.join('; ')}</span>` : ''}</li>`;
  })}</ul>`);
  return err;
}

// ───────────── Actions ─────────────

const actions = {
  // Projects
  newProject() {
    openForm({
      title: 'New project',
      intro: 'A project is an overall undertaking. It can hold pieces in several modalities. The Project ID convention is not established yet, so none is assigned (MIDP 4.2).',
      fields: [
        { name: 'title', label: 'Project title', required: true },
        { name: 'description', label: 'Description', type: 'textarea', rows: 3 },
        { name: 'category', label: 'Category or purpose' },
        { name: 'status', label: 'Status', type: 'select', options: PROJECT_STATUSES, value: 'Active' },
        { name: 'aliases', label: 'Other names', help: 'Separate with commas.' },
        { name: 'location', label: 'Documentation location', help: 'Where the authoritative files live, e.g. a Drive folder.' },
        { name: 'identityConfirmed', label: 'I confirm this is a genuinely new project, not one of the similar projects above.', type: 'checkbox', revealOn: 'IDENTITY_VERIFY' },
      ],
      submitLabel: 'Create project',
      async onSubmit(v) {
        try { const id = await run((s, c) => M.registerProject(s, v, c)); toast('Project created'); go(`#/project/${id}`); } catch (e) { throw identityDetails(e); }
      },
    });
  },
  editProject(id) {
    const p = S().projects[id];
    openForm({
      title: 'Edit project',
      intro: 'Renaming keeps the project record; the previous title is kept as an alias.',
      fields: [
        { name: 'title', label: 'Title', required: true, value: p.title },
        { name: 'description', label: 'Description', type: 'textarea', rows: 3, value: p.description },
        { name: 'category', label: 'Category or purpose', value: p.category },
        { name: 'status', label: 'Status', type: 'select', options: PROJECT_STATUSES, value: p.status },
        { name: 'aliases', label: 'Other names', value: p.aliases.join(', '), help: 'Former titles are always kept.' },
        { name: 'location', label: 'Documentation location', value: p.location },
        { name: 'modalityIds', type: 'info', label: '' },
      ].filter((f) => f.type !== 'info'),
      async onSubmit(v) { await run((s, c) => M.updateProject(s, id, v, c)); toast('Project updated'); },
    });
  },

  // Pieces
  newPiece(arg) {
    const presetProject = arg && arg.startsWith('project:') ? arg.slice(8) : '';
    openForm({
      title: 'Register a piece',
      intro: 'The title is checked against every registered title and alias first. A genuinely new piece receives a permanent 10-character Piece ID.',
      fields: [
        { name: 'title', label: 'Title', required: true },
        { name: 'projectId', label: 'Project', type: 'select', options: projectOptions(), value: presetProject },
        { name: 'formId', label: 'Form', type: 'select', options: formOptions(), help: 'Choosing a form also sets its modality.' },
        { name: 'modalityId', label: 'Modality', type: 'select', options: modalityOptions(), showIf: (x) => !x.formId },
        { name: 'genre', label: 'Genre (descriptive, optional)', help: 'Genre does not create a separate form (PCP 2.6).' },
        { name: 'status', label: 'Status', type: 'select', options: PIECE_STATUSES, value: 'In development' },
        { name: 'aliases', label: 'Known aliases', help: 'Separate with commas.' },
        { name: 'location', label: 'Documentation location' },
        { name: 'legacyPieceId', label: 'Existing Piece ID (migration only)', help: 'Leave blank to allocate a new ID. Use only to preserve an ID already assigned under CPCP.', placeholder: 'e.g. 000000000G' },
        { name: 'identityConfirmed', label: 'I confirm this is a genuinely new piece, not one of the similar pieces listed.', type: 'checkbox', revealOn: 'IDENTITY_VERIFY' },
      ],
      submitLabel: 'Register',
      async onSubmit(v) {
        try {
          const id = await run((s, c) => M.registerPiece(s, v, c));
          toast(`Registered with Piece ID ${id}`);
          go(`#/piece/${id}`);
        } catch (e) { throw identityDetails(e); }
      },
    });
  },
  renamePiece(id) {
    const p = S().pieces[id];
    openForm({
      title: 'Rename piece',
      intro: `The Piece ID ${id} stays the same. “${p.title}” will remain searchable as an alias (PCP 5.3).`,
      fields: [{ name: 'title', label: 'New title', required: true, value: p.title }],
      submitLabel: 'Rename',
      async onSubmit(v) { try { await run((s, c) => M.renamePiece(s, id, v.title, c)); toast('Renamed — Piece ID unchanged'); } catch (e) { throw identityDetails(e); } },
    });
  },
  editPiece(id) {
    const p = S().pieces[id];
    openForm({
      title: 'Edit classification & details',
      fields: [
        { name: 'projectId', label: 'Project', type: 'select', options: projectOptions(), value: p.projectId || '' },
        { name: 'formId', label: 'Form', type: 'select', options: formOptions(), value: p.formId || '' },
        { name: 'modalityId', label: 'Modality', type: 'select', options: modalityOptions(), value: p.modalityId || '', showIf: (x) => !x.formId },
        { name: 'genre', label: 'Genre (descriptive)', value: p.genre },
        { name: 'status', label: 'Status', type: 'select', options: PIECE_STATUSES, value: p.status },
        { name: 'aliases', label: 'Aliases', value: p.aliases.join(', '), help: 'Former titles are always kept.' },
        { name: 'location', label: 'Documentation location', value: p.location },
      ],
      async onSubmit(v) {
        const patch = { ...v };
        if (patch.formId) delete patch.modalityId;
        await run((s, c) => M.updatePiece(s, id, patch, c));
        toast('Piece updated');
      },
    });
  },
  addComponent(id) {
    openForm({
      title: 'Add component',
      intro: 'A component is a distinct part of this work. Representations are different realisations of it — a score, a MIDI file and a recording can all represent one composition (PCP 2.8).',
      fields: [
        { name: 'title', label: 'Component title or description', required: true },
        { name: 'modalityId', label: 'Modality', type: 'select', options: modalityOptions() },
        { name: 'formId', label: 'Form', type: 'select', options: formOptions() },
        { name: 'representations', label: 'Representations', help: 'Separate with commas, e.g. Written score (PDF), MIDI, Recording (WAV).' },
        { name: 'location', label: 'Location' },
        { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
      ],
      async onSubmit(v) { await run((s, c) => M.addComponent(s, id, v, c)); toast('Component added'); },
    });
  },

  // Versions
  submitVersion(pieceId) {
    const p = S().pieces[pieceId];
    const has = M.versionsOf(S(), pieceId).length > 0;
    const nMaj = M.nextVersionNumbers(S(), pieceId, 'major');
    let nMin = null;
    try { nMin = has ? M.nextVersionNumbers(S(), pieceId, 'minor') : null; } catch { nMin = null; }
    const kindOptions = [opt('major', `${has ? 'New major version' : 'First version'} → ${displayVersion(nMaj.major, nMaj.minor)}`)];
    if (nMin) kindOptions.push(opt('minor', `Minor revision → ${displayVersion(nMin.major, nMin.minor)}`));
    kindOptions.push(opt('manual', 'Specific unallocated number (migration)'));
    openForm({
      title: `Submit a version — ${p.title}`,
      wide: true,
      intro: 'The text is preserved exactly as supplied and compared with every registered version before a Version ID is assigned. An identical resubmission does not create a new version.',
      fields: [
        { name: 'file', label: 'Load from a text file', type: 'file', accept: '.txt,.md,.markdown,.fountain,.text,text/plain', help: 'Plain text or Markdown. For Word files, paste the text below.' },
        { name: 'text', label: 'Manuscript text', type: 'textarea', rows: 10, mono: true, placeholder: 'Paste the manuscript exactly as it is…' },
        { name: 'availability', label: 'Manuscript availability', type: 'select', options: MANUSCRIPT_AVAILABILITY, value: 'Complete' },
        { name: 'limitation', label: 'Describe the limitation', showIf: (x) => x.availability !== 'Complete', help: 'Missing pages, damage, why the text is unavailable…' },
        { name: 'kind', label: 'Version number', type: 'select', options: kindOptions },
        { name: 'major', label: 'Major (1–999)', type: 'number', showIf: (x) => x.kind === 'manual' },
        { name: 'minor', label: 'Minor (0–999)', type: 'number', value: '0', showIf: (x) => x.kind === 'manual' },
        { name: 'status', label: 'Version status', type: 'select', options: VERSION_STATUSES, value: 'Working' },
        { name: 'sourceVersionId', label: 'Source version (what this derives from)', type: 'select', options: [opt('', '[UNRESOLVED] Unknown'), opt('__none', 'None — this is an original'), ...versionOptions(pieceId, '').slice(1)], value: has ? '' : '__none' },
        { name: 'chronologicalPredecessorId', label: 'Chronological predecessor', type: 'select', options: versionOptions(pieceId, '— none / unknown —'), help: 'Can differ from the source version (PCP 5.10).' },
        { name: 'originalCreationDate', label: 'Original creation date', type: 'date', help: 'Leave blank if unknown. Dates are never guessed.' },
        { name: 'originalCreationDateSource', label: 'Source of that date', showIf: (x) => Boolean(x.originalCreationDate), placeholder: 'e.g. file metadata, author statement' },
        { name: 'authorStatedDate', label: 'Author-stated creation date', type: 'date' },
        { name: 'chronologicalPosition', label: 'Chronological position (if known)', placeholder: 'e.g. written between v1 and v2' },
        { name: 'sourceType', label: 'Provenance — source type', type: 'select', options: [opt('', '— not recorded —'), ...SOURCE_TYPES.map((t) => opt(t, t))], value: 'Author-supplied manuscript' },
        { name: 'sourceFilename', label: 'Source filename' },
        { name: 'sourceDate', label: 'Source date', type: 'date' },
        { name: 'provenanceNote', label: 'Provenance note', type: 'textarea', rows: 2 },
        { name: 'location', label: 'Storage location of this version' },
        { name: 'makeCanonical', label: 'Make this the canonical version. (Your decision as the author; the date is recorded.)', type: 'checkbox', value: !has },
        { name: 'acceptWhitespaceDifference', label: 'This is a distinct version even though only whitespace differs.', type: 'checkbox', revealOn: 'WHITESPACE_ONLY' },
      ],
      submitLabel: 'Compare & register',
      async onSubmit(v) {
        const input = { ...v, pieceId };
        if (v.file) {
          input.text = await readFileText(v.file);
          if (!input.sourceFilename) input.sourceFilename = v.file.name;
        }
        delete input.file;
        if (input.sourceVersionId === '__none') { input.sourceVersionId = null; input.lineageNone = true; }
        const makeCanonical = input.makeCanonical;
        delete input.makeCanonical;
        const r = await run((s, c) => {
          const res = M.submitVersion(s, input, c);
          if (makeCanonical && s.pieces[pieceId].canonical?.versionId !== res.versionId) {
            M.designateCanonical(s, pieceId, res.versionId, { authorConfirmed: true, confirmedBy: c.actor, date: today(), note: 'Designated when the version was added.' }, c);
          }
          return res;
        });
        const vt = displayVersion(S().versions[r.versionId].major, S().versions[r.versionId].minor);
        const canon = S().pieces[pieceId].canonical;
        if (r.outcome === 'identical') {
          toast(`Identical to ${vt} — no new version. Comparison recorded.`, 'info');
        } else if (canon && canon.versionId !== r.versionId) {
          const ct = S().versions[canon.versionId];
          toast(`Saved as ${vt}. The page still opens on your canonical ${displayVersion(ct.major, ct.minor)} — choose ${vt} from the version menu.`, 'info');
        } else {
          toast(`Saved as ${vt}${canon ? ' — your canonical version' : ''}`);
        }
        delete ui.pieceVersion[pieceId];
        if (Reader.readerVersionId()) Reader.close();
        go(`#/piece/${pieceId}`);
      },
    });
  },
  designateCanonical(versionId) {
    const v = S().versions[versionId];
    const p = S().pieces[v.pieceId];
    openForm({
      title: 'Designate canonical version',
      intro: `Only the author may designate ${displayVersion(v.major, v.minor)} (${versionId}) as canonical for “${p.title}”. Latest and canonical are independent (PCP 5.9).${p.canonical ? ` The current designation (${p.canonical.versionId}) will move to history.` : ''}`,
      fields: [
        { name: 'confirmedBy', label: 'Confirmed by', required: true, value: S().meta.author },
        { name: 'date', label: 'Date of confirmation', type: 'date', value: today(), required: true },
        { name: 'note', label: 'Note', type: 'textarea', rows: 2 },
        { name: 'authorConfirmed', label: 'I am the author and I designate this version as canonical.', type: 'checkbox' },
      ],
      submitLabel: 'Designate canonical',
      async onSubmit(x) { await run((s, c) => M.designateCanonical(s, p.id, versionId, x, c)); toast('Canonical version recorded'); },
    });
  },
  withdrawCanonical(pieceId) {
    openForm({
      title: 'Withdraw canonical designation',
      intro: 'The piece will show the canonical version as pending. The earlier designation stays in history.',
      fields: [
        { name: 'confirmedBy', label: 'Withdrawn by', value: S().meta.author, required: true },
        { name: 'reason', label: 'Reason', type: 'textarea', rows: 2 },
        { name: 'authorConfirmed', label: 'I am the author and I withdraw this designation.', type: 'checkbox' },
      ],
      submitLabel: 'Withdraw', danger: true,
      async onSubmit(x) { await run((s, c) => M.withdrawCanonical(s, pieceId, x, c)); toast('Canonical designation withdrawn'); },
    });
  },
  correctVersion(versionId) {
    const v = S().versions[versionId];
    const fields = {
      originalCreationDate: 'Original creation date', originalCreationDateSource: 'Source of creation date', authorStatedDate: 'Author-stated date',
      chronologicalPosition: 'Chronological position', sourceVersionId: 'Source version', chronologicalPredecessorId: 'Chronological predecessor',
      status: 'Version status', location: 'Location',
    };
    const isDate = (x) => x.field === 'originalCreationDate' || x.field === 'authorStatedDate';
    const isRef = (x) => x.field === 'sourceVersionId' || x.field === 'chronologicalPredecessorId';
    const others = versionOptions(v.pieceId, '— none / unknown —').filter((o) => o.value !== versionId);
    openForm({
      title: `Record a correction — ${versionId}`,
      intro: 'Version records are never silently overwritten. The previous value, the new value and your reason are kept. The manuscript and Version ID cannot be corrected — submit a new version instead.',
      fields: [
        { name: 'field', label: 'Field to correct', type: 'select', options: Object.entries(fields).map(([k, l]) => opt(k, `${l} (now: ${v[k] || '—'})`)) },
        { name: 'valueText', label: 'Corrected value', showIf: (x) => !isDate(x) && !isRef(x) && x.field !== 'status' },
        { name: 'valueDate', label: 'Corrected date', type: 'date', showIf: isDate },
        { name: 'valueRef', label: 'Corrected reference', type: 'select', options: others, showIf: isRef },
        { name: 'valueStatus', label: 'Corrected status', type: 'select', options: VERSION_STATUSES, value: v.status, showIf: (x) => x.field === 'status' },
        { name: 'reason', label: 'Reason for the correction', type: 'textarea', rows: 2, required: true },
      ],
      submitLabel: 'Record correction',
      async onSubmit(x) {
        const value = isDate(x) ? x.valueDate : isRef(x) ? x.valueRef : x.field === 'status' ? x.valueStatus : x.valueText;
        const r = await run((s, c) => M.correctVersion(s, versionId, { field: x.field, value, reason: x.reason }, c));
        toast(r ? 'Correction recorded' : 'No change — value was already the same', r ? 'ok' : 'info');
      },
    });
  },
  listen(versionId) {
    const v = S().versions[versionId];
    if (!v || !v.manuscript.text) {
      toast('There is no manuscript text to read yet. Tap “Add the manuscript”, paste the text, then tap Listen.', 'info');
      return;
    }
    if (!Reader.canRead()) {
      openForm({
        title: 'Read-aloud isn’t available here',
        submitLabel: 'OK',
        fields: [{ name: 'why', type: 'info', label: 'The browser or app this page is open in doesn’t allow websites to speak. Open the same link in Safari (iPhone, iPad, Mac), Chrome or Microsoft Edge and the Listen button will read the manuscript aloud.' }],
        onSubmit() {},
      });
      return;
    }
    Reader.startReading(v, S().pieces[v.pieceId].title);
  },
  exportVersionDoc(versionId) {
    download(versionFilename(versionId), consolidatedVersionDocument(S(), versionId));
    toast(`Downloaded ${versionFilename(versionId)}`);
  },
  exportBrief(pieceId) {
    download(`${pieceId}-resume-brief.md`, continuityBrief(S(), pieceId));
    toast('Resume brief downloaded');
  },
  async copyManuscript(versionId) {
    try { await navigator.clipboard.writeText(S().versions[versionId].manuscript.text); toast('Manuscript copied'); }
    catch { toast('Copy is not available here — select the text instead.', 'info'); }
  },
  compareWith(versionId) {
    const other = $('#compareWith')?.value;
    if (!other) return;
    const a = S().versions[other];
    const b = S().versions[versionId];
    const [x, y] = (a.major - b.major || a.minor - b.minor) < 0 ? [other, versionId] : [versionId, other];
    go(`#/compare/${x}/${y}`);
  },

  // Records
  addRecord(t) { recordForm({ target: parseTarget(t) }); },
  addDecision(t) { recordForm({ target: parseTarget(t), decision: true }); },
  supersedeRecord(id) {
    const r = S().records.find((x) => x.id === id);
    recordForm({ target: r.target, supersede: r });
  },

  // Issues
  addIssue(t) {
    openForm({
      title: 'Log a question or conflict',
      intro: '[UNRESOLVED] is reserved for genuine questions or conflicts found in the material. Questions an assistant would like to ask belong under “Question to ask the author” (PCP 4.3 rule 21).',
      fields: [
        { name: 'kind', label: 'Kind', type: 'select', options: Object.entries(ISSUE_KINDS).map(([k, l]) => opt(k, l)) },
        { name: 'text', label: 'Question or conflict', type: 'textarea', rows: 3, required: true },
        { name: 'sources', label: 'Relevant sources', type: 'textarea', rows: 2, showIf: (x) => x.kind !== 'question' },
        { name: 'interpretations', label: 'Possible interpretations', type: 'textarea', rows: 2, showIf: (x) => x.kind !== 'question' },
        { name: 'raisedBy', label: 'Raised by', value: S().meta.author },
      ],
      submitLabel: 'Log',
      async onSubmit(v) { await run((s, c) => M.addIssue(s, { ...v, target: parseTarget(t) }, c)); toast('Logged'); },
    });
  },
  resolveIssue(id) {
    const i = S().issues.find((x) => x.id === id);
    openForm({
      title: 'Record the author’s resolution',
      intro: i.text,
      fields: [
        { name: 'decision', label: 'Author decision', type: 'textarea', rows: 3, required: true },
        { name: 'date', label: 'Date of decision', type: 'date', value: today() },
        { name: 'changes', label: 'Resulting documentation changes', type: 'textarea', rows: 2 },
        { name: 'decidedBy', label: 'Decided by', value: S().meta.author },
        { name: 'authorConfirmed', label: 'This is the author’s decision.', type: 'checkbox' },
      ],
      submitLabel: 'Record resolution',
      async onSubmit(v) { await run((s, c) => M.resolveIssue(s, id, v, c)); toast('Resolution recorded'); },
    });
  },

  // Protocols
  newProtocol() {
    openForm({
      title: 'Register a protocol',
      intro: 'Registration does not activate a protocol. Activation is an author decision (PCP 3.7).',
      fields: [
        { name: 'name', label: 'Protocol name', required: true },
        { name: 'acronym', label: 'Acronym or identifier' },
        { name: 'level', label: 'Architectural level', type: 'select', options: Object.entries(LEVELS).map(([k, l]) => opt(k, l)), value: '4' },
        { name: 'parentId', label: 'Parent protocol', type: 'select', options: protocolOptions() },
        { name: 'status', label: 'Status', type: 'select', options: PROTOCOL_STATUSES.filter((x) => !['Active', 'Retired', 'Superseded', 'Suspended'].includes(x)), value: 'Proposed' },
        { name: 'version', label: 'Initial version (Major.Minor.Patch)', placeholder: '1.0.0', help: 'Leave blank if not yet established.' },
        { name: 'date', label: 'Version date', type: 'date', showIf: (x) => Boolean(x.version) },
        { name: 'summary', label: 'Summary of this version', type: 'textarea', rows: 2, showIf: (x) => Boolean(x.version) },
        { name: 'source', label: 'Source or predecessor', showIf: (x) => Boolean(x.version) },
        { name: 'location', label: 'Authoritative document location' },
        { name: 'dependencies', label: 'Dependencies', help: 'Separate with commas.' },
        { name: 'compatibility', label: 'Compatibility requirements', type: 'textarea', rows: 2 },
      ],
      submitLabel: 'Register',
      async onSubmit(v) { const id = await run((s, c) => M.registerProtocol(s, v, c)); toast('Protocol registered'); go(`#/protocol/${id}`); },
    });
  },
  addProtocolVersion(id) {
    const p = S().protocols[id];
    const cur = M.currentProtocolVersion(p);
    openForm({
      title: `Record a new version — ${p.acronym || p.name}`,
      intro: `Earlier version records are kept unchanged (PCP 3.5). Major = architectural change; Minor = added or changed capability; Patch = corrections and small refinements.${cur ? ` Current: v${cur.version}.` : ''}`,
      fields: [
        { name: 'version', label: 'Version (Major.Minor.Patch)', required: true, placeholder: cur ? cur.version : '1.0.0' },
        { name: 'date', label: 'Revision date', type: 'date', value: today() },
        { name: 'versionStatus', label: 'Version status', type: 'select', options: PROTOCOL_STATUSES, value: 'Working Draft' },
        { name: 'summary', label: 'Summary of changes', type: 'textarea', rows: 3 },
        { name: 'source', label: 'Source version or architecture' },
        { name: 'versionCompatibility', label: 'Compatibility implications', type: 'textarea', rows: 2 },
        { name: 'approvalStatus', label: 'Approval status', value: 'Pending author approval' },
        { name: 'approvalDate', label: 'Author approval date', type: 'date' },
      ],
      submitLabel: 'Record version',
      async onSubmit(v) { await run((s, c) => M.addProtocolVersion(s, id, v, c)); toast('Version recorded'); },
    });
  },
  setProtocolStatus(id) {
    const p = S().protocols[id];
    openForm({
      title: `Change status — ${p.acronym || p.name}`,
      intro: 'Activation, suspension, retirement and supersession are author decisions. Retiring a protocol never erases its record (PCP 3.8).',
      fields: [
        { name: 'status', label: 'New status', type: 'select', options: PROTOCOL_STATUSES, value: p.status },
        { name: 'note', label: 'Note', type: 'textarea', rows: 2 },
        { name: 'replacementId', label: 'Replaced by', type: 'select', options: protocolOptions('— none —', id), showIf: (x) => x.status === 'Retired' || x.status === 'Superseded' },
        { name: 'migration', label: 'Migration information', type: 'textarea', rows: 2, showIf: (x) => x.status === 'Retired' || x.status === 'Superseded' },
        { name: 'authorConfirmed', label: 'This is the author’s decision.', type: 'checkbox' },
      ],
      submitLabel: 'Change status',
      async onSubmit(v) { await run((s, c) => M.setProtocolStatus(s, id, v, c)); toast('Status updated'); },
    });
  },
  editProtocol(id) {
    const p = S().protocols[id];
    openForm({
      title: `Edit details — ${p.acronym || p.name}`,
      fields: [
        { name: 'acronym', label: 'Acronym or identifier', value: p.acronym },
        { name: 'parentId', label: 'Parent protocol', type: 'select', options: protocolOptions('— none —', id), value: p.parentId || '' },
        { name: 'location', label: 'Authoritative document location', value: p.location },
        { name: 'dependencies', label: 'Dependencies', value: p.dependencies.join(', ') },
        { name: 'related', label: 'Related protocols', value: p.related.join(', ') },
        { name: 'compatibility', label: 'Compatibility requirements', type: 'textarea', rows: 2, value: p.compatibility },
        { name: 'migration', label: 'Migration information', type: 'textarea', rows: 2, value: p.migration },
      ],
      async onSubmit(v) { await run((s, c) => M.updateProtocolDetails(s, id, v, c)); toast('Details saved'); },
    });
  },

  // Modalities & forms
  newModality() {
    openForm({
      title: 'Register a modality',
      intro: 'A new modality gets its own dedicated Modality Documentation Protocol, registered under MIDP as Proposed (MIDP 6.6).',
      fields: [
        { name: 'name', label: 'Modality name', required: true, placeholder: 'e.g. Performance' },
        { name: 'description', label: 'Scope and distinction from existing modalities', type: 'textarea', rows: 3 },
        { name: 'status', label: 'Status', type: 'select', options: ['Proposed', 'Registered', 'Under Development'], value: 'Proposed' },
      ],
      submitLabel: 'Register',
      async onSubmit(v) { const id = await run((s, c) => M.registerModality(s, v, c)); toast('Modality registered'); go(`#/modality/${id}`); },
    });
  },
  newForm(modalityId) {
    const m = S().modalities[modalityId];
    openForm({
      title: `Add a form to ${m.name}`,
      intro: 'The form joins this modality’s form registry and gets its own Form Documentation Protocol (MIDP 7.4). Genre alone is not a form.',
      fields: [
        { name: 'name', label: 'Form name', required: true },
        { name: 'status', label: 'Status', type: 'select', options: ['Proposed', 'Registered', 'Under Development'], value: 'Proposed' },
      ],
      submitLabel: 'Add form',
      async onSubmit(v) { await run((s, c) => M.registerForm(s, { ...v, modalityId }, c)); toast('Form registered'); },
    });
  },
  setModalityStatus(id) { registryStatusForm('modality', id); },
  setFormStatus(id) { registryStatusForm('form', id); },

  // Snapshots
  createSnapshot() {
    openForm({
      title: 'Save a Master Index snapshot',
      intro: 'Saves the current registry state. Earlier snapshots are never changed. Manuscripts are referenced by fingerprint rather than copied.',
      fields: [{ name: 'scope', label: 'Scope of this update', placeholder: 'e.g. Registered three short stories' }],
      submitLabel: 'Save snapshot',
      async onSubmit(v) {
        const id = await run((s, c) => createSnapshot(s, { scope: v.scope, actor: c.actor }, c));
        toast(`Snapshot ${id} saved`);
        go(`#/snapshot/${id}`);
      },
    });
  },
  exportSnapshot(id) {
    const snap = S().snapshots.find((x) => x.id === id);
    download(`${id}.json`, JSON.stringify(snap, null, 2), 'application/json');
  },
  exportMasterIndex() {
    download(`master-index-${today()}.md`, masterIndexDocument(S()));
    toast('Master Index downloaded');
  },

  // Data
  async exportBackup() {
    const stamp = new Date().toISOString();
    await store.commit((s) => { s.meta.lastBackupAt = stamp; });
    download(`pcp-backup-${stamp.slice(0, 10)}.json`, JSON.stringify(S(), null, 1), 'application/json');
    toast('Backup downloaded');
  },
  importBackup() {
    openForm({
      title: 'Import a backup',
      intro: 'Replaces the registry on this device with the backup. The current registry is saved as a safety copy first.',
      fields: [{ name: 'file', label: 'Backup file (.json)', type: 'file', accept: '.json,application/json' }],
      submitLabel: 'Import', danger: true,
      async onSubmit(v) {
        if (!v.file) throw new Error('Choose a backup file.');
        let data;
        try { data = JSON.parse(await readFileText(v.file)); } catch { throw new Error('That file is not valid JSON.'); }
        await store.replaceState(data);
        toast('Backup imported');
        go('#/');
      },
    });
  },
  async restoreDaily() {
    const keys = await store.listBackups();
    if (!keys.length) { toast('No safety copies on this device yet.', 'info'); return; }
    openForm({
      title: 'Restore a safety copy',
      intro: 'The app keeps one copy per day for 14 days, plus a copy before each import or reset. The current registry is saved as a copy before restoring.',
      fields: [{ name: 'key', label: 'Copy', type: 'select', options: keys }],
      submitLabel: 'Restore', danger: true,
      async onSubmit(v) {
        const b = await store.getBackup(v.key);
        await store.replaceState(structuredClone(b.state));
        await run((s, c) => { s.audit.push({ id: `aud_restore_${Date.now()}`, at: c.now, actor: c.actor, action: 'registry.restore', summary: `Registry restored from safety copy ${v.key}`, target: null }); });
        toast('Restored');
        go('#/');
      },
    });
  },
  resetRegistry() {
    openForm({
      title: 'Reset registry',
      intro: 'This replaces everything on this device with a fresh registry. The current registry is kept as a safety copy. Type RESET to confirm.',
      fields: [{ name: 'confirm', label: 'Type RESET', required: true }],
      submitLabel: 'Reset', danger: true,
      async onSubmit(v) {
        if (v.confirm.trim() !== 'RESET') throw new Error('Type RESET in capitals to confirm.');
        const author = S().meta.author;
        const fresh = seedState();
        fresh.meta.author = author;
        await store.replaceState(fresh);
        toast('Registry reset');
        go('#/');
      },
    });
  },
  editAuthor() {
    openForm({
      title: 'Author name',
      fields: [{ name: 'author', label: 'Name recorded on actions', required: true, value: S().meta.author }],
      async onSubmit(v) {
        await run((s, c) => { const old = s.meta.author; s.meta.author = v.author.trim(); s.audit.push({ id: `aud_author_${Date.now()}`, at: c.now, actor: v.author.trim(), action: 'settings.author', summary: `Author name changed from “${old}” to “${v.author.trim()}”`, target: null }); });
        toast('Saved');
      },
    });
  },
  startSession() {
    openForm({
      title: 'Start a documentation session',
      intro: 'Stage Zero identifies the starting condition of the work (PCP 7.1). Protocol Addition A controls when documentation is generated and defaults to OFF; it does not carry over from earlier sessions (PCP 7.2).',
      fields: [
        { name: 'mode', label: 'Stage Zero mode', type: 'select', options: STAGE_ZERO_MODES, value: 'Update' },
        { name: 'additionA', label: 'Protocol Addition A', type: 'select', options: ['OFF', 'SINGLE-INPUT', 'BATCH'], value: 'OFF' },
        { name: 'scope', label: 'What this session covers', type: 'textarea', rows: 2 },
      ],
      submitLabel: 'Start',
      async onSubmit(v) { await run((s, c) => M.startSession(s, v, c)); toast('Session started'); },
    });
  },
  async endSession() { await run((s, c) => M.endSession(s, c)); toast('Session ended'); },
};

function recordForm({ target, decision = false, supersede = null }) {
  const base = supersede || {};
  openForm({
    title: supersede ? 'Supersede record' : decision ? 'Record an author decision' : 'Add a record',
    intro: supersede
      ? html`The earlier record stays in the history, marked [SUPERSEDED]. Earlier text: “${supersede.text}”`
      : decision
        ? 'Record the decision with enough context to preserve its meaning (PCP 4.3 rule 22).'
        : 'Every record carries a classification label. [ESTABLISHED] needs (Direct) or (Author) verification.',
    fields: [
      { name: 'label', label: 'Classification', type: 'select', options: LABELS.filter((l) => l !== 'SUPERSEDED').map((l) => opt(l, `[${l}] — ${LABEL_HELP[l]}`)), value: decision ? 'ESTABLISHED' : base.label || 'WORKING' },
      { name: 'verification', label: 'Verification', type: 'select', options: [opt('', '— none —'), ...VERIFICATIONS.map((x) => opt(x, `(${x})`))], value: decision ? 'Author' : base.verification || '' },
      { name: 'carriedSource', label: 'Carried from (source)', showIf: (x) => x.verification === 'Carried', value: base.carriedSource || '' },
      { name: 'carriedDate', label: 'Carried — date', type: 'date', showIf: (x) => x.verification === 'Carried', value: base.carriedDate || '' },
      { name: 'text', label: decision ? 'Decision' : 'Content', type: 'textarea', rows: 4, required: true },
      { name: 'verbatim', label: '[VERBATIM] — preserve this wording exactly as supplied', type: 'checkbox' },
      { name: 'context', label: 'Context', type: 'textarea', rows: 2, value: base.context || '' },
      { name: 'source', label: 'Source', value: base.source || '' },
    ],
    submitLabel: supersede ? 'Supersede' : 'Save record',
    async onSubmit(v) {
      const input = { ...v, kind: decision || base.kind === 'decision' ? 'decision' : 'note', target };
      if (supersede) await run((s, c) => M.supersedeRecord(s, supersede.id, input, c));
      else await run((s, c) => M.addRecord(s, input, c));
      toast('Record saved');
    },
  });
}

function registryStatusForm(type, id) {
  const item = (type === 'form' ? S().forms : S().modalities)[id];
  openForm({
    title: `Change status — ${item.name}`,
    intro: 'Registration and activation are separate states. Activating, suspending or retiring is an author decision.',
    fields: [
      { name: 'status', label: 'New status', type: 'select', options: MODALITY_STATUSES, value: item.status },
      { name: 'note', label: 'Note', type: 'textarea', rows: 2 },
      { name: 'authorConfirmed', label: 'This is the author’s decision.', type: 'checkbox' },
    ],
    async onSubmit(v) { await run((s, c) => M.setRegistryStatus(s, type, id, v.status, v, c)); toast('Status updated'); },
  });
}

// ───────────── Boot ─────────────

async function boot() {
  shell();
  await store.init();
  ui.persisted = Boolean(store.persisted);
  ui.memoryOnly = store.memoryOnly;
  // PCP 7.2: session settings never carry into a new app session.
  if (M.activeSession(S())) {
    await store.commit((s) => {
      const open = M.activeSession(s);
      open.endedAt = new Date().toISOString();
      s.audit.push({ id: `aud_ses_${Date.now()}`, at: open.endedAt, actor: 'System', action: 'session.end', summary: 'Previous documentation session closed automatically when the app was reopened (PCP 7.2)', target: null });
    });
  }
  ui.findings = runIntegrity(S(), { verifyHashes: false });
  store.subscribe(() => { ui.findings = runIntegrity(S(), { verifyHashes: false }); render(); });

  document.addEventListener('click', (e) => {
    const para = e.target.closest('.manuscript[data-version] .para');
    if (para) {
      const v = S().versions[para.closest('.manuscript').dataset.version];
      if (v && Reader.onManuscriptClick(e, v, S().pieces[v.pieceId].title)) return;
    }
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const fn = actions[b.dataset.action];
    if (!fn) return;
    e.preventDefault();
    Promise.resolve(fn(b.dataset.id)).catch((err) => { console.error(err); toast(err.message || String(err), 'error'); });
  });
  window.addEventListener('hashchange', onRoute);
  onRoute();

  // Full manuscript fingerprint check once, after first paint.
  setTimeout(() => { ui.findings = runIntegrity(S()); if (location.hash.includes('integrity') || !location.hash || location.hash === '#/') render(); }, 400);

  // Installation
  let deferred;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker?.register('./sw.js').catch(() => { /* offline support unavailable here */ });
  }
}

boot().catch((err) => {
  console.error(err);
  document.getElementById('app').innerHTML = `<div class="fatal"><h1>The app could not start</h1><p>${String(err.message || err).replace(/</g, '&lt;')}</p></div>`;
});

export { confirmDialog };

import './style.css';
import { formatFileSize, parseProjectFiles } from './parser.js';
import { createAutoSummary } from './summaryHelper.js';
import { createTxtDocument, downloadText, renderTxtPreview } from './generators/txtGenerator.js';
import { generateDocx, renderDocxPreview } from './generators/docxGenerator.js';
import { generatePdf, renderPdfPreview } from './generators/pdfGenerator.js';
import { searchTagRecords, TAG_DATABASE_COUNT } from './tagDatabase.js';

const state = {
  reports: [],
  sourceFiles: new Map(),
  summary: '',
  summaryMode: 'auto',
  resultSearch: '',
  tagAccessFilter: 'all',
};
const viewTitles = {
  'view-parser': 'Upload & Parser',
  'view-tags': 'Referensi Tag InTouch',
  'view-txt': 'Generator TXT',
  'view-docx': 'Generator DOCX',
  'view-pdf': 'Generator PDF',
};
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function navigate(viewId) {
  const targetId = viewTitles[viewId] ? viewId : 'view-parser';
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === targetId));
  $$('.nav-link').forEach((link) => {
    const active = link.dataset.view === targetId;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  $('#current-page-title').textContent = viewTitles[targetId];
  if (location.hash !== `#${targetId}`) history.replaceState(null, '', `#${targetId}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showToast(message, type = 'success') {
  const toast = $('#toast');
  toast.textContent = message;
  toast.className = `toast visible ${type}`;
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove('visible'), 4200);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function totalUniqueTags() {
  return new Set(state.reports.flatMap((report) => report.tags.map((tag) => tag.name))).size;
}

function formatTagLimits(record) {
  if (!record) return '—';
  const bounds = [
    `EU ${record.minEU || '—'}–${record.maxEU || '—'}`,
    `Raw ${record.minRaw || '—'}–${record.maxRaw || '—'}`,
  ];
  if (record.maxMessageLength) bounds.push(`Pesan maks. ${record.maxMessageLength}`);
  return bounds.join('; ');
}

function renderPreviewList(items, emptyText) {
  if (!items.length) return `<p class="preview-empty">${escapeHtml(emptyText)}</p>`;
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

function renderPreviewTags(tags) {
  if (!tags.length) return '<p class="preview-empty">Tidak ada tag yang terdeteksi.</p>';
  const rows = tags.map((tag) => `
    <tr>
      <td><code>${escapeHtml(tag.name)}</code></td>
      <td>${escapeHtml(tag.type)}</td>
      <td>${escapeHtml([tag.read && 'Read', tag.write && 'Write'].filter(Boolean).join(' / ') || '—')}</td>
      <td>${escapeHtml(tag.database?.comment || '—')}</td>
    </tr>`).join('');
  return `<div class="source-preview-table-wrap"><table class="source-preview-table">
    <thead><tr><th>Tag</th><th>Klasifikasi</th><th>Akses</th><th>Komentar Referensi</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderWinPreview(preview) {
  return `
    <article class="source-clean-preview source-preview-win">
      <header class="source-preview-header">
        <span class="source-preview-type">.WIN · DEFINISI LAYAR</span>
        <strong>${escapeHtml(preview.fileName)}</strong>
      </header>
      <div class="source-preview-window"><small>NAMA WINDOW</small><strong>${escapeHtml(preview.windowName)}</strong></div>
      <div class="source-preview-grid">
        <section><h4>Kontrol UI / Tombol</h4>${renderPreviewList(preview.buttons, 'Tidak ada label UI yang terdeteksi.')}</section>
        <section><h4>Equipment / Item Mapping</h4>${renderPreviewList(preview.equipment, 'Tidak ada equipment/item yang terdeteksi.')}</section>
        <section class="source-preview-wide"><h4>Referensi Tag pada Window</h4>${renderPreviewTags(preview.tags)}</section>
      </div>
    </article>`;
}

function renderWvwPreview(preview) {
  const scripts = preview.scriptBlocks.length
    ? preview.scriptBlocks.map((block) => `
      <section class="wvw-script-block">
        <h5>${escapeHtml(block.title)}</h5>
        <pre>${escapeHtml(block.lines.join('\n'))}</pre>
      </section>`).join('')
    : '<p class="preview-empty">Tidak ada statement QuickScript valid yang terdeteksi.</p>';
  const events = preview.events.length
    ? `<div class="source-preview-table-wrap"><table class="source-preview-table">
      <thead><tr><th>Pemicu</th><th>Tag Event</th><th>Kode</th></tr></thead>
      <tbody>${preview.events.map((event) => `<tr><td>${escapeHtml(event.trigger)}</td><td><code>${escapeHtml(event.tag)}</code></td><td>${escapeHtml(event.code)}</td></tr>`).join('')}</tbody>
    </table></div>`
    : '<p class="preview-empty">Tidak ada assignment kode event numerik yang terdeteksi.</p>';
  return `
    <article class="source-clean-preview source-preview-wvw">
      <header class="source-preview-header">
        <span class="source-preview-type">.WVW · LOGIKA &amp; SCRIPT</span>
        <strong>${escapeHtml(preview.fileName)}</strong>
      </header>
      <div class="source-preview-window"><small>NAMA WINDOW</small><strong>${escapeHtml(preview.windowName)}</strong></div>
      <section class="source-preview-section"><h4>QuickScript per Blok Logika</h4>${scripts}</section>
      <section class="source-preview-section"><h4>Tag Read / Write pada Script</h4>${renderPreviewTags(preview.tags)}</section>
      <section class="source-preview-section"><h4>Kode Event</h4>${events}</section>
    </article>`;
}

function renderFilePreview(preview) {
  return preview.extension === 'win' ? renderWinPreview(preview) : renderWvwPreview(preview);
}

function renderTagCatalog(query = '') {
  const results = $('#tag-search-results');
  const count = $('#tag-search-count');
  if (!query.trim()) {
    count.textContent = `${TAG_DATABASE_COUNT.toLocaleString('id-ID')} tag tersedia di database lokal`;
    results.innerHTML = '<p class="catalog-placeholder">Cari nama tag, komentar, tipe, sumber, atau item I/O.</p>';
    return;
  }

  const { records, total } = searchTagRecords(query, 100);
  count.textContent = `${total.toLocaleString('id-ID')} tag cocok${total > records.length ? ' · menampilkan 100 pertama' : ''}`;
  if (!records.length) {
    results.innerHTML = '<p class="catalog-placeholder">Tidak ada tag yang cocok dengan pencarian.</p>';
    return;
  }

  const rows = records.map((tag) => `
    <tr>
      <td><code>${escapeHtml(tag.name)}</code></td>
      <td>${escapeHtml(tag.comment || '—')}</td>
      <td>${escapeHtml([tag.tagType, tag.dataType].filter(Boolean).join(' / ') || '—')}</td>
      <td>${escapeHtml([tag.source, tag.alarmGroup].filter(Boolean).join(' / ') || '—')}</td>
      <td>${escapeHtml(tag.ioItem || '—')}</td>
      <td>${escapeHtml(formatTagLimits(tag))}</td>
    </tr>`).join('');
  results.innerHTML = `<div class="catalog-table-wrap"><table class="catalog-table">
    <thead><tr><th>Nama Tag</th><th>Komentar</th><th>Tipe Tag / Data</th><th>Sumber / Alarm Group</th><th>Item I/O</th><th>Batas</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderReports() {
  const list = $('#file-list');
  const visibleReports = state.reports.filter((report) => {
    const query = state.resultSearch.trim().toLowerCase();
    if (!query) return true;
    const haystack = [
      report.windowName,
      report.baseName,
      ...report.buttons,
      ...report.equipment,
      ...report.tags.map((tag) => `${tag.name} ${tag.database?.comment || ''}`),
      ...report.sourceFiles.win,
      ...report.sourceFiles.wvw,
    ].join(' ').toLowerCase();
    return haystack.includes(query);
  }).map((report) => {
    if (state.tagAccessFilter === 'all') return report;
    const visibleTags = report.tags.filter((tag) => {
      if (state.tagAccessFilter === 'read') return tag.read;
      if (state.tagAccessFilter === 'write') return tag.write;
      if (state.tagAccessFilter === 'unmatched') return !tag.database;
      return true;
    });
    return visibleTags.length === report.tags.length ? report : { ...report, tags: visibleTags };
  }).filter((report) => {
    if (state.tagAccessFilter === 'all') return true;
    if (state.tagAccessFilter === 'unmatched') return report.tags.length > 0;
    return report.tags.length > 0;
  });
  if (!state.reports.length) {
    list.innerHTML = '<div class="empty-state"><span>⌁</span><p>File .win atau .wvw yang sudah diproses akan muncul di sini.</p></div>';
    return;
  }
  if (!visibleReports.length) {
    list.innerHTML = '<div class="empty-state"><span>⌕</span><p>Tidak ada laporan yang cocok dengan pencarian/filter.</p></div>';
    return;
  }
  list.innerHTML = visibleReports.map((report) => {
    const sources = [...report.sourceFiles.win, ...report.sourceFiles.wvw];
    const sourceTypes = [
      report.sourceFiles.win.length ? 'WIN' : '',
      report.sourceFiles.wvw.length ? 'WVW' : '',
    ].filter(Boolean);
    const filePreviews = report.filePreviews.map(renderFilePreview).join('');
    const warnings = (report.diagnostics?.warnings || []).map((warning) =>
      `<li>${escapeHtml(warning)}</li>`
    ).join('');
    const buttonRows = report.buttons.length
      ? report.buttons.map((button) => `<tr><td>${escapeHtml(button)}</td><td>Tombol / UI</td></tr>`).join('')
      : '<tr><td colspan="2">Tidak terdeteksi</td></tr>';
    const equipmentRows = report.equipment.length
      ? report.equipment.map((item) => `<tr><td>${escapeHtml(item)}</td><td>Equipment / Item</td></tr>`).join('')
      : '<tr><td colspan="2">Tidak terdeteksi</td></tr>';
    const tagRows = report.tags.length
      ? report.tags.map((tag) => {
        const database = tag.database;
        return `<tr>
          <td><code>${escapeHtml(tag.name)}</code></td>
          <td>${escapeHtml(tag.type)}</td>
          <td>${escapeHtml([database?.tagType, database?.dataType].filter(Boolean).join(' / ') || '—')}</td>
          <td>${escapeHtml(database?.comment || '—')}</td>
          <td>${escapeHtml(database?.source || '—')}</td>
          <td>${escapeHtml(database?.alarmGroup || '—')}</td>
          <td>${escapeHtml(database?.ioItem || '—')}</td>
          <td>${escapeHtml(formatTagLimits(database))}</td>
          <td>${tag.read ? 'Read' : '—'} / ${tag.write ? 'Write' : '—'}</td>
          <td>${database ? 'Cocok' : 'Tidak ditemukan'}</td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="9">Tidak ada tag valid</td></tr>';
    const statusRows = [
      ...report.events.map((event) => ({ kind: 'Kode Event', trigger: event.trigger, tag: event.tag, value: event.code })),
      ...report.tags
        .filter((tag) => tag.type === 'Discrete' || /flag|status/i.test(tag.name))
        .map((tag) => ({ kind: 'Flag / Status', trigger: '—', tag: tag.name, value: [tag.read && 'Read', tag.write && 'Write'].filter(Boolean).join(' / ') || '—' })),
    ];
    const eventRows = statusRows.length
      ? statusRows.map((event) => `<tr><td>${escapeHtml(event.kind)}</td><td>${escapeHtml(event.trigger)}</td><td>${escapeHtml(event.tag)}</td><td>${escapeHtml(event.value)}</td></tr>`).join('')
      : '<tr><td colspan="4">Tidak ada kode event atau flag status</td></tr>';
    const scripts = report.scriptBlocks.length
      ? report.scriptBlocks.map((block) => `<h5>${escapeHtml(block.title)}</h5><pre>${escapeHtml(block.lines.join('\n'))}</pre>`).join('')
      : '<p class="detail-empty">Tidak ada statement QuickScript valid yang terdeteksi.</p>';
    return `
      <article class="loaded-file report-card">
        <div class="file-type-mark">${sourceTypes.map(escapeHtml).join('<br />')}</div>
        <div class="loaded-file-main"><strong>${escapeHtml(report.windowName)}</strong><small>${escapeHtml(sources.join(' · ') || report.baseName)}</small></div>
        <div class="loaded-file-metrics"><span>${report.buttons.length} TOMBOL</span><span>${report.tags.length} TAG</span></div>
        <span class="file-size">${formatFileSize(report.size)}</span>
        <button class="remove-file" type="button" data-remove="${escapeHtml(report.id)}" aria-label="Hapus ${escapeHtml(report.windowName)}">×</button>
        ${warnings ? `<div class="report-warnings"><strong>Perlu diperiksa</strong><ul>${warnings}</ul></div>` : ''}
        ${filePreviews}
        <details class="report-details">
          <summary>Lihat hasil ekstraksi bersih</summary>
          <div class="report-detail-grid">
            <section><h4>Komponen Antarmuka (Tombol)</h4><table><tbody>${buttonRows}</tbody></table></section>
            <section><h4>Daftar Equipment / Item Mapping</h4><table><tbody>${equipmentRows}</tbody></table></section>
            <section class="detail-wide"><h4>Tagname, Klasifikasi &amp; Referensi Database</h4><div class="detail-table-wrap"><table><thead><tr><th>Nama</th><th>Klasifikasi</th><th>Tipe Tag / Data</th><th>Komentar</th><th>Sumber</th><th>Alarm Group</th><th>Item I/O</th><th>Batas</th><th>Read / Write</th><th>Database</th></tr></thead><tbody>${tagRows}</tbody></table></div></section>
            <section class="detail-wide"><h4>Daftar Kode Event &amp; Flag Status</h4><table><thead><tr><th>Jenis</th><th>Pemicu</th><th>Tag Event / Flag</th><th>Kode / Status</th></tr></thead><tbody>${eventRows}</tbody></table></section>
            <section class="detail-wide"><h4>Analisis Script &amp; Logika Program</h4>${scripts}</section>
          </div>
        </details>
      </article>`;
  }).join('');
}

function updateSummary(forceAuto = false) {
  if (forceAuto || state.summaryMode === 'auto') {
    state.summaryMode = 'auto';
    state.summary = createAutoSummary(state.reports);
    $('#summary-text').value = state.summary;
  }
}

function getMetadata() {
  return {
    project: $('#doc-project').value.trim(),
    author: $('#doc-author').value.trim(),
    revision: $('#doc-revision').value.trim() || 'Rev. 00',
    scheme: $('#doc-scheme').value,
    summary: state.summary,
  };
}

function getPdfOptions() {
  return {
    paper: $('#pdf-paper').value,
    orientation: $('#pdf-orientation').value,
    headerFooter: $('#pdf-header-footer').checked,
    fontSize: Number($('#pdf-font-size').value),
  };
}

function updatePreviews() {
  const metadata = getMetadata();
  const txtOptions = {
    separator: $('#txt-separator').value,
    lineNumbers: $('#txt-line-numbers').checked,
    dark: $('#txt-dark-preview').checked,
  };
  renderTxtPreview($('#txt-preview'), state.reports, state.summary, metadata, txtOptions);
  $('#txt-preview-name').textContent = state.reports.length === 1
    ? `${slug(state.reports[0].windowName).toUpperCase()}.TXT`
    : 'INTOUCH_DOCUMENTATION.TXT';
  renderDocxPreview($('#docx-preview'), state.reports, metadata);
  renderPdfPreview($('#pdf-preview'), state.reports, { ...getPdfOptions(), ...metadata });
  $('#pdf-preview-meta').textContent = `${$('#pdf-paper').value.toUpperCase()} · ${$('#pdf-orientation').value.toUpperCase()}`;
}

function updateApp() {
  const totalWindows = state.reports.length;
  const totalButtons = state.reports.reduce((sum, report) => sum + report.buttons.length, 0);
  const totalTags = totalUniqueTags();
  const loadedFileCount = state.sourceFiles.size || new Set(state.reports.flatMap((report) => [
    ...report.sourceFiles.win,
    ...report.sourceFiles.wvw,
  ])).size;
  $('#file-count').textContent = loadedFileCount;
  $('#window-count').textContent = totalWindows;
  $('#button-count').textContent = totalButtons;
  $('#tag-count').textContent = totalTags;
  $('#loaded-pill').textContent = `${String(state.reports.length).padStart(2, '0')} LAYAR`;
  $('#results-caption').textContent = state.reports.length
    ? `${totalWindows} layar · ${totalButtons} tombol · ${totalTags} tag unik`
    : 'Belum ada file untuk ditampilkan';
  $('#clear-files').disabled = !state.reports.length;
  $('#save-session').disabled = !state.reports.length;
  $('#export-csv').disabled = !state.reports.length;
  $('#export-json').disabled = !state.reports.length;
  $('#download-txt').disabled = !state.reports.length;
  $('#download-docx').disabled = !state.reports.length;
  $('#download-pdf').disabled = !state.reports.length;
  renderReports();
  updateSummary();
  updatePreviews();
}

async function loadFiles(fileList) {
  const incoming = [...fileList];
  if (!incoming.length) return;
  const ignoredBackupCount = incoming.filter((file) => file.name.toLowerCase().endsWith('.wbk')).length;
  const supported = incoming.filter((file) => /\.(?:win|wvw)$/i.test(file.name));
  const invalid = incoming.filter((file) => !/\.(?:win|wvw|wbk)$/i.test(file.name));
  if (invalid.length) showToast(`Format tidak didukung: ${invalid.map((file) => file.name).join(', ')}`, 'error');
  if (!supported.length) {
    if (ignoredBackupCount) showToast('File .wbk diabaikan. Pilih file .win atau .wvw.');
    return;
  }

  try {
    const combinedFiles = new Map(state.sourceFiles);
    for (const file of supported) {
      const fileKey = `${file.name.toLowerCase()}|${file.size}|${file.lastModified}`;
      combinedFiles.set(fileKey, file);
    }
    const parsedReports = await parseProjectFiles([...combinedFiles.values()]);
    state.sourceFiles = combinedFiles;
    state.reports = parsedReports;
    updateApp();
    const pairingMessage = parsedReports.map((report) => {
      const hasWin = report.sourceFiles.win.length > 0;
      const hasWvw = report.sourceFiles.wvw.length > 0;
      return hasWin && hasWvw ? '' : `${report.baseName} (${hasWin ? 'tanpa .wvw' : 'tanpa .win'})`;
    }).filter(Boolean);
    const ignoredMessage = ignoredBackupCount ? ` ${ignoredBackupCount} .wbk diabaikan.` : '';
    showToast(`${parsedReports.length} laporan layar diproses.${pairingMessage.length ? ` Pasangan belum lengkap: ${pairingMessage.join(', ')}.` : ''}${ignoredMessage}`);
  } catch (error) {
    console.error('Gagal memproses file layar:', error);
    showToast(`Gagal memproses file: ${error.message}`, 'error');
  }
}

function downloadTxt() {
  if (!state.reports.length) return showToast('Muat file .win atau .wvw terlebih dahulu.', 'error');
  const content = createTxtDocument(state.reports, state.summary, getMetadata(), {
    separator: $('#txt-separator').value,
    lineNumbers: $('#txt-line-numbers').checked,
  });
  downloadText(content, `${slug($('#doc-project').value || 'intouch-documentation')}.txt`);
}

function csvCell(value) {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv() {
  if (!state.reports.length) return;
  const rows = [['Layar', 'Tagname', 'Klasifikasi', 'Komentar', 'Sumber', 'Item I/O', 'Read', 'Write', 'Database']];
  for (const report of state.reports) {
    for (const tag of report.tags) {
      rows.push([
        report.windowName,
        tag.name,
        tag.type,
        tag.database?.comment || '',
        tag.database?.source || '',
        tag.database?.ioItem || '',
        tag.read ? 'Read' : '',
        tag.write ? 'Write' : '',
        tag.database ? 'Cocok' : 'Tidak ditemukan',
      ]);
    }
  }
  const csv = '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  downloadText(csv, `${slug($('#doc-project').value || 'intouch-documentation')}-tags.csv`);
  showToast('Daftar tag CSV berhasil diekspor.');
}

function saveSession() {
  if (!state.reports.length) return;
  const session = {
    format: 'intouch-desk-session',
    version: 1,
    exportedAt: new Date().toISOString(),
    metadata: getMetadata(),
    summary: state.summary,
    summaryMode: state.summaryMode,
    reports: state.reports,
  };
  const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
  saveBlob(blob, `${slug($('#doc-project').value || 'intouch-documentation')}.intouch.json`);
  showToast('Sesi proyek berhasil disimpan.');
}

async function openSession(file) {
  if (!file) return;
  try {
    const session = JSON.parse(await file.text());
    if (session.format !== 'intouch-desk-session' || !Array.isArray(session.reports)) {
      throw new Error('Format sesi InTouch Desk tidak dikenali.');
    }
    state.reports = session.reports;
    state.sourceFiles = new Map();
    state.summary = session.summary || '';
    state.summaryMode = session.summaryMode === 'manual' ? 'manual' : 'auto';
    const metadata = session.metadata || {};
    $('#doc-project').value = metadata.project || '';
    $('#doc-author').value = metadata.author || '';
    $('#doc-revision').value = metadata.revision || 'Rev. 00';
    $('#doc-scheme').value = metadata.scheme || 'blue';
    $('#summary-text').value = state.summary;
    updateApp();
    showToast(`Sesi memuat ${state.reports.length} laporan layar.`);
  } catch (error) {
    showToast(`Gagal membuka sesi: ${error.message}`, 'error');
  }
}

function exportJson() {
  if (!state.reports.length) return;
  const audit = {
    format: 'intouch-desk-audit',
    version: 1,
    exportedAt: new Date().toISOString(),
    metadata: getMetadata(),
    summary: state.summary,
    reports: state.reports.map((report) => ({
      ...report,
      sourceFiles: report.sourceFiles,
      diagnostics: report.diagnostics,
    })),
  };
  const blob = new Blob([JSON.stringify(audit, null, 2)], { type: 'application/json' });
  saveBlob(blob, `${slug($('#doc-project').value || 'intouch-documentation')}-audit.json`);
  showToast('Data audit JSON berhasil diekspor.');
}

async function downloadDocx() {
  if (!state.reports.length) return showToast('Muat file .win atau .wvw terlebih dahulu.', 'error');
  try {
    const blob = await generateDocx(state.reports, getMetadata());
    saveBlob(blob, `${slug($('#doc-project').value || 'intouch-documentation')}.docx`);
    showToast('Dokumen DOCX berhasil dibuat.');
  } catch (error) {
    console.error('Gagal membuat DOCX:', error);
    showToast(`Gagal membuat DOCX: ${error.message}`, 'error');
  }
}

function downloadPdf() {
  if (!state.reports.length) return showToast('Muat file .win atau .wvw terlebih dahulu.', 'error');
  try {
    const pdf = generatePdf(state.reports, { ...getPdfOptions(), ...getMetadata() });
    pdf.save(`${slug($('#doc-project').value || 'intouch-documentation')}.pdf`);
    showToast('Dokumen PDF berhasil dibuat.');
  } catch (error) {
    console.error('Gagal membuat PDF:', error);
    showToast(`Gagal membuat PDF: ${error.message}`, 'error');
  }
}

function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(value) {
  return String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'intouch-documentation';
}

$$('.nav-link').forEach((link) => link.addEventListener('click', (event) => {
  event.preventDefault();
  navigate(link.dataset.view);
}));
$$('[data-go]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.go)));
window.addEventListener('hashchange', () => navigate(location.hash.slice(1)));

const dropZone = $('#drop-zone');
$('#browse-files').addEventListener('click', (event) => {
  event.stopPropagation();
  $('#file-input').click();
});
dropZone.addEventListener('click', (event) => {
  if (event.target !== $('#browse-files')) $('#file-input').click();
});
dropZone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    $('#file-input').click();
  }
});
$('#file-input').addEventListener('change', (event) => {
  loadFiles(event.target.files);
  event.target.value = '';
});
['dragenter', 'dragover'].forEach((name) => dropZone.addEventListener(name, (event) => {
  event.preventDefault();
  dropZone.classList.add('dragging');
}));
['dragleave', 'drop'].forEach((name) => dropZone.addEventListener(name, (event) => {
  event.preventDefault();
  dropZone.classList.remove('dragging');
}));
dropZone.addEventListener('drop', (event) => loadFiles(event.dataTransfer.files));

$('#file-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove]');
  if (!button) return;
  const report = state.reports.find((item) => item.id === button.dataset.remove);
  if (report) {
    const fileNames = new Set([...report.sourceFiles.win, ...report.sourceFiles.wvw].map((name) => name.toLowerCase()));
    state.sourceFiles = new Map([...state.sourceFiles].filter(([, file]) => !fileNames.has(file.name.toLowerCase())));
  }
  state.reports = state.reports.filter((item) => item.id !== button.dataset.remove);
  updateApp();
});
$('#tag-search').addEventListener('input', (event) => renderTagCatalog(event.target.value));
$('#result-search').addEventListener('input', (event) => {
  state.resultSearch = event.target.value;
  renderReports();
});
$('#tag-access-filter').addEventListener('change', (event) => {
  state.tagAccessFilter = event.target.value;
  renderReports();
});
$('#clear-files').addEventListener('click', () => {
  state.reports = [];
  state.sourceFiles.clear();
  updateSummary(true);
  updateApp();
});
$('#save-session').addEventListener('click', saveSession);
$('#open-session').addEventListener('click', () => $('#session-input').click());
$('#session-input').addEventListener('change', (event) => {
  openSession(event.target.files[0]);
  event.target.value = '';
});
$('#export-csv').addEventListener('click', downloadCsv);
$('#export-json').addEventListener('click', exportJson);
$('#refresh-summary').addEventListener('click', () => {
  updateSummary(true);
  updatePreviews();
});
$('#summary-text').addEventListener('input', () => {
  state.summary = $('#summary-text').value;
  state.summaryMode = 'manual';
  updatePreviews();
});

[
  '#txt-separator', '#txt-line-numbers', '#txt-dark-preview',
  '#doc-project', '#doc-author', '#doc-revision', '#doc-scheme',
  '#pdf-paper', '#pdf-orientation', '#pdf-header-footer', '#pdf-font-size',
].forEach((selector) => $(selector).addEventListener('input', () => {
  $('#pdf-font-value').textContent = `${$('#pdf-font-size').value} pt`;
  updatePreviews();
}));

$('#download-txt').addEventListener('click', downloadTxt);
$('#download-docx').addEventListener('click', downloadDocx);
$('#download-pdf').addEventListener('click', downloadPdf);

navigate(location.hash.slice(1) || 'view-parser');
updateSummary();
updateApp();
renderTagCatalog();

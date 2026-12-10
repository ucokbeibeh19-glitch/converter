import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { createReportSections } from '../reportData.js';

function addParagraph(doc, text, cursorY, options) {
  const { margin, width, fontSize = 9, lineHeight = 4.5, color = [67, 80, 90] } = options;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
  doc.setTextColor(...color);
  const lines = doc.splitTextToSize(String(text), width);
  const pageBottom = doc.internal.pageSize.getHeight() - margin.bottom;
  for (const line of lines) {
    if (cursorY > pageBottom - lineHeight) {
      doc.addPage();
      cursorY = margin.top;
    }
    doc.text(line, margin.left, cursorY);
    cursorY += lineHeight;
  }
  return cursorY + 1;
}

function addCodeBlock(doc, block, cursorY, options) {
  const { margin, width, fontSize, lineHeight } = options;
  const lines = block.lines.flatMap((line) => doc.splitTextToSize(line, width - 8));
  for (const line of lines) {
    if (cursorY > doc.internal.pageSize.getHeight() - margin.bottom - lineHeight) {
      doc.addPage();
      cursorY = margin.top;
    }
    doc.setFillColor(243, 244, 246);
    doc.rect(margin.left, cursorY - 3, width, lineHeight + 1, 'F');
    doc.setFont('courier', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(48, 58, 67);
    doc.text(line, margin.left + 4, cursorY);
    cursorY += lineHeight;
  }
  return cursorY + 3;
}

function addFooter(doc, pageNumber, pageCount, title) {
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(95, 108, 117);
  doc.text('InTouch Documentation Generator · Offline', 14, height - 7);
  doc.text(`${title} · ${pageNumber}/${pageCount}`, width - 14, height - 7, { align: 'right' });
  doc.setDrawColor(220, 226, 230);
  doc.line(14, height - 11, width - 14, height - 11);
}

export function generatePdf(reports, options = {}) {
  if (!reports.length) throw new Error('Muat pasangan file .win/.wvw sebelum membuat PDF.');
  const doc = new jsPDF({
    orientation: options.orientation === 'landscape' ? 'landscape' : 'portrait',
    unit: 'mm',
    format: options.paper === 'letter' ? 'letter' : 'a4',
    compress: true,
  });
  const title = options.project || 'InTouch Documentation';
  const margin = { top: 19, right: 14, bottom: 18, left: 14 };
  const width = doc.internal.pageSize.getWidth() - margin.left - margin.right;
  const fontSize = Number(options.fontSize) || 8;
  const lineHeight = Math.max(3, fontSize * 0.48);
  let cursorY = margin.top;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(24, 59, 91);
  doc.text('InTouch Screen Documentation', margin.left, cursorY);
  cursorY += 9;
  cursorY = addParagraph(doc, `Proyek: ${options.project || '—'}  |  Engineer: ${options.author || '—'}  |  Revisi: ${options.revision || 'Rev. 00'}`, cursorY, { margin, width });

  for (const section of createReportSections(reports, options.summary, options)) {
    if (cursorY > doc.internal.pageSize.getHeight() - margin.bottom - 18) {
      doc.addPage();
      cursorY = margin.top;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(24, 59, 91);
    doc.text(section.title, margin.left, cursorY);
    cursorY += 6;

    if (section.type === 'table') {
      autoTable(doc, {
        startY: cursorY,
        head: [section.headers],
        body: section.rows,
        theme: 'grid',
        headStyles: { fillColor: [24, 59, 91], textColor: [255, 255, 255], fontSize: 7 },
        styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.8, overflow: 'linebreak' },
        margin,
      });
      cursorY = doc.lastAutoTable.finalY + 7;
    } else if (section.type === 'text') {
      cursorY = addParagraph(doc, section.content, cursorY, { margin, width, fontSize: 9, lineHeight: 4.6 });
      cursorY += 4;
    } else if (section.type === 'groups') {
      for (const group of section.groups) {
        cursorY = addParagraph(doc, group.title, cursorY, { margin, width, fontSize: 9, lineHeight: 4.5, color: [42, 119, 152] });
        cursorY = addParagraph(doc, group.lines.join(' · '), cursorY, { margin, width, fontSize: 8, lineHeight: 4 });
      }
    } else {
      for (const block of section.blocks) {
        cursorY = addParagraph(doc, block.title, cursorY, { margin, width, fontSize: 8, lineHeight: 4, color: [42, 119, 152] });
        cursorY = addCodeBlock(doc, block, cursorY, { margin, width, fontSize, lineHeight });
      }
    }
  }

  if (options.headerFooter !== false) {
    const pageCount = doc.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      doc.setPage(page);
      addFooter(doc, page, pageCount, title);
    }
  }
  return doc;
}

export function renderPdfPreview(container, reports, options = {}) {
  const report = reports[0];
  container.classList.toggle('landscape', options.orientation === 'landscape');
  container.classList.toggle('letter', options.paper === 'letter');
  if (!report) {
    container.innerHTML = '<div class="pdf-empty"><strong>INTOUCH SCREEN DOCUMENTATION</strong><h2>Pratinjau cetak</h2><p>Muat file .win/.wvw untuk melihat isi laporan.</p></div>';
    return;
  }
  const sections = createReportSections(reports, options.summary, options);
  const body = sections.map((section) => {
    if (section.type === 'text') return `<section><h3>${escapeHtml(section.title)}</h3><p>${escapeHtml(section.content)}</p></section>`;
    if (section.type === 'table') {
      const headers = section.headers.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('');
      const rows = section.rows.slice(0, 5).map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
      return `<section><h3>${escapeHtml(section.title)}</h3><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table></section>`;
    }
    if (section.type === 'groups') {
      return `<section><h3>${escapeHtml(section.title)}</h3>${section.groups.slice(0, 3).map((group) => `<p><strong>${escapeHtml(group.title)}</strong><br>${group.lines.map(escapeHtml).join(' · ')}</p>`).join('')}</section>`;
    }
    return `<section><h3>${escapeHtml(section.title)}</h3>${section.blocks.slice(0, 2).map((block) => `<pre>${escapeHtml(block.title)}\n${escapeHtml(block.lines.slice(0, 6).join('\n'))}</pre>`).join('')}</section>`;
  }).join('');
  container.innerHTML = `
    <div class="pdf-doc-head"><small>INTOUCH SCREEN DOCUMENTATION</small><span>${reports.length} SCREEN(S)</span></div>
    <h2>${escapeHtml(report.windowName)}</h2>
    <p class="pdf-subtitle">${escapeHtml(options.project || 'Project')} · ${escapeHtml(options.revision || 'Rev. 00')}</p>
    ${body}
    <div class="pdf-faux-footer">Generated offline · Preview of ${reports.length} screen(s)</div>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

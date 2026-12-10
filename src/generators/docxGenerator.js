import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { createReportSections } from '../reportData.js';

const SCHEMES = {
  blue: { primary: '183B5B', header: 'DCEAF3' },
  gray: { primary: '414B55', header: 'E6E9EC' },
  green: { primary: '285A46', header: 'DDEBE3' },
};

function textParagraph(text, options = {}) {
  return new Paragraph({
    spacing: { after: 100 },
    children: [new TextRun({ text, font: 'Arial', size: 19, ...options })],
  });
}

function makeTable(headers, rows, colors) {
  const makeCell = (text, header = false) => new TableCell({
    shading: header ? { type: ShadingType.CLEAR, fill: colors.header } : undefined,
    children: [new Paragraph({
      children: [new TextRun({
        text: String(text),
        font: 'Arial',
        size: header ? 16 : 15,
        bold: header,
        color: header ? colors.primary : '33434E',
      })],
    })],
  });
  const tableRows = [
    new TableRow({ tableHeader: true, children: headers.map((header) => makeCell(header, true)) }),
    ...rows.map((row) => new TableRow({ children: row.map((cell) => makeCell(cell)) })),
  ];
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical'].map((side) => [
      side, { style: BorderStyle.SINGLE, size: 1, color: 'D4DCE2' },
    ])),
    rows: tableRows,
  });
}

function sectionHeading(text, colors, level = HeadingLevel.HEADING_1) {
  return new Paragraph({
    heading: level,
    spacing: { before: 240, after: 100 },
    children: [new TextRun({ text, font: 'Arial', color: colors.primary, bold: true })],
  });
}

export async function generateDocx(reports, options = {}) {
  if (!reports.length) throw new Error('Muat pasangan file .win/.wvw sebelum membuat DOCX.');
  const colors = SCHEMES[options.scheme] ?? SCHEMES.blue;
  const sections = createReportSections(reports, options.summary, options);
  const children = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.LEFT,
      children: [new TextRun({ text: 'InTouch Screen Documentation', font: 'Arial', color: colors.primary, bold: true })],
    }),
    textParagraph(`Proyek: ${options.project || '—'}  |  Engineer: ${options.author || '—'}  |  Revisi: ${options.revision || 'Rev. 00'}`),
  ];

  for (const section of sections) {
    children.push(sectionHeading(section.title, colors));
    if (section.type === 'text') {
      children.push(...section.content.split(/\n{2,}/).map((text) => textParagraph(text)));
    } else if (section.type === 'table') {
      children.push(makeTable(section.headers, section.rows, colors));
    } else if (section.type === 'groups') {
      for (const group of section.groups) {
        children.push(sectionHeading(group.title, colors, HeadingLevel.HEADING_3));
        children.push(textParagraph(group.lines.join('  •  ')));
      }
    } else if (section.type === 'code') {
      for (const block of section.blocks) {
        children.push(sectionHeading(block.title, colors, HeadingLevel.HEADING_3));
        children.push(new Paragraph({
          shading: { type: ShadingType.CLEAR, fill: 'F3F4F6' },
          spacing: { before: 50, after: 140 },
          indent: { left: 140, right: 140 },
          children: [new TextRun({ text: block.lines.join('\n'), font: 'Consolas', size: 16, color: '303A43', break: 1 })],
        }));
      }
    }
  }

  const doc = new Document({
    creator: options.author || 'InTouch Documentation Generator',
    title: `InTouch Documentation - ${options.project || 'Project'}`,
    description: 'Offline documentation generated from InTouch .win and .wvw files',
    sections: [{ properties: { page: { margin: { top: 800, right: 800, bottom: 800, left: 800 } } }, children }],
  });
  return Packer.toBlob(doc);
}

export function renderDocxPreview(container, reports, options = {}) {
  const colors = SCHEMES[options.scheme] ?? SCHEMES.blue;
  const sections = createReportSections(reports, options.summary, options);
  const markup = sections.map((section) => {
    if (section.type === 'text') {
      return `<section><h2>${escapeHtml(section.title)}</h2>${section.content.split(/\n{2,}/).map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</section>`;
    }
    if (section.type === 'table') {
      const headings = section.headers.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('');
      const rows = section.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
      return `<section><h2>${escapeHtml(section.title)}</h2><table><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table></section>`;
    }
    if (section.type === 'groups') {
      return `<section><h2>${escapeHtml(section.title)}</h2>${section.groups.map((group) => `<h3>${escapeHtml(group.title)}</h3><p>${group.lines.map(escapeHtml).join(' · ')}</p>`).join('')}</section>`;
    }
    return `<section><h2>${escapeHtml(section.title)}</h2>${section.blocks.map((block) => `<h3>${escapeHtml(block.title)}</h3><pre>${escapeHtml(block.lines.join('\n'))}</pre>`).join('')}</section>`;
  }).join('');
  container.innerHTML = `
    <div class="word-kicker">INTOUCH SCREEN DOCUMENTATION · ${escapeHtml(options.revision || 'Rev. 00')}</div>
    <h1>${escapeHtml(options.project || 'Laporan Dokumentasi InTouch')}</h1>
    <p class="word-byline">Engineer: ${escapeHtml(options.author || '—')} · ${reports.length} layar</p>
    ${markup}`;
  container.style.setProperty('--table-color', `#${colors.primary}`);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

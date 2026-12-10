import { createReportSections } from '../reportData.js';

function separator(style) {
  return style === 'dashes' ? '-'.repeat(82) : '='.repeat(82);
}

export function createTxtDocument(reports, summary, metadata = {}, options = {}) {
  const divider = separator(options.separator);
  const output = ['INTOUCH DOCUMENTATION GENERATOR', ''];
  for (const section of createReportSections(reports, summary, metadata)) {
    output.push(divider, section.title.toUpperCase(), divider);
    if (section.type === 'text') {
      output.push(section.content);
    } else if (section.type === 'table') {
      output.push(section.headers.join(' | '));
      output.push(section.headers.map(() => '-'.repeat(12)).join('-+-'));
      for (const row of section.rows) output.push(row.join(' | '));
    } else if (section.type === 'groups') {
      for (const group of section.groups) {
        output.push('', group.title);
        group.lines.forEach((line) => output.push(`  • ${line}`));
      }
    } else if (section.type === 'code') {
      for (const block of section.blocks) {
        output.push('', `[${block.title}]`);
        block.lines.forEach((line, index) => {
          output.push(options.lineNumbers ? `${String(index + 1).padStart(4, '0')}  ${line}` : line);
        });
      }
    }
    output.push('');
  }
  output.push(divider);
  return output.join('\n');
}

export function renderTxtPreview(container, reports, summary, metadata = {}, options = {}) {
  const content = createTxtDocument(reports, summary, metadata, options);
  container.textContent = content;
  container.classList.toggle('dark', options.dark !== false);
  container.classList.toggle('light', options.dark === false);
  return content;
}

export function downloadText(content, fileName = 'intouch-documentation.txt') {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

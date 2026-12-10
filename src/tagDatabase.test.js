import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findTagRecord,
  searchTagRecords,
  TAG_DATABASE_COUNT,
} from './tagDatabase.js';
import { parseProjectFiles } from './parser.js';
import { createReportSections } from './reportData.js';

test('looks up tag names case-insensitively with workbook metadata', () => {
  const tag = findTagRecord('c352_i_ckqt_01');
  assert.equal(tag.name, 'C352_I_CKQT_01');
  assert.equal(tag.comment, 'Amount');
  assert.equal(tag.dataType, 'Integer');
  assert.equal(tag.ioItem, 'C352_I_CKQT_01');
});

test('searches comments and caps rendered results while counting all matches', () => {
  const result = searchTagRecords('1', 1);
  assert.equal(result.records.length, 1);
  assert.ok(result.total > result.records.length);
  const commentSearch = searchTagRecords('BF NAME');
  assert.ok(commentSearch.records.some((tag) => /bf name/i.test(tag.comment)));
});

test('preserves unknown tags and reports the bundled catalog size', () => {
  assert.equal(findTagRecord('not_a_real_intouch_tag'), null);
  assert.equal(TAG_DATABASE_COUNT, 18774);
  assert.deepEqual(searchTagRecords('   '), { records: [], total: 0 });
});

test('enriches individually loaded WVW tags and preserves unmatched tags', async () => {
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then((result) => {
        this.result = result;
        this.onload();
      }, (error) => {
        this.error = error;
        this.onerror();
      });
    }
  };
  const contents = 'Verdana\nwzframe\nC352_I_CKQT_01 = 1;\nUNKNOWN_TAG_01 = 2;\nC406_Event = 91;';
  const file = {
    name: 'VIEW35.wvw',
    size: contents.length,
    arrayBuffer: async () => new TextEncoder().encode(contents).buffer,
  };

  try {
    const [report] = await parseProjectFiles([file]);
    const matched = report.tags.find((tag) => tag.name === 'C352_I_CKQT_01');
    const unmatched = report.tags.find((tag) => tag.name === 'UNKNOWN_TAG_01');
    assert.equal(report.sourceFiles.win.length, 0);
    assert.equal(report.sourceFiles.wvw[0], 'VIEW35.wvw');
    assert.equal(report.filePreviews[0].extension, 'wvw');
    assert.equal(matched.database.comment, 'Amount');
    assert.equal(matched.write, true);
    assert.equal(unmatched.database, null);
    assert.equal(unmatched.write, true);
    assert.ok(report.filePreviews[0].scriptBlocks.some((block) => block.lines.some((line) => /C352_I_CKQT_01/.test(line))));
    assert.ok(report.filePreviews[0].events.some((event) => event.tag === 'C406_Event' && event.code === '91'));
    assert.doesNotMatch(report.filePreviews[0].scriptBlocks.flatMap((block) => block.lines).join('\n'), /Verdana|wzframe/);
    assert.equal('buttons' in report.filePreviews[0], false);
    assert.equal('equipment' in report.filePreviews[0], false);
  } finally {
    if (previousReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = previousReader;
  }
});

test('parses a standalone WIN file and exposes its cleaned preview', async () => {
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then((result) => {
        this.result = result;
        this.onload();
      }, (error) => {
        this.error = error;
        this.onerror();
      });
    }
  };
  const contents = 'C261(Set_Repair)\n"Setting"\nC352_I_CKQT_01 = 1;';
  const file = {
    name: 'VIEW35.win',
    size: contents.length,
    arrayBuffer: async () => new TextEncoder().encode(contents).buffer,
  };

  try {
    const [report] = await parseProjectFiles([file]);
    assert.equal(report.sourceFiles.win[0], 'VIEW35.win');
    assert.equal(report.sourceFiles.wvw.length, 0);
    assert.equal(report.windowName, 'C261(Set_Repair)');
    assert.ok(report.tags.some((tag) => tag.name === 'C352_I_CKQT_01'));
    assert.ok(report.filePreviews[0].buttons.includes('Setting'));
    assert.ok(report.filePreviews[0].tags.some((tag) => tag.name === 'C352_I_CKQT_01'));
    assert.equal('scriptBlocks' in report.filePreviews[0], false);
    assert.equal('events' in report.filePreviews[0], false);
  } finally {
    if (previousReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = previousReader;
  }
});

test('combines same-name WIN and WVW data while keeping a clean preview for each source', async () => {
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then((result) => {
        this.result = result;
        this.onload();
      }, (error) => {
        this.error = error;
        this.onerror();
      });
    }
  };
  const createFile = (name, contents) => ({
    name,
    size: contents.length,
    arrayBuffer: async () => new TextEncoder().encode(contents).buffer,
  });

  try {
    const [report] = await parseProjectFiles([
      createFile('VIEW35.win', 'C261(Set_Repair)\n"WIN LABEL"\nWIN_TAG_01 = 1;'),
      createFile('VIEW35.wvw', '"WVW LABEL"\nWVW_TAG_01 = 2;'),
    ]);
    assert.deepEqual(report.sourceFiles.win, ['VIEW35.win']);
    assert.deepEqual(report.sourceFiles.wvw, ['VIEW35.wvw']);
    assert.equal(report.filePreviews.length, 2);
    const winPreview = report.filePreviews.find((preview) => preview.extension === 'win');
    const wvwPreview = report.filePreviews.find((preview) => preview.extension === 'wvw');
    assert.ok(winPreview.buttons.includes('WIN LABEL'));
    assert.equal('scriptBlocks' in winPreview, false);
    assert.ok(wvwPreview.scriptBlocks.some((block) => block.lines.some((line) => /WVW_TAG_01/.test(line))));
    assert.equal('buttons' in wvwPreview, false);
    assert.equal('equipment' in wvwPreview, false);
    assert.ok(report.buttons.includes('WIN LABEL'));
    assert.ok(report.buttons.includes('WVW LABEL'));
    assert.ok(report.tags.some((tag) => tag.name === 'WIN_TAG_01'));
    assert.ok(report.tags.some((tag) => tag.name === 'WVW_TAG_01'));
  } finally {
    if (previousReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = previousReader;
  }
});

test('includes workbook metadata and database match status in the shared export model', () => {
  const sections = createReportSections([{
    windowName: 'VIEW35',
    sourceFiles: { win: [], wvw: ['VIEW35.wvw'] },
    platform: 'AVEVA / Wonderware InTouch',
    tags: [
      { name: 'C352_I_CKQT_01', type: 'Integer', read: true, write: false, database: findTagRecord('C352_I_CKQT_01') },
      { name: 'UNKNOWN_TAG_01', type: 'General', read: false, write: true, database: null },
    ],
    buttons: [],
    equipment: [],
    events: [],
    scriptBlocks: [],
  }], 'Ringkasan');
  const tagSection = sections.find((section) => section.title.startsWith('Bab 3'));
  assert.ok(tagSection.headers.includes('Komentar'));
  assert.ok(tagSection.headers.includes('Sumber / Alarm Group'));
  assert.ok(tagSection.headers.includes('Item I/O'));
  assert.equal(tagSection.rows[0][4], 'Amount');
  assert.equal(tagSection.rows[0].at(-1), 'Cocok');
  assert.equal(tagSection.rows[1].at(-1), 'Tidak ditemukan');
});

test('decodes BOM UTF-16 WIN files and reports incomplete WVW/Win pairing', async () => {
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then((result) => {
        this.result = result;
        this.onload();
      }, (error) => {
        this.error = error;
        this.onerror();
      });
    }
  };
  const text = 'C261(Set_Repair)\n"Setting"\nC352_I_CKQT_01 = 1;';
  const utf16 = new Uint8Array((text.length + 1) * 2);
  utf16[0] = 0xff;
  utf16[1] = 0xfe;
  for (let index = 0; index < text.length; index += 1) {
    utf16[2 + index * 2] = text.charCodeAt(index);
  }
  const file = {
    name: 'VIEW35.win',
    size: utf16.length,
    arrayBuffer: async () => utf16.buffer,
  };

  try {
    const [report] = await parseProjectFiles([file]);
    assert.equal(report.windowName, 'C261(Set_Repair)');
    assert.ok(report.tags.some((tag) => tag.name === 'C352_I_CKQT_01'));
    assert.ok(report.diagnostics.warnings.some((warning) => /tanpa pasangan \.wvw/i.test(warning)));
  } finally {
    if (previousReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = previousReader;
  }
});

test('removes legacy code-page control characters from extracted labels', async () => {
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then((result) => {
        this.result = result;
        this.onload();
      }, (error) => {
        this.error = error;
        this.onerror();
      });
    }
  };
  const encode = (value) => new TextEncoder().encode(value);
  const prefix = encode('C261(Set_Repair)\n"Setting"\n"');
  const suffix = encode(' button"\nC352_I_CKQT_01 = 1;');
  const bytes = new Uint8Array(prefix.length + 1 + suffix.length);
  bytes.set(prefix);
  bytes[prefix.length] = 0x81;
  bytes.set(suffix, prefix.length + 1);
  const file = {
    name: 'VIEW35.win',
    size: bytes.length,
    arrayBuffer: async () => bytes.buffer,
  };

  try {
    const [report] = await parseProjectFiles([file]);
    assert.ok(report.filePreviews[0].buttons.includes('Setting'));
    assert.ok(report.filePreviews[0].buttons.every((label) => !/[\u0080-\u009f]/.test(label)));
  } finally {
    if (previousReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = previousReader;
  }
});

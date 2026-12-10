import { findTagRecord } from './tagDatabase.js';

const GRAPHICS_METADATA = [
  'Verdana', 'Arial', 'System', 'Jet', 'wzframe', 'innerBevelWidth',
  'innerFrameStyle', 'innerFillColor', 'innerShadowColor', 'innerHighlightColor',
  'gapBetweenFrames', 'outerBevelWidth', 'outerFrameStyle', 'outerFillColor',
  'outerShadowColor', 'outerHighlightColor',
];

const TAG_PATTERN = /(?:\$[A-Za-z][A-Za-z0-9_]*|\b[A-Za-z0-9][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\b)/g;
const WINDOW_HEADER_PATTERN = /\b([A-Za-z]+\d+[A-Za-z0-9_]*)\s*\(\s*([A-Za-z][A-Za-z0-9_ -]{0,50})\s*\)/;
const COMMAND_START_PATTERN = /\b(?:DIM|IF|ELSEIF|ELSE|ENDIF|ENDWHILE|WHILE|FOR|NEXT|HideSelf|Hide|ShowAt|ShowTopLeftAt|Show|Enable|Disable|LogMessage|HTSetPenName|CreateObject)\b|(?<![A-Za-z0-9_$])(?:\$?[A-Za-z_][A-Za-z0-9_$]*)\s*=(?!=)/gi;
const CALL_PATTERN = /^(?:LogMessage|HTSetPenName|CreateObject|HideSelf|ShowAt|ShowTopLeftAt|Hide|Show|Enable|Disable)\s*(?:\([^;]{0,240}\))?\s*;?$/i;
const TAG_VALUE_PATTERN = /^[+-]?\d+(?:\.\d+)?\s*;?$/;
const SCRIPT_METADATA_PATTERN = /\b(?:Verdana|Arial|System|Jet|wzframe|innerBevelWidth|outerBevelWidth|innerFrameStyle|outerFrameStyle|innerFillColor|outerFillColor|innerShadowColor|outerShadowColor|innerHighlightColor|outerHighlightColor|gapBetweenFrames|VIEW\d+)\b/gi;
const EXCLUDED_TAGS = new Set(['DIM', 'IF', 'THEN', 'ELSE', 'ELSEIF', 'ENDIF', 'ENDWHILE', 'WHILE', 'FOR', 'NEXT']);

function readFileBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error(`Gagal membaca data biner ${file.name}.`));
    };
    reader.onerror = () => reject(reader.error ?? new Error(`Gagal membaca ${file.name}.`));
    reader.readAsArrayBuffer(file);
  });
}

function decodeAscii(buffer) {
  const bytes = new Uint8Array(buffer);
  let output = '';
  for (const byte of bytes) {
    if (byte === 9 || byte === 10 || byte === 13) output += String.fromCharCode(byte);
    else if (byte >= 32 && byte <= 126) output += String.fromCharCode(byte);
    else output += '\n';
  }
  return output.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n');
}

function normalizeDecodedText(text) {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, '\n')
    .replace(/[\u0080-\u009f]/g, '')
    .replace(/\r\n?/g, '\n');
}

function decodeSourceBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return normalizeDecodedText(new TextDecoder('utf-16le').decode(buffer));
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return normalizeDecodedText(new TextDecoder('utf-16be').decode(buffer));
    }
  }
  let evenNulls = 0;
  let oddNulls = 0;
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] !== 0) continue;
    if (index % 2 === 0) evenNulls += 1;
    else oddNulls += 1;
  }
  if (evenNulls > bytes.length / 8) return normalizeDecodedText(new TextDecoder('utf-16le').decode(buffer));
  if (oddNulls > bytes.length / 8) return normalizeDecodedText(new TextDecoder('utf-16be').decode(buffer));
  if (bytes.some((byte) => byte >= 0x80)) {
    for (const encoding of ['utf-8', 'windows-1252']) {
      try {
        const decoder = new TextDecoder(encoding, { fatal: encoding === 'utf-8' });
        return normalizeDecodedText(decoder.decode(buffer));
      } catch {
        // Try the next supported InTouch file encoding.
      }
    }
  }
  return decodeAscii(buffer);
}

function cleanText(text) {
  return text.replace(SCRIPT_METADATA_PATTERN, ' ').replace(/[«ÿÍ]+/g, '\n');
}

function baseName(fileName) {
  return fileName.split(/[\\/]/).pop().replace(/\.(?:win|wvw|wbk)$/i, '');
}

function extractWindowName(winText, fileName) {
  const header = winText.slice(0, 8192);
  for (const match of header.matchAll(new RegExp(WINDOW_HEADER_PATTERN.source, 'g'))) {
    const candidate = `${match[1]}(${match[2].replace(/\s+/g, '')})`;
    if (!/^(?:NOT|IF|WHILE|FOR|SHOW|HIDE|LOGMESSAGE|CREATEOBJECT)\b/i.test(match[1])) return candidate;
  }
  return baseName(fileName);
}

function extractLabels(text) {
  const labels = new Set();
  const quoted = /["']([^"'\\\r\n]{1,90})["']/g;
  for (const match of text.matchAll(quoted)) {
    const label = match[1].replace(/\s+/g, ' ').trim();
    const preceding = text.slice(Math.max(0, match.index - 120), match.index);
    const isScriptArgument = /\b(?:LogMessage|HTSetPenName|CreateObject)\s*\([^)]*$/i.test(preceding);
    const isScriptAssignmentValue = /[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*$/.test(preceding);
    if (!isScriptArgument && !isScriptAssignmentValue && !isNoiseLabel(label)) labels.add(label);
  }
  return [...labels];
}

function isNoiseLabel(label) {
  if (!label || label.length < 2 || label.length > 80) return true;
  if (/^(?:&?\w{0,4}=|=|;)$/.test(label)) return true;
  return GRAPHICS_METADATA.some((word) => new RegExp(`\\b${escapeRegExp(word)}\\b`, 'i').test(label));
}

function classifyLabel(label) {
  if (/^(?:\d+\.\s*)?[A-Z]-\d+[A-Z0-9]*(?:\s*\([^)]*\))?$/i.test(label) || /^\d+\.\s+.+\([^)]{2,}\)$/.test(label)) {
    return 'equipment';
  }
  return 'button';
}

function extractScriptStatements(text) {
  const statements = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\0/g, ' ').trim();
    if (!line || line.length > 1200) continue;
    const starts = [...line.matchAll(COMMAND_START_PATTERN)].map((match) => match.index);
    for (let index = 0; index < starts.length; index += 1) {
      const start = starts[index];
      const next = starts[index + 1] ?? line.length;
      const segment = line.slice(start, next).split(';')[0].trim();
      const statement = validateStatement(segment);
      if (statement) statements.push(statement);
    }
  }
  const seen = new Set();
  return statements.filter((statement) => {
    const key = statement.replace(/\s+/g, ' ').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function validateStatement(segment) {
  if (!segment || segment.length > 260 || /^(?:9=|&8=|y80=|=|;)$/.test(segment)) return '';
  const statement = segment.replace(/[\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^DIM\s+[A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)*\s*;?$/i.test(statement)) return terminate(statement);
  if (/^(?:IF|ELSEIF)\b.*\bTHEN\s*$/i.test(statement)) return statement;
  if (/^(?:ELSE|ENDIF|ENDWHILE|WHILE|FOR|NEXT)\b(?:\s+[^;]{0,180})?$/i.test(statement)) return terminate(statement);
  if (/^[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*[^=<>!].{0,180}$/i.test(statement)) return terminate(statement);
  if (CALL_PATTERN.test(statement)) return terminate(statement);
  return '';
}

function terminate(statement) {
  return /;$/.test(statement) ? statement : `${statement};`;
}

function groupScriptBlocks(statements, sourceText, buttons) {
  const blocks = [];
  let depth = 0;
  let activeTrigger = 'Window Script / Logika Program';
  for (const statement of statements) {
    const position = sourceText.indexOf(statement.replace(/;$/, ''));
    const preceding = sourceText.slice(Math.max(0, position - 260), Math.max(0, position));
    const condition = statement.match(/^IF\s+(.+?)\s+THEN/i)?.[1] ?? '';
    if (/^IF\b/i.test(statement)) {
      const normalizedCondition = normalizeName(condition);
      const button = buttons.find((label) => normalizedCondition.includes(normalizeName(label)));
      const semanticTrigger = condition.match(/\b(cancel|release|setting)\b/i)?.[1];
      activeTrigger = button
        ? `Tombol ${button}`
        : semanticTrigger
          ? `Tombol ${semanticTrigger[0].toUpperCase()}${semanticTrigger.slice(1).toLowerCase()}`
          : /\b(?:open|startup|screenopen|onshow)\b/i.test(preceding)
            ? 'Window Script / Screen Open'
            : 'Window Script / Logika Program';
    }
    let block = blocks.at(-1);
    if (!block || block.title !== activeTrigger) {
      block = { title: activeTrigger, lines: [] };
      blocks.push(block);
    }
    if (/^(?:ENDIF|ELSE|ELSEIF)\b/i.test(statement)) depth = Math.max(depth - 1, 0);
    block.lines.push(`${'  '.repeat(Math.min(depth, 12))}${statement}`);
    if (/^IF\b.*\bTHEN\b/i.test(statement)) depth += 1;
    if (/^ENDIF\b/i.test(statement) && depth === 0) activeTrigger = 'Window Script / Logika Program';
  }
  return blocks;
}

function classifyTag(name, database) {
  if (name.startsWith('$')) return 'System';
  if (/memory/i.test(database?.tagType ?? '') || /^m(?:_|\d)/i.test(name)) return 'Memory';
  if (/^indir_/i.test(name) || /^I\d/i.test(name)) return 'Indirect';
  if (/_I_/i.test(name)) return 'Integer';
  if (/_S_/i.test(name) || /_Tag$/i.test(name) || /_Des$/i.test(name)) return 'String / Message';
  if (/_D_/i.test(name) || /_Sel$/i.test(name)) return 'Discrete';
  return 'General';
}

function analyzeTagsAndEvents(statements, windowName) {
  const tags = new Map();
  const events = [];
  let activeTrigger = 'Window Script / Logika Program';
  for (const statement of statements) {
    const ifMatch = statement.match(/^IF\s+(.+?)\s+THEN/i);
    if (ifMatch) activeTrigger = ifMatch[1].trim();
    const assignment = statement.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(.+?);?$/);
    const matches = [...statement.matchAll(TAG_PATTERN)];
    for (const match of matches) {
      const name = match[0];
      if (EXCLUDED_TAGS.has(name.toUpperCase())) continue;
      const isTarget = assignment && assignment[1] === name;
      const rhs = assignment?.[2] ?? '';
      const isRead = !isTarget || /^IF\b/i.test(statement) || (assignment && new RegExp(`\\b${escapeRegExp(name)}\\b`).test(rhs));
      const database = findTagRecord(name);
      const entry = tags.get(name) ?? {
        name,
        type: classifyTag(name, database),
        read: false,
        write: false,
        database,
        confidence: 0.7,
        screens: new Set(),
      };
      entry.read ||= Boolean(isRead);
      entry.write ||= Boolean(isTarget);
      if (database) entry.confidence = Math.max(entry.confidence, 0.95);
      if (assignment || /^IF\b/i.test(statement)) entry.confidence = Math.max(entry.confidence, 0.9);
      entry.screens.add(windowName);
      tags.set(name, entry);
      if (isTarget && /_Event$/i.test(name) && TAG_VALUE_PATTERN.test(rhs.trim())) {
        events.push({ screen: windowName, trigger: activeTrigger, tag: name, code: rhs.trim().replace(/;$/, '') });
      }
    }
  }
  return {
    tags: [...tags.values()].map(({ screens, ...tag }) => ({ ...tag, screens: [...screens] })).sort((a, b) => a.name.localeCompare(b.name)),
    events: events.filter((event, index, list) => list.findIndex((other) => other.tag === event.tag && other.code === event.code && other.trigger === event.trigger) === index),
  };
}

function createFilePreview(file, text, windowName) {
  const extension = file.name.split('.').at(-1).toLowerCase();
  const labels = extractLabels(text);
  const buttons = labels.filter((label) => classifyLabel(label) === 'button');
  const equipment = labels.filter((label) => classifyLabel(label) === 'equipment');
  const statements = extractScriptStatements(text);
  const { tags, events } = analyzeTagsAndEvents(statements, windowName);
  const common = {
    fileName: file.name,
    extension,
    windowName,
  };

  if (extension === 'win') {
    return {
      ...common,
      buttons,
      equipment,
      tags,
    };
  }

  return {
    ...common,
    scriptBlocks: groupScriptBlocks(statements, text, buttons),
    tags,
    events,
  };
}

async function parseOnePair(base, pair) {
  const [winBuffers, wvwBuffers] = await Promise.all([
    Promise.all(pair.win.map(async (file) => ({ file, text: decodeSourceBuffer(await readFileBuffer(file)) }))),
    Promise.all(pair.wvw.map(async (file) => ({ file, text: cleanText(decodeSourceBuffer(await readFileBuffer(file))) }))),
  ]);
  const winSource = winBuffers[0];
  const windowName = winSource ? extractWindowName(winSource.text, winSource.file.name) : base;
  const filePreviews = [...winBuffers, ...wvwBuffers].map(({ file, text }) => (
    createFilePreview(file, cleanText(text), windowName)
  ));
  const contentBuffers = [...winBuffers, ...wvwBuffers];
  const contentText = contentBuffers.map(({ text }) => cleanText(text)).join('\n');
  const labels = extractLabels(contentText);
  const buttons = labels.filter((label) => classifyLabel(label) === 'button');
  const equipment = labels.filter((label) => classifyLabel(label) === 'equipment');
  const statements = extractScriptStatements(contentText);
  const { tags, events } = analyzeTagsAndEvents(statements, windowName);
  const scriptBlocks = groupScriptBlocks(statements, contentText, buttons);
  const unmatchedTags = tags.filter((tag) => !tag.database);
  const warnings = [
    ...(pair.win.length === 0 ? ['File .wvw dimuat tanpa pasangan .win.'] : []),
    ...(pair.wvw.length === 0 ? ['File .win dimuat tanpa pasangan .wvw.'] : []),
    ...(unmatchedTags.length ? `${unmatchedTags.length} tag tidak ditemukan di database referensi.` : ''),
  ].filter(Boolean);
  const sources = [...pair.win, ...pair.wvw];
  return {
    id: base.toLowerCase(),
    baseName: base,
    windowName,
    sourceFiles: { win: pair.win.map((file) => file.name), wvw: pair.wvw.map((file) => file.name) },
    filePreviews,
    size: [...pair.win, ...pair.wvw].reduce((sum, file) => sum + file.size, 0),
    platform: 'AVEVA / Wonderware InTouch',
    buttons,
    equipment,
    tags,
    events,
    scriptBlocks,
    diagnostics: {
      warnings,
      unmatchedTags: unmatchedTags.map((tag) => tag.name),
      sourceCount: sources.length,
      parsedAt: new Date().toISOString(),
    },
  };
}

export async function parseProjectFiles(fileList) {
  const groups = new Map();
  for (const file of fileList) {
    const extension = file.name.split('.').at(-1)?.toLowerCase();
    if (extension === 'wbk') continue;
    if (extension !== 'win' && extension !== 'wvw') continue;
    const base = baseName(file.name);
    const key = base.toLowerCase();
    if (!groups.has(key)) groups.set(key, { base, win: [], wvw: [] });
    groups.get(key)[extension].push(file);
  }
  return Promise.all([...groups.values()].map(({ base, ...pair }) => parseOnePair(base, pair)));
}

export async function parseWinFile(file) {
  const [report] = await parseProjectFiles([file]);
  if (!report) throw new Error('File .win tidak dapat diproses.');
  return report;
}

export function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeName(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

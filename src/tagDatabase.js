import rows from './data/tagDatabase.json' with { type: 'json' };

const FIELD_NAMES = [
  'name',
  'comment',
  'tagType',
  'dataType',
  'source',
  'alarmGroup',
  'ioItem',
  'minEU',
  'maxEU',
  'minRaw',
  'maxRaw',
  'maxMessageLength',
  'initialValue',
];

const records = rows.map((row) => Object.fromEntries(
  FIELD_NAMES.map((field, index) => [field, row[index] ?? '']),
));
const recordsByName = new Map(records.map((record) => [record.name.toLowerCase(), record]));
const searchableRecords = records.map((record) => ({
  record,
  searchText: [
    record.name,
    record.comment,
    record.tagType,
    record.dataType,
    record.source,
    record.alarmGroup,
    record.ioItem,
  ].join('\n').toLowerCase(),
}));

export const TAG_DATABASE_COUNT = records.length;

export function findTagRecord(name) {
  return recordsByName.get(String(name ?? '').trim().toLowerCase()) ?? null;
}

export function searchTagRecords(query, limit = 100) {
  const normalizedQuery = String(query ?? '').trim().toLowerCase();
  if (!normalizedQuery) return { records: [], total: 0 };

  const maxResults = Math.max(1, Math.floor(Number(limit) || 100));
  const matches = [];
  let total = 0;
  for (const entry of searchableRecords) {
    if (!entry.searchText.includes(normalizedQuery)) continue;
    total += 1;
    if (matches.length < maxResults) matches.push(entry.record);
  }
  return { records: matches, total };
}

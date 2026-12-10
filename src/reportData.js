export function createReportSections(reports, summary, metadata = {}) {
  const date = new Date().toLocaleDateString('id-ID');
  const uniqueTagCount = new Set(reports.flatMap((report) => report.tags.map((tag) => tag.name))).size;
  const screenRows = reports.length
    ? reports.map((report) => [
      report.windowName,
      [...report.sourceFiles.win, ...report.sourceFiles.wvw].join(', ') || '—',
      report.platform,
      String(report.tags.length),
      metadata.project || '—',
      metadata.revision || 'Rev. 00',
      date,
    ])
    : [['—', '—', 'AVEVA / Wonderware InTouch', '0', metadata.project || '—', metadata.revision || 'Rev. 00', date]];
  const uiGroups = reports.flatMap((report) => [
    { title: `${report.windowName} — Tombol`, lines: report.buttons.length ? report.buttons : ['Tidak ada tombol terdeteksi.'] },
    { title: `${report.windowName} — Equipment / Item Mapping`, lines: report.equipment.length ? report.equipment : ['Tidak ada equipment/item terdeteksi.'] },
  ]);
  const tagRows = reports.flatMap((report) => report.tags.map((tag) => [
    report.windowName,
    tag.name,
    tag.type,
    tag.database ? `${tag.database.tagType || '—'} / ${tag.database.dataType || '—'}` : 'Tidak ditemukan',
    tag.database?.comment || '—',
    tag.database ? `${tag.database.source || '—'} / ${tag.database.alarmGroup || '—'}` : '—',
    tag.database?.ioItem || '—',
    tag.database ? [
      `EU ${tag.database.minEU || '—'}–${tag.database.maxEU || '—'}`,
      `Raw ${tag.database.minRaw || '—'}–${tag.database.maxRaw || '—'}`,
      tag.database.maxMessageLength ? `Pesan maks. ${tag.database.maxMessageLength}` : '',
    ].filter(Boolean).join('; ') : '—',
    tag.read ? 'Read' : '—',
    tag.write ? 'Write' : '—',
    tag.database ? 'Cocok' : 'Tidak ditemukan',
  ]));
  const scriptBlocks = reports.flatMap((report) => report.scriptBlocks.map((block) => ({
    title: `${report.windowName} — ${block.title}`,
    lines: block.lines,
  })));
  const eventRows = reports.flatMap((report) => [
    ...report.events.map((event) => [
      report.windowName,
      'Kode Event',
      event.trigger,
      event.tag,
      event.code,
    ]),
    ...report.tags
      .filter((tag) => tag.type === 'Discrete' || /flag|status/i.test(tag.name))
      .map((tag) => [
        report.windowName,
        'Flag / Status',
        '—',
        tag.name,
        [tag.read && 'Read', tag.write && 'Write'].filter(Boolean).join(' / ') || '—',
      ]),
  ]);

  return [
    {
      title: 'Tabel Metadata',
      type: 'table',
      headers: ['Nama Layar', 'File Sumber (.win / .wvw)', 'Platform', 'Total Tag', 'Proyek', 'Revisi', 'Tanggal'],
      rows: screenRows,
    },
    { title: 'Bab 1: Ringkasan Eksekutif', type: 'text', content: summary || 'Ringkasan belum tersedia.' },
    {
      title: 'Bab 2: Komponen Antarmuka (UI) & Daftar Equipment/Item',
      type: 'groups',
      groups: uiGroups.length ? uiGroups : [{ title: 'Hasil ekstraksi', lines: ['Belum ada data layar.'] }],
    },
    {
      title: 'Bab 3: Daftar Tagname & Klasifikasi (Read/Write)',
      type: 'table',
      headers: [
        'Layar', 'Tagname', 'Klasifikasi Parser', 'Tipe Tag / Data DB', 'Komentar',
        'Sumber / Alarm Group', 'Item I/O', 'Batas EU / Raw', 'Akses Baca', 'Akses Tulis', 'Database',
      ],
      rows: tagRows.length ? tagRows : [['—', 'Tidak ada tag terdeteksi', '—', '—', '—', '—', '—', '—', '—', '—', '—']],
    },
    {
      title: 'Bab 4: Analisis Script & Logika Program',
      type: 'code',
      blocks: scriptBlocks.length ? scriptBlocks : [{ title: 'Tidak ada script valid terdeteksi', lines: ['—'] }],
    },
    {
      title: 'Bab 5: Daftar Kode Event & Flag Status',
      type: 'table',
      headers: ['Layar', 'Jenis', 'Pemicu', 'Tag Event / Flag', 'Kode / Status'],
      rows: eventRows.length ? eventRows : [['—', '—', 'Tidak ada event numerik terdeteksi', '—']],
    },
  ];
}

export function createAutoSummary(reports) {
  if (!reports.length) {
    return 'Belum ada file layar yang diproses. Muat file .win dan/atau .wvw untuk menyusun ringkasan otomatis.';
  }
  const screenNames = reports.map((report) => report.windowName);
  const buttons = [...new Set(reports.flatMap((report) => report.buttons))];
  const events = [...new Map(reports.flatMap((report) => report.events).map((event) => [`${event.tag}:${event.code}`, event])).values()];
  const tagCount = new Set(reports.flatMap((report) => report.tags.map((tag) => tag.name))).size;
  const buttonList = buttons.length ? buttons.join(', ') : 'tidak ada label tombol yang terdeteksi';
  const eventList = events.length
    ? events.map((event) => `${event.code} (${event.trigger})`).join(', ')
    : 'tidak ada kode event numerik yang terdeteksi';
  return [
    `Dokumentasi ini mencakup ${reports.length} layar InTouch: ${screenNames.join(', ')}.`,
    `Layar menyediakan komponen antarmuka berikut: ${buttonList}.`,
    `Kode event yang terdeteksi: ${eventList}.`,
    `Parser mengidentifikasi ${tagCount} tag unik, mencakup akses baca/tulis serta klasifikasi tipe tag.`,
    'Alur kerja ringkas: operator memilih aksi pada layar, QuickScript memeriksa kondisi/tag terkait, lalu memperbarui tag kontrol atau status sesuai logika yang terdeteksi.',
  ].join('\n\n');
}

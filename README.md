# InTouch Desk

Aplikasi browser offline untuk mengekstrak file layar InTouch `.win` dan/atau `.wvw`, menyunting ringkasan, serta membuat dokumentasi TXT, DOCX, atau PDF. Kedua format bisa dibaca sendiri-sendiri; file dengan nama dasar sama otomatis dikelompokkan ketika keduanya dimuat. File `.wbk` diabaikan.

Ringkasan otomatis dan generator dokumen bekerja sepenuhnya lokal; aplikasi tidak mengirim data ke API AI.

## Menjalankan dan membangun

```sh
npm install
npm run dev
```

Untuk membuat aplikasi mandiri, jalankan:

```sh
npm run build
```

Untuk menjalankan seluruh test parser dan regresi:

```sh
npm test
npm run check
```

Buka `dist/index.html` langsung di browser melalui `file://`. Seluruh JavaScript dan CSS sudah disatukan ke satu file HTML; tidak diperlukan server untuk penggunaan setelah build. Parsing dan pembuatan dokumen berlangsung lokal di browser.

## Database tag InTouch

Katalog lokal berisi 18.774 tag dari sheet `Semua Tag` pada workbook `tagname_InTouch.xlsx`. Aplikasi memakai katalog ini untuk mencocokkan tag hasil parsing dan menyediakan pencarian offline berdasarkan nama, komentar, tipe, sumber, atau item I/O. Tag yang tidak ada di katalog tetap ditampilkan dan ditandai sebagai tidak ditemukan.

Metadata yang cocok—termasuk tipe, komentar, sumber, item I/O, alarm group, serta batas EU/raw—ikut disertakan pada hasil parser dan laporan TXT, DOCX, serta PDF. Untuk memperbarui snapshot katalog, jalankan:

```sh
python scripts/import_tag_database.py /path/to/tagname_InTouch.xlsx
```

Menu **Referensi Tag** tersedia terpisah di sidebar. Di **Upload & Parser**, preview `.win` menampilkan identitas layar, kontrol/tombol, equipment, dan tag; preview `.wvw` menampilkan QuickScript, tag Read/Write, dan kode event. Jika pasangan dimuat, kedua preview tetap ditampilkan dalam format masing-masing.

## Fitur sesi dan audit

- Pencarian lintas layar, tombol, equipment, dan tag beserta filter akses Read/Write atau tag yang belum cocok database.
- Peringatan untuk file `.win` atau `.wvw` yang tidak memiliki pasangan serta tag yang belum ditemukan di katalog.
- **Save sesi** menyimpan metadata, ringkasan, dan hasil parser sebagai file JSON yang dapat dibuka kembali.
- **Ekspor CSV** menghasilkan daftar tag dalam format spreadsheet; **Ekspor JSON** menghasilkan paket audit yang berisi sumber, hasil, diagnosa, dan metadata.
- Pemrosesan tetap sepenuhnya lokal di browser. Sesi tidak menyimpan isi file biner sumber, hanya hasil ekstraksi yang dapat dibuka kembali.
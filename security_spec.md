# Security Specification — Keuangan Keluarga Arya Wang Bang Pinatih

## 1. Data Invariants
1. Hanya pengguna terverifikasi (`email_verified == true`) yang terdaftar di `/users/{uid}` atau admin bootstrap (`novaanggarawan78@gmail.com` terverifikasi) yang dapat membaca data keuangan keluarga.
2. Hanya pengguna dengan role `ADMIN` (Admin/Bendahara) yang dapat membuat, mengubah, atau menghapus data anggota, pinjaman, periode, tagihan bunga, pembayaran, kas masuk, kas keluar, saldo kas, riwayat transaksi, dan pengaturan.
3. Pengguna dengan role `PEMBACA` (Pengurus/Pembaca) hanya memiliki akses baca (read-only) untuk melihat dashboard, laporan, status pembayaran, dan rekapitulasi.
4. Pengguna baru tidak dapat menaikkan role dirinya sendiri menjadi `ADMIN` saat registrasi atau pembaruan profil.
5. Seluruh nominal uang (`pokokAwal`, `sisaPokok`, `nominalBunga`, `bungaDibayar`, `sisaBunga`, `totalBayar`, `jumlah`, `sukuBungaPersen`) wajib bernilai numerik non-negatif (`>= 0`).
6. Setiap dokumen menggunakan skema ketat (`hasAll` + `hasOnly`) tanpa field bayangan (shadow fields).
7. Setiap operasi tulis pada entitas keuangan memeriksa `isValidId()` dan validasi `request.time` untuk `createdAt` / `updatedAt`.
8. Pinjaman yang sudah berstatus `LUNAS` tetap disimpan permanen dan tidak boleh dihapus melalui aplikasi untuk menjaga integritas audit; perubahan koreksi terbatas hanya kepada `ADMIN`.
9. Field `createdBy` dan `createdAt` bersifat immutable setelah pembuatan.
10. Data pribadi akun pengguna (`/users/{uid}`) hanya dapat dibaca oleh pemilik akun sendiri atau `ADMIN`.

## 2. "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/anggota`**: Anonymous caller tries to list family members.
2. **Self-assigned ADMIN role**: Verified non-admin user creates `/users/{uid}` with `role: "ADMIN"`.
3. **Role escalation on update**: Reader updates own `/users/{uid}` changing `role` from `"PEMBACA"` to `"ADMIN"`.
4. **Reader writes member**: User with role `PEMBACA` creates a document in `/anggota`.
5. **Negative loan amount**: Admin creates `/pinjaman_wajib` with `pokokAwal: -500000`.
6. **Negative cash outflow**: Admin creates `/kas_keluar` with `jumlah: -10000`.
7. **Shadow field injection**: Admin creates `/anggota` with extra field `isSuperUser: true`.
8. **ID Poisoning**: Admin creates `/anggota` with a 200-char ID or invalid characters `bad/id$1`.
9. **Fake server timestamp**: Admin creates `/kas_masuk` with `createdAt: "2020-01-01T00:00:00Z"`.
10. **Email spoofing**: Unverified token (`email_verified: false`) claims `email: "novaanggarawan78@gmail.com"` and tries to write `/pengaturan/umum`.
11. **Reader reads another user's profile**: Reader calls `get` on `/users/other_uid`.
12. **Mutating immutable `createdBy`**: Admin updates `/pinjaman_wajib/{id}` changing `createdBy` to another UID.

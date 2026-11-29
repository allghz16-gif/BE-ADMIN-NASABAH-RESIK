-- Pencairan saldo tidak lagi membutuhkan persetujuan admin.
-- Selesaikan data lama yang masih tertahan agar riwayat tidak menampilkan status basi.
UPDATE permintaan_pencairan
   SET status = 'berhasil',
       keterangan = 'Diselesaikan otomatis setelah perubahan alur pencairan',
       processed_at = COALESCE(processed_at, CURRENT_TIMESTAMP),
       updated_at = CURRENT_TIMESTAMP
 WHERE status IN ('menunggu', 'diproses');

-- Hapus notifikasi pencairan dari inbox admin karena saldo adalah data sensitif.
DELETE n
  FROM notifikasi n
  JOIN users u ON u.id = n.user_id
 WHERE u.role = 'admin'
   AND n.referensi_tipe = 'pencairan';

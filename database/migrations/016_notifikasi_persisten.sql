CREATE TABLE notifikasi (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  tipe VARCHAR(30) NOT NULL,
  judul VARCHAR(150) NOT NULL,
  pesan TEXT NOT NULL,
  referensi_tipe VARCHAR(30) NULL,
  referensi_id INT UNSIGNED NULL,
  sudah_dibaca TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notifikasi_user_created (user_id, created_at),
  KEY idx_notifikasi_user_unread (user_id, sudah_dibaca, created_at),
  CONSTRAINT fk_notifikasi_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

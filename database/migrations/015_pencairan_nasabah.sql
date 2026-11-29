CREATE TABLE metode_pencairan (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nasabah_id INT UNSIGNED NOT NULL,
  metode VARCHAR(30) NOT NULL,
  nama_pemilik VARCHAR(100) NOT NULL,
  nomor_tujuan VARCHAR(100) NOT NULL,
  utama TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_metode_nasabah (nasabah_id, metode, nomor_tujuan),
  KEY idx_metode_nasabah_utama (nasabah_id, utama),
  CONSTRAINT fk_metode_nasabah FOREIGN KEY (nasabah_id) REFERENCES nasabah(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE permintaan_pencairan (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nasabah_id INT UNSIGNED NOT NULL,
  metode_pencairan_id INT UNSIGNED NULL,
  jumlah DECIMAL(15,2) UNSIGNED NOT NULL,
  metode VARCHAR(30) NOT NULL,
  nomor_tujuan VARCHAR(100) NOT NULL,
  status ENUM('menunggu','diproses','berhasil','ditolak','gagal') NOT NULL DEFAULT 'menunggu',
  keterangan VARCHAR(255) NULL,
  processed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_pencairan_nasabah (nasabah_id, created_at),
  CONSTRAINT fk_pencairan_nasabah FOREIGN KEY (nasabah_id) REFERENCES nasabah(id),
  CONSTRAINT fk_pencairan_metode FOREIGN KEY (metode_pencairan_id) REFERENCES metode_pencairan(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

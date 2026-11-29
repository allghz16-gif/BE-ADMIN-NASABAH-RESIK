CREATE TABLE titik_setor (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(150) NOT NULL,
  alamat VARCHAR(500) NOT NULL,
  maps_url VARCHAR(1000) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  jam_buka TIME NULL,
  jam_tutup TIME NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_titik_setor_aktif (aktif, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO titik_setor (
  nama, alamat, maps_url, latitude, longitude, jam_buka, jam_tutup, aktif
) VALUES (
  'Universitas Brawijaya',
  'Jl. Veteran No. 1, Ketawanggede, Kec. Lowokwaru, Kota Malang, Jawa Timur 65145',
  'https://maps.app.goo.gl/nqVn7xdDwjVEB4wG9',
  -7.9524650,
  112.6136770,
  '08:00:00',
  '16:00:00',
  1
);

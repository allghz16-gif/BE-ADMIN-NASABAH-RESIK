CREATE TABLE midtrans_transactions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nasabah_id INT UNSIGNED NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  transaction_type ENUM('topup') NOT NULL DEFAULT 'topup',
  gross_amount DECIMAL(15,2) UNSIGNED NOT NULL,
  status ENUM('pending','settlement','expire','cancel','deny','failure','refund','partial_refund') NOT NULL DEFAULT 'pending',
  midtrans_transaction_id VARCHAR(100) NULL,
  payment_type VARCHAR(50) NULL,
  fraud_status VARCHAR(30) NULL,
  raw_notification JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_midtrans_order (order_id),
  KEY idx_midtrans_nasabah (nasabah_id, created_at),
  CONSTRAINT fk_midtrans_nasabah FOREIGN KEY (nasabah_id) REFERENCES nasabah(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE midtrans_payouts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nasabah_id INT UNSIGNED NOT NULL,
  payout_id VARCHAR(80) NOT NULL,
  amount DECIMAL(15,2) UNSIGNED NOT NULL,
  beneficiary_name VARCHAR(100) NOT NULL,
  beneficiary_account VARCHAR(100) NOT NULL,
  beneficiary_bank VARCHAR(20) NOT NULL,
  beneficiary_email VARCHAR(150) NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  raw_response JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_midtrans_payout (payout_id),
  KEY idx_midtrans_payout_nasabah (nasabah_id),
  CONSTRAINT fk_midtrans_payout_nasabah FOREIGN KEY (nasabah_id) REFERENCES nasabah(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

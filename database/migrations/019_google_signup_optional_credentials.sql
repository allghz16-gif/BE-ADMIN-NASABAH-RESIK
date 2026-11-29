-- Google sign-up does not provide a phone number or a local password.
ALTER TABLE users
  MODIFY telepon VARCHAR(20) NULL,
  MODIFY password VARCHAR(255) NULL;

ALTER TABLE nasabah
  MODIFY telepon VARCHAR(20) NULL;

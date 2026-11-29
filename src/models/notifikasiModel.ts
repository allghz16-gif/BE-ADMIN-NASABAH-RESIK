import db = require('../config/db');

export interface NotifikasiInput {
  tipe: string;
  judul: string;
  pesan: string;
  referensiTipe?: string;
  referensiId?: number;
}

export const createForUser = async (executor, userId: number, item: NotifikasiInput): Promise<void> => {
  await executor.query(
    `INSERT INTO notifikasi
       (user_id, tipe, judul, pesan, referensi_tipe, referensi_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, item.tipe, item.judul, item.pesan, item.referensiTipe || null, item.referensiId || null],
  );
};

export const createForNasabah = async (executor, nasabahId: number, item: NotifikasiInput): Promise<void> => {
  await executor.query(
    `INSERT INTO notifikasi
       (user_id, tipe, judul, pesan, referensi_tipe, referensi_id)
     SELECT user_id, ?, ?, ?, ?, ?
       FROM nasabah
      WHERE id = ? AND user_id IS NOT NULL`,
    [item.tipe, item.judul, item.pesan, item.referensiTipe || null, item.referensiId || null, nasabahId],
  );
};

export const createForAdmins = async (executor, item: NotifikasiInput): Promise<void> => {
  await executor.query(
    `INSERT INTO notifikasi
       (user_id, tipe, judul, pesan, referensi_tipe, referensi_id)
     SELECT id, ?, ?, ?, ?, ?
       FROM users
      WHERE role = 'admin' AND status = 'aktif'`,
    [item.tipe, item.judul, item.pesan, item.referensiTipe || null, item.referensiId || null],
  );
};

export const listForUser = async (userId: number, hidePencairan = false) => {
  const payoutFilter = hidePencairan
    ? "AND (referensi_tipe IS NULL OR referensi_tipe <> 'pencairan')"
    : '';
  const [rows] = await db.query(
    `SELECT id, tipe, judul, pesan, referensi_tipe, referensi_id, sudah_dibaca, created_at
       FROM notifikasi
      WHERE user_id = ? ${payoutFilter}
      ORDER BY created_at DESC, id DESC
      LIMIT 100`,
    [userId],
  );
  return rows;
};

export const countUnreadForUser = async (userId: number): Promise<number> => {
  const [[row]] = await db.query(
    'SELECT COUNT(*) AS total FROM notifikasi WHERE user_id = ? AND sudah_dibaca = 0',
    [userId],
  );
  return Number(row.total);
};

export const markAsRead = async (userId: number, notificationId: number): Promise<boolean> => {
  const [result] = await db.query(
    'UPDATE notifikasi SET sudah_dibaca = 1 WHERE id = ? AND user_id = ?',
    [notificationId, userId],
  );
  if (result.affectedRows > 0) return true;

  const [[row]] = await db.query(
    'SELECT id FROM notifikasi WHERE id = ? AND user_id = ? LIMIT 1',
    [notificationId, userId],
  );
  return Boolean(row);
};

export const markAllAsRead = async (userId: number): Promise<void> => {
  await db.query(
    'UPDATE notifikasi SET sudah_dibaca = 1 WHERE user_id = ? AND sudah_dibaca = 0',
    [userId],
  );
};

export const deleteForUser = async (userId: number, notificationId: number): Promise<boolean> => {
  const [result] = await db.query(
    'DELETE FROM notifikasi WHERE id = ? AND user_id = ?',
    [notificationId, userId],
  );
  return result.affectedRows > 0;
};

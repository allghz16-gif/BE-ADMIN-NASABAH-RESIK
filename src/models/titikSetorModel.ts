import db = require('../config/db');

const COLUMNS = `
  id, nama, alamat, maps_url, latitude, longitude, jam_buka, jam_tutup, aktif,
  created_at, updated_at
`;

export const listAll = async () => {
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM titik_setor ORDER BY aktif DESC, nama ASC, id ASC`
  );
  return rows;
};

export const listActiveForMobile = async () => {
  const [rows] = await db.query(
    `SELECT id, nama, alamat, maps_url, latitude, longitude, jam_buka, jam_tutup,
       CASE
         WHEN jam_buka IS NULL OR jam_tutup IS NULL THEN 'tutup'
         WHEN TIME(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+07:00'))
           BETWEEN jam_buka AND jam_tutup THEN 'buka'
         ELSE 'tutup'
       END AS status
     FROM titik_setor
     WHERE aktif = 1
     ORDER BY id ASC`
  );
  return rows;
};

export const findById = async (id: number) => {
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM titik_setor WHERE id = ? LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
};

export const create = async (data: Record<string, unknown>) => {
  const [result] = await db.query(
    `INSERT INTO titik_setor
      (nama, alamat, maps_url, latitude, longitude, jam_buka, jam_tutup, aktif)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.nama,
      data.alamat,
      data.maps_url,
      data.latitude,
      data.longitude,
      data.jam_buka,
      data.jam_tutup,
      data.aktif,
    ]
  );
  return Number(result.insertId);
};

export const update = async (id: number, data: Record<string, unknown>) => {
  const [result] = await db.query(
    `UPDATE titik_setor
     SET nama = ?, alamat = ?, maps_url = ?, latitude = ?, longitude = ?,
         jam_buka = ?, jam_tutup = ?, aktif = ?
     WHERE id = ?`,
    [
      data.nama,
      data.alamat,
      data.maps_url,
      data.latitude,
      data.longitude,
      data.jam_buka,
      data.jam_tutup,
      data.aktif,
      id,
    ]
  );
  return Number(result.affectedRows);
};

export const updateStatus = async (id: number, aktif: boolean) => {
  const [result] = await db.query(
    'UPDATE titik_setor SET aktif = ? WHERE id = ?',
    [aktif ? 1 : 0, id]
  );
  return Number(result.affectedRows);
};

import db = require('../config/db');

type Filters = {
  status?: string;
  search?: string;
  dari?: string;
  sampai?: string;
};

const buildWhere = ({ status, search, dari, sampai }: Filters) => {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status) {
    conditions.push('s.status = ?');
    params.push(status);
  }
  if (dari) {
    conditions.push('DATE(s.created_at) >= ?');
    params.push(dari);
  }
  if (sampai) {
    conditions.push('DATE(s.created_at) <= ?');
    params.push(sampai);
  }
  if (search) {
    const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(`(
      n.nama LIKE ? OR
      CONCAT('STR-', IF(s.id < 10000, LPAD(s.id, 4, '0'), CAST(s.id AS CHAR))) LIKE ? OR
      CONCAT('NSB-', IF(n.id < 10000, LPAD(n.id, 4, '0'), CAST(n.id AS CHAR))) LIKE ?
    )`);
    params.push(term, term, term);
  }

  return {
    sql: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
};

const REPORT_SELECT = `SELECT
    s.id,
    CONCAT('STR-', IF(s.id < 10000, LPAD(s.id, 4, '0'), CAST(s.id AS CHAR))) AS kode,
    s.created_at,
    s.status,
    n.id AS nasabah_id,
    n.nama AS nasabah,
    CONCAT('NSB-', IF(n.id < 10000, LPAD(n.id, 4, '0'), CAST(n.id AS CHAR))) AS nasabah_kode,
    (SELECT GROUP_CONCAT(j.nama ORDER BY j.nama SEPARATOR ', ')
       FROM setoran_item i
       JOIN jenis_sampah j ON j.id = i.jenis_sampah_id
      WHERE i.setoran_id = s.id) AS jenis,
    s.total_berat,
    s.total_nilai,
    s.total_poin
  FROM setoran s
  JOIN nasabah n ON n.id = s.nasabah_id`;

export const findAll = async (
  filters: Filters,
  { page, limit }: { page: number; limit: number }
) => {
  const where = buildWhere(filters);
  const [[{ total }]] = await db.query(
    `SELECT COUNT(*) AS total FROM setoran s JOIN nasabah n ON n.id = s.nasabah_id ${where.sql}`,
    where.params
  );
  const [items] = await db.query(
    `${REPORT_SELECT}
      ${where.sql}
      ORDER BY s.created_at DESC, s.id DESC
      LIMIT ? OFFSET ?`,
    [...where.params, limit, (page - 1) * limit]
  );

  return { items, total: Number(total), page, limit };
};

export const findAllForExport = async (filters: Filters) => {
  const where = buildWhere(filters);
  const [rows] = await db.query(
    `${REPORT_SELECT}
      ${where.sql}
      ORDER BY s.created_at DESC, s.id DESC`,
    where.params
  );
  return rows;
};
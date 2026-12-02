import db = require('../config/db');
import __upload = require('../middleware/upload');
const { toUploadUrl } = __upload;

const EVENT_TIME = `CASE
  WHEN s.status = 'verifikasi' THEN s.created_at
  ELSE COALESCE(s.diverifikasi_at, s.updated_at, s.created_at)
END`;

const PERIOD_START: Record<string, string> = {
  hari: 'CURDATE()',
  minggu: 'DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)',
  bulan: "DATE_FORMAT(CURDATE(), '%Y-%m-01')",
};

const FEED = `SELECT s.id AS setoran_id,
                     CONCAT('STR-', IF(s.id < 10000, LPAD(s.id, 4, '0'), CAST(s.id AS CHAR))) AS kode,
                     s.status, s.total_berat, s.total_poin, s.created_at, s.diverifikasi_at,
                     ${EVENT_TIME} AS occurred_at,
                     n.id AS nasabah_id, n.nama, n.tier, n.foto
                FROM setoran s
                JOIN nasabah n ON n.id = s.nasabah_id`;

type Filters = {
  page: number;
  limit: number;
  periode: 'hari' | 'minggu' | 'bulan';
  search?: string;
  status?: string;
  tier?: string;
};

export const findAll = async ({ page, limit, periode, search, status, tier }: Filters) => {
  const conditions = [`feed.occurred_at >= ${PERIOD_START[periode]}`];
  const params: unknown[] = [];

  if (status) {
    conditions.push('feed.status = ?');
    params.push(status);
  }
  if (tier) {
    conditions.push('feed.tier = ?');
    params.push(tier);
  }
  if (search) {
    conditions.push('(feed.nama LIKE ? OR feed.kode LIKE ?)');
    const term = `%${search}%`;
    params.push(term, term);
  }
  const where = `WHERE ${conditions.join(' AND ')}`;

  const [[{ total }]] = await db.query(
    `SELECT COUNT(*) AS total FROM (${FEED}) AS feed ${where}`,
    params
  );
  const [items] = await db.query(
    `SELECT feed.* FROM (${FEED}) AS feed ${where}
      ORDER BY feed.occurred_at DESC, feed.setoran_id DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );

  const start = PERIOD_START[periode];
  const [[summary]] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM setoran WHERE created_at >= ${start}) AS total_setoran,
       (SELECT COUNT(*) FROM nasabah WHERE created_at >= ${start}) AS nasabah_baru,
       (SELECT COUNT(*) FROM setoran WHERE status = 'verifikasi') AS butuh_verifikasi,
       (SELECT COALESCE(SUM(total_poin), 0)
          FROM setoran
         WHERE status = 'berhasil'
           AND COALESCE(diverifikasi_at, updated_at, created_at) >= ${start}) AS poin_terdistribusi`
  );

  return {
    items: items.map((item) => ({
      ...item,
      setoran_id: Number(item.setoran_id),
      nasabah_id: Number(item.nasabah_id),
      total_berat: Number(item.total_berat),
      total_poin: Number(item.total_poin),
      foto_url: toUploadUrl(item.foto),
    })),
    total: Number(total),
    page,
    limit,
    total_pages: Math.max(1, Math.ceil(Number(total) / limit)),
    summary: {
      total_setoran: Number(summary.total_setoran),
      nasabah_baru: Number(summary.nasabah_baru),
      butuh_verifikasi: Number(summary.butuh_verifikasi),
      poin_terdistribusi: Number(summary.poin_terdistribusi),
    },
  };
};
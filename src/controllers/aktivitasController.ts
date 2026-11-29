import Aktivitas = require('../models/aktivitasModel');

const STATUSES = new Set(['verifikasi', 'berhasil', 'ditolak']);
const TIERS = new Set(['reguler', 'platinum']);
const PERIODS = new Set(['hari', 'minggu', 'bulan']);

const asPositiveInteger = (value, fallback, max = Number.MAX_SAFE_INTEGER) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
};

export const list = async (req, res, next) => {
  try {
    const periode = String(req.query.periode || 'hari');
    const status = req.query.status ? String(req.query.status) : undefined;
    const tier = req.query.tier ? String(req.query.tier) : undefined;
    const search = String(req.query.search || '').trim();

    if (!PERIODS.has(periode)) {
      return res.status(422).json({ success: false, message: 'Periode tidak valid.' });
    }
    if (status && !STATUSES.has(status)) {
      return res.status(422).json({ success: false, message: 'Status aktivitas tidak valid.' });
    }
    if (tier && !TIERS.has(tier)) {
      return res.status(422).json({ success: false, message: 'Kategori nasabah tidak valid.' });
    }
    if (search.length > 100) {
      return res.status(422).json({ success: false, message: 'Kata pencarian maksimal 100 karakter.' });
    }

    const data = await Aktivitas.findAll({
      page: asPositiveInteger(req.query.page, 1),
      limit: asPositiveInteger(req.query.limit, 10, 100),
      periode: periode as 'hari' | 'minggu' | 'bulan',
      search: search || undefined,
      status,
      tier,
    });

    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};
import Laporan = require('../models/laporanModel');
import { laporanToCsv } from '../services/exportService';

const STATUSES = new Set(['verifikasi', 'berhasil', 'ditolak']);

const isValidDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const parseFilters = (query: Record<string, unknown>) => {
  const status = query.status ? String(query.status) : undefined;
  const search = String(query.search || '').trim();
  const dari = query.dari ? String(query.dari) : undefined;
  const sampai = query.sampai ? String(query.sampai) : undefined;

  if (status && !STATUSES.has(status)) {
    return { error: 'Status laporan tidak valid.' };
  }
  if (search.length > 100) {
    return { error: 'Kata pencarian maksimal 100 karakter.' };
  }
  if ((dari && !isValidDate(dari)) || (sampai && !isValidDate(sampai))) {
    return { error: 'Format tanggal harus YYYY-MM-DD dan tanggal harus valid.' };
  }
  if (dari && sampai && dari > sampai) {
    return { error: 'Tanggal awal tidak boleh melewati tanggal akhir.' };
  }

  return {
    filters: {
      status,
      search: search || undefined,
      dari,
      sampai,
    },
  };
};

const positiveInteger = (value: unknown, fallback: number, max = Number.MAX_SAFE_INTEGER) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
};

export const list = async (req, res, next) => {
  try {
    const parsed = parseFilters(req.query);
    if (parsed.error) {
      return res.status(422).json({ success: false, message: parsed.error });
    }

    const data = await Laporan.findAll(parsed.filters, {
      page: positiveInteger(req.query.page, 1),
      limit: positiveInteger(req.query.limit, 10, 100),
    });
    return res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const exportAll = async (req, res, next) => {
  try {
    const parsed = parseFilters(req.query);
    if (parsed.error) {
      return res.status(422).json({ success: false, message: parsed.error });
    }

    const rows = await Laporan.findAllForExport(parsed.filters);
    const csv = laporanToCsv(rows);
    const filename = `laporan-setoran-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(`\uFEFF${csv}`);
  } catch (err) {
    next(err);
  }
};
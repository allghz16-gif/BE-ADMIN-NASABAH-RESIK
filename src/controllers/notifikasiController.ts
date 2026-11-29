import type { Request, Response, NextFunction } from 'express';
import notifikasiModel = require('../models/notifikasiModel');

const userIdFromRequest = (req: Request): number => Number((req as any).user.id);

const parseId = (value: string | string[]): number | null => {
  if (typeof value !== 'string') return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

const listForAudience = async (req: Request, res: Response, next: NextFunction, hidePencairan: boolean) => {
  try {
    const userId = userIdFromRequest(req);
    const [data, belumDibaca] = await Promise.all([
      notifikasiModel.listForUser(userId, hidePencairan),
      notifikasiModel.countUnreadForUser(userId),
    ]);
    return res.json({ success: true, data, belum_dibaca: belumDibaca });
  } catch (error) {
    return next(error);
  }
};

export const list = async (req: Request, res: Response, next: NextFunction) =>
  listForAudience(req, res, next, false);

export const listAdmin = async (req: Request, res: Response, next: NextFunction) =>
  listForAudience(req, res, next, true);

export const markRead = async (req: Request, res: Response, next: NextFunction) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(422).json({ success: false, message: 'ID notifikasi tidak valid' });

  try {
    const found = await notifikasiModel.markAsRead(userIdFromRequest(req), id);
    if (!found) return res.status(404).json({ success: false, message: 'Notifikasi tidak ditemukan' });
    return res.json({ success: true, message: 'Notifikasi ditandai sudah dibaca' });
  } catch (error) {
    return next(error);
  }
};

export const markAllRead = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await notifikasiModel.markAllAsRead(userIdFromRequest(req));
    return res.json({ success: true, message: 'Semua notifikasi ditandai sudah dibaca' });
  } catch (error) {
    return next(error);
  }
};

export const remove = async (req: Request, res: Response, next: NextFunction) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(422).json({ success: false, message: 'ID notifikasi tidak valid' });

  try {
    const deleted = await notifikasiModel.deleteForUser(userIdFromRequest(req), id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Notifikasi tidak ditemukan' });
    return res.json({ success: true, message: 'Notifikasi dihapus' });
  } catch (error) {
    return next(error);
  }
};

import type { NextFunction, Request, Response } from 'express';
import titikSetorModel = require('../models/titikSetorModel');
import response = require('../utils/response');

const { success, fail } = response;

type TitikSetorInput = {
  nama: string;
  alamat: string;
  maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
  jam_buka: string | null;
  jam_tutup: string | null;
  aktif: boolean;
};

const parseId = (raw: string | string[]): number | null => {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

const parseInput = (body: Record<string, unknown>) => {
  const nama = typeof body.nama === 'string' ? body.nama.trim() : '';
  const alamat = typeof body.alamat === 'string' ? body.alamat.trim() : '';
  if (!nama || !alamat) {
    return { error: 'Nama titik dan alamat wajib diisi' };
  }

  const mapsUrl =
    typeof body.maps_url === 'string' && body.maps_url.trim()
      ? body.maps_url.trim()
      : null;
  if (mapsUrl) {
    let url: URL;
    try {
      url = new URL(mapsUrl);
    } catch {
      return { error: 'Link Google Maps tidak valid' };
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { error: 'Link Google Maps harus menggunakan HTTP atau HTTPS' };
    }
  }

  const parseCoordinate = (
    value: unknown,
    min: number,
    max: number
  ): number | null | undefined => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= min && number <= max
      ? number
      : undefined;
  };
  const latitude = parseCoordinate(body.latitude, -90, 90);
  const longitude = parseCoordinate(body.longitude, -180, 180);
  if (latitude === undefined || longitude === undefined) {
    return { error: 'Koordinat latitude atau longitude tidak valid' };
  }
  if ((latitude === null) !== (longitude === null)) {
    return { error: 'Latitude dan longitude harus diisi berpasangan' };
  }

  const parseTime = (value: unknown): string | null | undefined => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      return undefined;
    }
    return value;
  };
  const jamBuka = parseTime(body.jam_buka);
  const jamTutup = parseTime(body.jam_tutup);
  if (jamBuka === undefined || jamTutup === undefined) {
    return { error: 'Jam operasional harus menggunakan format HH:MM' };
  }
  if ((jamBuka === null) !== (jamTutup === null)) {
    return { error: 'Jam buka dan jam tutup harus diisi berpasangan' };
  }
  if (
    typeof body.aktif !== 'boolean' &&
    body.aktif !== 0 &&
    body.aktif !== 1
  ) {
    return { error: 'Status aktif titik tidak valid' };
  }

  return {
    data: {
      nama,
      alamat,
      maps_url: mapsUrl,
      latitude,
      longitude,
      jam_buka: jamBuka,
      jam_tutup: jamTutup,
      aktif: body.aktif === true || body.aktif === 1,
    } satisfies TitikSetorInput,
  };
};

export const list = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    return success(res, await titikSetorModel.listAll());
  } catch (error) {
    return next(error);
  }
};

export const listActive = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    return success(res, await titikSetorModel.listActiveForMobile());
  } catch (error) {
    return next(error);
  }
};

export const create = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const parsed = parseInput(req.body);
  if ('error' in parsed) return fail(res, parsed.error, 422);

  try {
    const id = await titikSetorModel.create(parsed.data);
    return success(
      res,
      await titikSetorModel.findById(id),
      'Titik setor berhasil ditambahkan',
      201
    );
  } catch (error) {
    return next(error);
  }
};

export const update = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const id = parseId(req.params.id);
  if (!id) return fail(res, 'ID titik setor tidak valid', 422);

  const parsed = parseInput(req.body);
  if ('error' in parsed) return fail(res, parsed.error, 422);

  try {
    const current = await titikSetorModel.findById(id);
    if (!current) return fail(res, 'Titik setor tidak ditemukan', 404);
    await titikSetorModel.update(id, parsed.data);
    return success(
      res,
      await titikSetorModel.findById(id),
      'Titik setor berhasil diperbarui'
    );
  } catch (error) {
    return next(error);
  }
};

export const updateStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const id = parseId(req.params.id);
  if (!id) return fail(res, 'ID titik setor tidak valid', 422);
  if (typeof req.body.aktif !== 'boolean') {
    return fail(res, 'Status aktif titik tidak valid', 422);
  }

  try {
    const current = await titikSetorModel.findById(id);
    if (!current) return fail(res, 'Titik setor tidak ditemukan', 404);
    await titikSetorModel.updateStatus(id, req.body.aktif);
    return success(
      res,
      await titikSetorModel.findById(id),
      req.body.aktif ? 'Titik setor diaktifkan' : 'Titik setor dinonaktifkan'
    );
  } catch (error) {
    return next(error);
  }
};

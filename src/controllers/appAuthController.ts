import bcrypt from 'bcryptjs';
import axios from 'axios';
import jwtModule = require('jsonwebtoken');
const jwt = jwtModule as {
  sign(payload: object, secret: string, options: { expiresIn: string }): string;
};
import type { NextFunction, Request, Response } from 'express-serve-static-core';
import db = require('../config/db');
import passwordValidation = require('../validators/passwordValidator');
import notifikasiModel = require('../models/notifikasiModel');
import __upload = require('../middleware/upload');
const { getStoredUploadPath, toUploadUrl, removeLocalUpload } = __upload;
const { passwordSchema } = passwordValidation;

const JENIS_TEMPAT: string[] = ['Rumah Tangga', 'Sekolah', 'Kantor', 'Usaha'];

interface JwtUser {
  id: number;
  role: string;
}

interface JwtPayload {
  id: number;
  role: string;
  iat?: number;
  exp?: number;
}

interface AppUser {
  id: number;
  role: string;
  status?: string;
  password?: string | null;
  [key: string]: unknown;
}

type AuthRequest = Request & {
  user: JwtPayload;
};

type UploadRequest = AuthRequest & {
  file?: {
    filename: string;
  };
};

const sign = (user: JwtUser): string =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '30d' });

const verifyGoogleIdToken = async (idToken: string) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const { data } = await axios.get('https://oauth2.googleapis.com/tokeninfo', {
        params: { id_token: idToken },
        timeout: 15000,
      });
      return data;
    } catch (error) {
      // Invalid/expired tokens are definitive; only retry transient transport failures.
      if (axios.isAxiosError(error) && error.response) throw error;
      if (attempt >= 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
};

// +62812..., 62812..., 0812... jadi 0812...
const normTelepon = (t: unknown = ''): string => {
  const s = String(t).replace(/[\s\-().]/g, '');
  if (s.startsWith('+62')) return '0' + s.slice(3);
  if (s.startsWith('62')) return '0' + s.slice(2);
  return s;
};

const PROFILE_SQL = `SELECT n.id, CONCAT('NSB-', IF(n.id < 10000, LPAD(n.id, 4, '0'), CAST(n.id AS CHAR))) AS kode,
  n.nama, n.nik, n.email, n.telepon, n.alamat, n.kota, n.kecamatan, n.kelurahan, n.kode_pos,
  n.rt, n.rw, n.jenis_tempat, n.latitude, n.longitude,
  n.foto, n.saldo, n.poin, n.tier, n.status
  FROM nasabah n WHERE n.user_id = ? LIMIT 1`;

const ALAMAT_FIELDS = ['alamat', 'kota', 'kecamatan', 'kelurahan', 'kode_pos', 'rt', 'rw', 'jenis_tempat', 'latitude', 'longitude'];

export const register = async (req: Request, res: Response, next: NextFunction): Promise<Response | void> => {
  const { nama, password } = req.body;
  const telepon = normTelepon(req.body.telepon);
  const email = String(req.body.email || '').trim().toLowerCase();

  if (!nama || !telepon || !email) {
    return res.status(422).json({ success: false, message: 'Nama, telepon, dan email wajib diisi. Email digunakan untuk pemulihan password.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(422).json({ success: false, message: 'Format email tidak valid' });
  }
  const parsedPassword = passwordSchema.safeParse(password);
  if (!parsedPassword.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsedPassword.error.issues) {
      if (!errors.password) errors.password = issue.message;
    }
    return res.status(422).json({ success: false, message: 'Password tidak memenuhi syarat', errors });
  }
  if (req.body.jenis_tempat && !JENIS_TEMPAT.includes(req.body.jenis_tempat)) {
    return res.status(422).json({ success: false, message: 'Jenis tempat tidak valid' });
  }

  const alamat: Record<string, any> = {};
  ALAMAT_FIELDS.forEach((f) => { alamat[f] = req.body[f] === '' ? null : req.body[f] ?? null; });
  if (!alamat.jenis_tempat) alamat.jenis_tempat = 'Rumah Tangga';

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    let nasabahId: number | undefined;

    const [[dupUser]] = await conn.query(
      "SELECT id FROM users WHERE role = 'nasabah' AND (telepon = ? OR (? IS NOT NULL AND email = ?)) LIMIT 1",
      [telepon, email, email]
    );
    if (dupUser) {
      await conn.rollback();
      return res.status(409).json({ success: false, message: 'Telepon atau email sudah terdaftar' });
    }

    const [[existing]] = await conn.query('SELECT id, user_id FROM nasabah WHERE telepon = ? LIMIT 1', [telepon]);
    if (existing?.user_id) {
      await conn.rollback();
      return res.status(409).json({ success: false, message: 'Telepon sudah terdaftar' });
    }
    nasabahId = existing?.id;

    const hash = await bcrypt.hash(parsedPassword.data, 10);
    const [u] = await conn.query(
      "INSERT INTO users (nama, email, telepon, password, role, status) VALUES (?, ?, ?, ?, 'nasabah', 'aktif')",
      [nama, email, telepon, hash]
    );

    if (existing) {
      await conn.query('UPDATE nasabah SET user_id = ? WHERE id = ?', [u.insertId, existing.id]);
    } else {
      const [createdNasabah] = await conn.query(
        `INSERT INTO nasabah (user_id, nama, telepon, email, status, ${ALAMAT_FIELDS.join(', ')})
         VALUES (?, ?, ?, ?, 'aktif', ${ALAMAT_FIELDS.map(() => '?').join(', ')})`,
        [u.insertId, nama, telepon, email, ...ALAMAT_FIELDS.map((f) => alamat[f])]
      );
      nasabahId = createdNasabah.insertId;
    }

    await notifikasiModel.createForAdmins(conn, {
      tipe: 'nasabah',
      judul: 'Nasabah baru',
      pesan: `${nama} telah mendaftar sebagai nasabah RESIK.`,
      referensiTipe: 'nasabah',
      referensiId: nasabahId,
    });

    await conn.commit();
    const [[profil]] = await db.query(PROFILE_SQL, [u.insertId]);
    res.status(201).json({ success: true, data: { token: sign({ id: u.insertId, role: 'nasabah' }), nasabah: profil } });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
};

export const login = async (req: Request, res: Response, next: NextFunction): Promise<Response | void> => {
  try {
    const raw = String(req.body.telepon_atau_email || req.body.telepon || req.body.email || req.body.identifier || '').trim();
    const telepon = normTelepon(raw);
    const email = raw.toLowerCase();
    const [[user]] = await db.query(
      "SELECT * FROM users WHERE role = 'nasabah' AND (telepon = ? OR LOWER(email) = ?) LIMIT 1",
      [telepon, email]
    ) as [[AppUser | undefined]];
    if (!user || !user.password || !(await bcrypt.compare(req.body.password || '', user.password))) {
      return res.status(401).json({ success: false, message: 'Telepon/email atau password salah' });
    }
    if (user.status !== 'aktif') {
      return res.status(403).json({ success: false, message: 'Akun tidak aktif' });
    }
    await db.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
    const [[profil]] = await db.query(PROFILE_SQL, [user.id]);
    res.json({ success: true, data: { token: sign(user), nasabah: profil } });
  } catch (err) {
    next(err);
  }
};

export const googleLogin = async (req: Request, res: Response, next: NextFunction): Promise<Response | void> => {
  try {
    const expectedClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!expectedClientId) {
      return res.status(503).json({ success: false, message: 'Login Google belum dikonfigurasi' });
    }

    // Mobile clients commonly use either snake_case or camelCase JSON fields.
    const idToken = String(req.body.id_token || req.body.idToken || '').trim();
    if (!idToken) return res.status(422).json({ success: false, message: 'Token Google wajib dikirim' });

    const googleUser = await verifyGoogleIdToken(idToken);
    if (googleUser.aud !== expectedClientId) {
      return res.status(401).json({ success: false, message: 'Token Google tidak ditujukan untuk aplikasi ini' });
    }
    if (googleUser.email_verified !== 'true' || !googleUser.email) {
      return res.status(401).json({ success: false, message: 'Email Google belum terverifikasi' });
    }

    const email = String(googleUser.email).trim().toLowerCase();
    const displayName = String(
      googleUser.name || [googleUser.given_name, googleUser.family_name].filter(Boolean).join(' ') || email.split('@')[0]
    ).trim().slice(0, 100);
    const [[existingUser]] = await db.query(
      'SELECT * FROM users WHERE email = ? LIMIT 1',
      [email]
    ) as [[AppUser | undefined]];
    let user = existingUser;
    let isNewUser = false;

    if (user && user.role !== 'nasabah') {
      return res.status(403).json({ success: false, message: 'Email Google ini tidak dapat digunakan untuk login nasabah' });
    }

    if (!user) {
      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();

        // Recheck under a transaction so parallel first-time sign-ins do not create duplicate accounts.
        const [[concurrentUser]] = await conn.query(
          'SELECT * FROM users WHERE email = ? LIMIT 1 FOR UPDATE',
          [email]
        ) as [[AppUser | undefined]];

        if (concurrentUser) {
          user = concurrentUser;
        } else {
          const [[existingNasabah]] = await conn.query(
            'SELECT id, user_id, status FROM nasabah WHERE email = ? LIMIT 1 FOR UPDATE',
            [email]
          ) as [[{ id: number; user_id: number | null; status: string } | undefined]];

          if (existingNasabah?.status === 'nonaktif') {
            await conn.rollback();
            return res.status(403).json({ success: false, message: 'Akun tidak aktif' });
          }

          if (existingNasabah?.user_id) {
            const [[linkedUser]] = await conn.query(
              'SELECT * FROM users WHERE id = ? LIMIT 1',
              [existingNasabah.user_id]
            ) as [[AppUser | undefined]];
            if (!linkedUser || linkedUser.role !== 'nasabah' || String(linkedUser.email || '').toLowerCase() !== email) {
              await conn.rollback();
              return res.status(409).json({ success: false, message: 'Email Google sudah terhubung ke akun lain' });
            }
            user = linkedUser;
          } else {
            const [createdUser] = await conn.query(
              "INSERT INTO users (nama, email, telepon, password, role, status) VALUES (?, ?, NULL, NULL, 'nasabah', 'aktif')",
              [displayName, email]
            );
            user = { id: createdUser.insertId, role: 'nasabah', status: 'aktif' };

            let nasabahId: number;
            if (existingNasabah) {
              await conn.query('UPDATE nasabah SET user_id = ? WHERE id = ?', [user.id, existingNasabah.id]);
              nasabahId = existingNasabah.id;
            } else {
              const [createdNasabah] = await conn.query(
                "INSERT INTO nasabah (user_id, nama, telepon, email, status) VALUES (?, ?, NULL, ?, 'aktif')",
                [user.id, displayName, email]
              );
              nasabahId = createdNasabah.insertId;
            }

            await notifikasiModel.createForAdmins(conn, {
              tipe: 'nasabah',
              judul: 'Nasabah baru',
              pesan: `${displayName} mendaftar menggunakan Google sebagai nasabah RESIK.`,
              referensiTipe: 'nasabah',
              referensiId: nasabahId,
            });
            isNewUser = true;
          }
        }

        await conn.commit();
      } catch (creationError) {
        await conn.rollback();
        if (creationError?.code !== 'ER_DUP_ENTRY') throw creationError;

        // A concurrent request may have inserted the same verified email first.
        const [[createdByConcurrentRequest]] = await db.query(
          'SELECT * FROM users WHERE email = ? LIMIT 1',
          [email]
        ) as [[AppUser | undefined]];
        if (!createdByConcurrentRequest) throw creationError;
        user = createdByConcurrentRequest;
      } finally {
        conn.release();
      }
    }

    if (!user) return res.status(500).json({ success: false, message: 'Gagal membuat akun nasabah' });
    if (user.role !== 'nasabah') {
      return res.status(403).json({ success: false, message: 'Email Google ini tidak dapat digunakan untuk login nasabah' });
    }
    if (user.status !== 'aktif') return res.status(403).json({ success: false, message: 'Akun tidak aktif' });

    await db.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
    const [[profil]] = await db.query(PROFILE_SQL, [user.id]);
    return res.json({ success: true, data: { token: sign(user), nasabah: profil, is_new_user: isNewUser } });
  } catch (err) {
    if (axios.isAxiosError(err)) {
      if (err.response) return res.status(401).json({ success: false, message: 'Token Google tidak valid atau sudah kedaluwarsa' });
      console.error('Google token verification transport error:', err.code || err.message);
      return res.status(503).json({ success: false, message: 'Server sementara tidak dapat memverifikasi token ke Google. Silakan coba lagi.' });
    }
    next(err);
  }
};

export const me = async (req: AuthRequest, res: Response, next: NextFunction): Promise<Response | void> => {
  try {
    const authUser = req.user;
    const [[profil]] = await db.query(PROFILE_SQL, [authUser.id]);
    res.json({ success: true, data: profil });
  } catch (err) {
    next(err);
  }
};

export const updateMe = async (req: AuthRequest, res: Response, next: NextFunction): Promise<Response | void> => {
  try {
    const authUser = req.user;
    const fields = ['nama', 'nik', ...ALAMAT_FIELDS].filter((f) => req.body[f] !== undefined);
    const val = (f) => (req.body[f] === '' && f !== 'nama' ? null : req.body[f]);
    if (fields.length) {
      await db.query(
        `UPDATE nasabah SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE user_id = ?`,
        [...fields.map(val), authUser.id]
      );
    }
    const [[profil]] = await db.query(PROFILE_SQL, [authUser.id]);
    res.json({ success: true, data: profil });
  } catch (err) {
    next(err);
  }
};

export const uploadFoto = async (req: UploadRequest, res: Response, next: NextFunction): Promise<Response | void> => {
  try {
    const authUser = req.user;
    const file = req.file;
    if (!file) {
      return res.status(422).json({ success: false, message: 'File foto wajib dikirim (field: foto)' });
    }
    const [[old]] = await db.query('SELECT foto FROM nasabah WHERE user_id = ? LIMIT 1', [authUser.id]);
    const relPath = getStoredUploadPath('foto-nasabah', file);
    await db.query('UPDATE nasabah SET foto = ? WHERE user_id = ?', [relPath, authUser.id]);
    if (old?.foto) removeLocalUpload(old.foto);

    res.json({ success: true, data: { foto: relPath, url: toUploadUrl(relPath) } });
  } catch (err) {
    next(err);
  }
};

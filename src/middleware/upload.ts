import fs = require('fs');
import os = require('os');
import path = require('path');
import crypto = require('crypto');
import multerModule = require('multer');
import cloudinaryModule = require('cloudinary'); // BARU
const multer: any = multerModule;
const cloudinary: any = cloudinaryModule.v2; // BARU

// BARU: Cloudinary aktif kalau 3 variabel env terisi.
// Kalau kosong, perilaku lama (simpan ke folder uploads/ atau /tmp di Vercel) tetap jalan.
const useCloud = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);
if (useCloud) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

const UPLOAD_ROOT = process.env.VERCEL
  ? path.join(os.tmpdir(), 'resik-uploads')
  : path.join(process.cwd(), 'uploads');

const MAX_SIZE = 2 * 1024 * 1024; // batas bawaan 2MB
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png' };

const httpError = (message, status) => Object.assign(new Error(message), { status });

const isValidMagicBytes = (buf: Buffer, mimetype: string) => {
  if (!buf || buf.length < 8) return false;
  if (mimetype === 'image/png') {
    return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimetype === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  return false;
};

// cek tanda tangan file (magic bytes), bukan cuma percaya pada mimetype dari klien
const isRealImage = (file) => {
  if (file.buffer) {
    return isValidMagicBytes(file.buffer, file.mimetype);
  }
  const fd = fs.openSync(file.path, 'r');
  const buf = Buffer.alloc(8);
  fs.readSync(fd, buf, 0, 8, 0);
  fs.closeSync(fd);
  return isValidMagicBytes(buf, file.mimetype);
};

const uploadBufferToCloudinary = (buffer: Buffer, folder: string): Promise<any> =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `resik/${folder}`, resource_type: 'image' },
      (err, result) => {
        if (err) return reject(err);
        resolve(result);
      }
    );
    stream.end(buffer);
  });

export const getStoredUploadPath = (folder: string, file?: any): string | null => {
  if (!file) return null;
  const candidate = file.path || file.filename;
  if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) {
    return candidate;
  }
  return file.filename ? `${folder}/${file.filename}` : null;
};

export const toUploadUrl = (value?: string | null): string | null => {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const embeddedUrl = value.match(/(https?:\/\/.+)$/i);
  if (embeddedUrl) return embeddedUrl[1];
  return `/uploads/${value.replace(/^\/+/, '')}`;
};

export const removeLocalUpload = (fileOrRelPath?: any) => {
  if (!fileOrRelPath) return;
  if (typeof fileOrRelPath === 'string') {
    if (/^https?:\/\//i.test(fileOrRelPath)) return;
    fs.unlink(path.join(UPLOAD_ROOT, fileOrRelPath), () => {});
    return;
  }
  if (fileOrRelPath.path && !/^https?:\/\//i.test(fileOrRelPath.path)) {
    fs.unlink(fileOrRelPath.path, () => {});
  }
};

// pemakaian:
//   uploadImage('foto-nasabah')                                      -> maks 2MB
//   uploadImage('bukti-timbangan', 'bukti', { maxSize: null })       -> tanpa batas ukuran
export const uploadImage = (folder, field = 'foto', { maxSize = MAX_SIZE } = {}) => {
  const storage = useCloud
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (req, file, cb) => {
          const dir = path.join(UPLOAD_ROOT, folder);
          fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir));
        },
        filename: (req, file, cb) =>
          cb(null, crypto.randomBytes(16).toString('hex') + EXT[file.mimetype]),
      });

  const upload = multer({
    storage,
    limits: maxSize ? { fileSize: maxSize, files: 1 } : { files: 1 },
    fileFilter: (req, file, cb) => {
      if (!EXT[file.mimetype]) {
        return cb(httpError('Foto harus berformat PNG, JPG, atau JPEG', 400));
      }
      cb(null, true);
    },
  }).single(field);

  return (req, res, next) => {
    upload(req, res, async (err) => { // UBAH: jadi async
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(httpError(`Ukuran foto maksimal ${Math.round(maxSize / 1024 / 1024)}MB`, 413));
        }
        return next(err.status ? err : httpError('Upload foto gagal', 400));
      }
      if (req.file && !isRealImage(req.file)) {
        removeLocalUpload(req.file);
        return next(httpError('File bukan gambar yang valid', 400));
      }

      // BARU: kirim ke Cloudinary, lalu ganti filename/path jadi URL
      if (useCloud && req.file) {
        try {
          const result = await uploadBufferToCloudinary(req.file.buffer, folder);
          req.file.filename = result.secure_url;
          req.file.path = result.secure_url;
          delete req.file.buffer;
        } catch (e) {
          return next(httpError('Upload foto gagal', 502));
        }
      }
      next();
    });
  };
};
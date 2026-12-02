import bcrypt = require('bcryptjs');
import jwtModule = require('jsonwebtoken');
const jwt: any = jwtModule;
import crypto = require('crypto');
import User = require('../models/userModel');
import PasswordReset = require('../models/passwordResetModel');
import __module1 = require('../services/mailer');
const { sendResetPasswordEmail } = __module1;
import __module2 = require('../utils/response');
const { success, fail } = __module2;

// dipakai supaya waktu respons sama, baik email terdaftar maupun tidak
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10);

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const publicUser = ({ id, nama, email, telepon, role, status, foto }) => ({
  id, nama, email, telepon, role, status, foto,
});

const signToken = (user, remember) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: remember ? '30d' : process.env.JWT_EXPIRES_IN || '1d',
  });

const cookieBase = {
  httpOnly: true,
  // Frontend admin di Vercel dan API berada pada domain berbeda.
  // SameSite=Lax tidak mengirim cookie pada fetch lintas site.
  sameSite: (process.env.NODE_ENV === 'production' || process.env.VERCEL) ? 'none' : 'lax',
  secure: process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
  path: '/',
};

export const login = async (req, res) => {
  const { email, password, remember } = req.body;

  const user = await User.findByEmail(email);
  const cocok = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);

  if (!user || !cocok) return fail(res, 'Email atau password salah', 401);
  if (user.role !== 'admin') return fail(res, 'Akun ini tidak punya akses ke panel admin', 403);
  if (user.status !== 'aktif') return fail(res, 'Akun dinonaktifkan', 403);

  await User.touchLastLogin(user.id);

  const token = signToken(user, remember);
  // "Ingat saya": cookie 30 hari, kalau tidak dicentang jadi cookie sesi
  res.cookie('token', token, {
    ...cookieBase,
    ...(remember && { maxAge: 30 * 24 * 60 * 60 * 1000 }),
  });

  return success(res, { token, user: publicUser(user) }, 'Login berhasil');
};

export const logout = (req, res) => {
  res.clearCookie('token', cookieBase);
  return success(res, null, 'Logout berhasil');
};

export const me = (req, res) => success(res, req.user);

export const forgotPassword = async (req, res) => {
  const { email } = req.body;
  const user = await User.findByEmail(email);

  // Admin dan nasabah aktif dapat meminta OTP reset password.
  if (user && user.status === 'aktif') {
    const otp = String(crypto.randomInt(100000, 1000000));

    await PasswordReset.invalidateForUser(user.id); // kode lama langsung hangus
    await PasswordReset.create(user.id, sha256(otp)); // yang disimpan hanya hash OTP

    // Tunggu pengiriman agar kegagalan SMTP tidak disamarkan sebagai sukses.
    await sendResetPasswordEmail(user.email, user.nama, otp);
  }

  // respons selalu sama supaya email yang terdaftar tidak bisa ditebak
  return success(res, null, 'Jika email terdaftar, kode verifikasi sudah dikirim.');
};

export const resetPassword = async (req, res) => {
  const { token, otp, password } = req.body;
  const resetValue = token || otp;

  const hashed = await bcrypt.hash(password, 10);
  const userId = await PasswordReset.consume(sha256(resetValue), hashed);

  if (!userId) {
    return fail(res, 'Tautan reset tidak valid atau sudah kedaluwarsa', 400);
  }

  return success(res, null, 'Password berhasil diubah. Silakan login dengan password baru.');
};

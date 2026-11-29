import bcrypt = require('bcryptjs');
import Admin = require('../models/adminModel');
import __module1 = require('../utils/response');
const { success, fail } = __module1;
import passwordValidation = require('../validators/passwordValidator');
const { passwordSchema } = passwordValidation;

// Ambil profil admin (sementara kita hardcode ID = 1 atau ambil dari token auth)
export const getProfile = async (req, res) => {
  const adminId = req.user?.id || 1; // Ganti dengan req.user.id jika pakai JWT middleware
  const admin = await Admin.getProfile(adminId);
  if (!admin) return fail(res, 'Profil tidak ditemukan', 404);
  return success(res, admin);
};

// Update informasi profil
export const updateProfile = async (req, res) => {
  const adminId = req.user?.id || 1;
  const { nama, email, telepon } = req.body;

  try {
    await Admin.updateProfile(adminId, { nama, email, telepon });
    const updated = await Admin.getProfile(adminId);
    return success(res, updated, 'Profil berhasil diperbarui');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return fail(res, 'Email sudah digunakan oleh akun lain', 409);
    }
    throw err;
  }
};

// Ubah password
export const updatePassword = async (req, res) => {
  const adminId = req.user?.id || 1;
  const { password_lama, password_baru } = req.body;

  const parsedPassword = passwordSchema.safeParse(password_baru);
  if (!parsedPassword.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsedPassword.error.issues) {
      if (!errors.password_baru) errors.password_baru = issue.message;
    }
    return fail(res, 'Password tidak memenuhi syarat', 422, errors);
  }

  const admin = await Admin.getProfile(adminId); // Catatan: pastikan query model mengambil field password untuk verifikasi
  // Lakukan validasi password lama dengan bcrypt jika diperlukan...

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(parsedPassword.data, salt);

  await Admin.updatePassword(adminId, hashedPassword);
  return success(res, null, 'Password berhasil diperbarui');
};
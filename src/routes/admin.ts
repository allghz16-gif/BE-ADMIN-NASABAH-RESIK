import express = require('express');
const router = express.Router();
import bcrypt = require('bcryptjs');
import db = require('../config/db');
import __module1 = require('../utils/response');
const { success, fail } = __module1;
import __module2 = require('../middleware/upload');
const { uploadImage } = __module2;
import __module3 = require('../middleware/auth');
const { verifyToken, onlyAdmin } = __module3;
import passwordValidation = require('../validators/passwordValidator');
const { passwordSchema } = passwordValidation;

router.use(verifyToken, onlyAdmin);

// GET Profile Admin
router.get('/profile', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT id, nama, email, telepon, foto, created_at FROM users WHERE id = ? AND role = ? LIMIT 1',
      [req.user.id, 'admin']
    );
    if (!rows[0]) return fail(res, 'Admin tidak ditemukan', 404);

    const admin = rows[0];
    const dataWithFoto = {
      ...admin,
      foto_url: admin.foto ? `/uploads/${admin.foto}` : null,
    };
    return success(res, dataWithFoto);
  } catch (err) {
    console.error(err);
    return fail(res, 'Terjadi kesalahan pada server', 500);
  }
});

// PUT Profile Admin
router.put('/profile', uploadImage('foto-admin'), async (req, res) => {
  try {
    const { nama, email, telepon, password_baru } = req.body;
    const foto = req.file ? `foto-admin/${req.file.filename}` : undefined;
    let passwordHash;

    if (password_baru !== undefined) {
      const parsedPassword = passwordSchema.safeParse(password_baru);
      if (!parsedPassword.success) {
        const errors: Record<string, string> = {};
        for (const issue of parsedPassword.error.issues) {
          if (!errors.password_baru) errors.password_baru = issue.message;
        }
        return fail(res, 'Password tidak memenuhi syarat', 422, errors);
      }
      passwordHash = await bcrypt.hash(parsedPassword.data, 10);
    }

    const [rows] = await db.query(
      'SELECT id, foto FROM users WHERE id = ? AND role = ? LIMIT 1',
      [req.user.id, 'admin']
    );
    if (!rows[0]) return fail(res, 'Admin tidak ditemukan', 404);
    const adminId = rows[0].id;

    // Ubah tabel dari 'admin' menjadi 'users'
    let query = 'UPDATE users SET nama = ?, email = ?, telepon = ?';
    let params = [nama, email, telepon];

    if (passwordHash) {
      query += ', password = ?';
      params.push(passwordHash);
    }
    if (foto) {
      query += ', foto = ?';
      params.push(foto);
    }

    query += ' WHERE id = ?';
    params.push(adminId);

    await db.query(query, params);

    // Ubah tabel dari 'admin' menjadi 'users'
    const [updatedRows] = await db.query('SELECT id, nama, email, telepon, foto, created_at FROM users WHERE id = ?', [adminId]);
    const updated = updatedRows[0];
    const resultData = {
      ...updated,
      foto_url: updated.foto ? `/uploads/${updated.foto}` : null,
    };

    return success(res, resultData, 'Profil berhasil diperbarui');
  } catch (err) {
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      return fail(res, 'Email sudah digunakan oleh akun lain', 409);
    }
    return fail(res, 'Gagal memperbarui profil', 500);
  }
});

export = router;
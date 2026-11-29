import __module1 = require('zod');
const { z } = __module1;
import passwordValidation = require('./passwordValidator');
const { passwordSchema } = passwordValidation;

const email = z.string().trim().toLowerCase().email('Format email tidak valid');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password wajib diisi'),
  remember: z.boolean().optional().default(false),
});

export const forgotSchema = z.object({ email });

export const resetSchema = z
  .object({
    token: z.string().min(1, 'Token tidak valid').max(200, 'Token tidak valid').optional(),
    otp: z.string().regex(/^\d{6}$/, 'Kode verifikasi harus 6 digit').optional(),
    password: passwordSchema,
    konfirmasi_password: z.string().optional(),
  })
  .refine((d) => Boolean(d.token || d.otp), {
    message: 'Token atau kode verifikasi wajib diisi',
    path: ['token'],
  })
  .refine((d) => !d.konfirmasi_password || d.password === d.konfirmasi_password, {
    message: 'Konfirmasi password tidak sama',
    path: ['konfirmasi_password'],
  });

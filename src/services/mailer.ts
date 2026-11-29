import nodemailerModule = require('nodemailer');
const nodemailer: any = nodemailerModule;

const configured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const transporter = configured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const sendResetPasswordEmail = async (to, nama, otp) => {
  if (!transporter) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMTP belum dikonfigurasi, email reset password tidak dapat dikirim');
    }
    // mode development tanpa SMTP: tampilkan kode agar alur lokal tetap bisa diuji.
    console.log(`\n[DEV] Kode reset password untuk ${to}: ${otp}\n`);
    return;
  }

  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject: 'Kode verifikasi reset password RESIK',
    text:
      `Halo ${nama},\n\n` +
      `Kami menerima permintaan untuk mengatur ulang password akun RESIK Anda. ` +
      `Kode verifikasi Anda: ${otp}. Kode ini berlaku selama 30 menit.\n\n` +
      `Jika Anda tidak merasa meminta ini, abaikan email ini. Password Anda tidak akan berubah.\n\nTim RESIK`,
    html:
      `<p>Halo ${escapeHtml(nama)},</p>` +
      `<p>Kami menerima permintaan untuk mengatur ulang password akun RESIK Anda.</p>` +
      `<p>Kode verifikasi Anda: <strong>${escapeHtml(otp)}</strong>. Kode ini berlaku selama 30 menit.</p>` +
      `<p>Jika Anda tidak merasa meminta ini, abaikan email ini. Password Anda tidak akan berubah.</p>` +
      `<p>Tim RESIK</p>`,
  });
};

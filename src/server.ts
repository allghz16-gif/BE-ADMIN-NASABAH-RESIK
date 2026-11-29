import dotenv = require('dotenv');

dotenv.config();

// Load .env before loading app/database/mailer modules, because they read
// environment variables during module initialization.
const app = require('./app') as typeof import('./app');
const pool = require('./config/db') as typeof import('./config/db');

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';

// Tangkap error tak tertangkap agar ketahuan penyebab crash-nya di terminal
process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('UNHANDLED REJECTION:', reason);
});

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET belum diisi di .env');
  process.exit(1);
}

(async () => {
  try {
    await pool.query('SELECT 1');
    console.log('Database terhubung');
    const server = app.listen(Number(PORT), HOST, () =>
      console.log(`Server jalan di http://${HOST}:${PORT}`)
    );
    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} sudah digunakan. Jalankan kembali npm run dev.`);
        process.exit(1);
      }
      console.error('Server gagal dijalankan:', err);
      process.exit(1);
    });
  } catch (err) {
    console.error('Gagal konek database:', err.message);
    process.exit(1);
  }
})();

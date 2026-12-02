import 'dotenv/config';
import mysqlModule = require('mysql2/promise');
const mysql: any = mysqlModule;

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined, // BARU
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 5,
  enableKeepAlive: true,
  connectTimeout: 10000,
  charset: 'utf8mb4',
  decimalNumbers: true, // kolom DECIMAL (saldo, berat) kebaca sebagai number, bukan string
});

export = pool;

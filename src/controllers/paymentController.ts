import crypto = require('crypto');
import type { NextFunction, Request, Response } from 'express';
import db = require('../config/db');
import midtransModule = require('midtrans-client');
import notifikasiModel = require('../models/notifikasiModel');

const midtrans: any = midtransModule as any;

const isProduction = process.env.MIDTRANS_IS_PRODUCTION === 'true';

const getSnap = () => new midtrans.Snap({
  isProduction,
  serverKey: process.env.MIDTRANS_SERVER_KEY || '',
  clientKey: process.env.MIDTRANS_CLIENT_KEY || '',
});

const getCoreApi = () => new midtrans.CoreApi({
  isProduction,
  serverKey: process.env.MIDTRANS_SERVER_KEY || '',
  clientKey: process.env.MIDTRANS_CLIENT_KEY || '',
});

const getIris = () => new midtrans.Iris({
  isProduction,
  serverKey: process.env.MIDTRANS_SERVER_KEY || '',
  clientKey: process.env.MIDTRANS_CLIENT_KEY || '',
});

const requireConfig = (res: Response): boolean => {
  if (!process.env.MIDTRANS_SERVER_KEY || !process.env.MIDTRANS_CLIENT_KEY) {
    res.status(503).json({ success: false, message: 'Konfigurasi Midtrans belum tersedia' });
    return false;
  }
  return true;
};

const nasabahForUser = async (userId: number) => {
  const [[nasabah]] = await db.query(
    'SELECT id, nama, email, telepon FROM nasabah WHERE user_id = ? LIMIT 1',
    [userId],
  );
  return nasabah as any;
};

const formatRupiah = (amount: number) => `Rp${Number(amount).toLocaleString('id-ID')}`;

const notifyTopupStatus = async (executor, nasabahId: number, orderId: string, amount: number, status: string) => {
  const failedStatuses: Record<string, string> = {
    expire: 'kedaluwarsa',
    cancel: 'dibatalkan',
    deny: 'ditolak',
    failure: 'gagal',
  };
  const failed = failedStatuses[status];
  await notifikasiModel.createForNasabah(executor, nasabahId, {
    tipe: failed ? 'error' : 'sukses',
    judul: failed ? 'Top up belum berhasil' : 'Top up berhasil',
    pesan: failed
      ? `Top up ${orderId} sebesar ${formatRupiah(amount)} ${failed}. Saldo tidak berubah.`
      : `Top up ${orderId} sebesar ${formatRupiah(amount)} berhasil masuk ke saldo.`,
    referensiTipe: 'topup',
  });
};

const notifyPayoutStatus = async (executor, payout, status: string) => {
  const failedStatuses = ['failed', 'rejected', 'denied', 'cancelled', 'canceled'];
  const failed = failedStatuses.includes(status);
  const statusText: Record<string, string> = {
    queued: 'menunggu diproses',
    processed: 'sedang diproses',
    completed: 'berhasil',
    success: 'berhasil',
    failed: 'gagal',
    rejected: 'ditolak',
    denied: 'ditolak',
    cancelled: 'dibatalkan',
    canceled: 'dibatalkan',
  };
  await notifikasiModel.createForNasabah(executor, payout.nasabah_id, {
    tipe: failed ? 'error' : ['completed', 'success'].includes(status) ? 'sukses' : 'peringatan',
    judul: failed ? 'Pencairan gagal' : 'Status pencairan diperbarui',
    pesan: failed
      ? `Pencairan ${formatRupiah(payout.amount)} ${statusText[status] || status}. Saldo telah dikembalikan.`
      : `Pencairan ${formatRupiah(payout.amount)} ${statusText[status] || status}.`,
    referensiTipe: 'payout',
    referensiId: payout.id,
  });
};

const makeOrderId = (nasabahId: number) =>
  `RESIK-TOPUP-${nasabahId}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

export const createSnapTopup = async (req: Request, res: Response, next: NextFunction) => {
  if (!requireConfig(res)) return;

  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount < 10000 || amount > 10000000) {
    return res.status(422).json({ success: false, message: 'Nominal top-up harus antara Rp10.000 dan Rp10.000.000' });
  }

  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });

    const orderId = makeOrderId(nasabah.id);
    const grossAmount = Math.round(amount);

    await db.query(
      `INSERT INTO midtrans_transactions
       (nasabah_id, order_id, transaction_type, gross_amount, status)
       VALUES (?, ?, 'topup', ?, 'pending')`,
      [nasabah.id, orderId, grossAmount],
    );

    const transaction = await getSnap().createTransaction({
      transaction_details: { order_id: orderId, gross_amount: grossAmount },
      customer_details: {
        first_name: nasabah.nama,
        email: nasabah.email || undefined,
        phone: nasabah.telepon,
      },
      item_details: [{
        id: 'TOPUP-SALDO',
        price: grossAmount,
        quantity: 1,
        name: 'Top Up Saldo RESIK',
      }],
    });

    return res.json({
      success: true,
      data: { order_id: orderId, token: transaction.token, redirect_url: transaction.redirect_url },
    });
  } catch (err) {
    next(err);
  }
};

export const createCoreTopup = async (req: Request, res: Response, next: NextFunction) => {
  if (!requireConfig(res)) return;

  const amount = Number(req.body.amount);
  const paymentType = String(req.body.payment_type || '').toLowerCase();
  if (!Number.isFinite(amount) || amount < 10000 || amount > 10000000) {
    return res.status(422).json({ success: false, message: 'Nominal top-up harus antara Rp10.000 dan Rp10.000.000' });
  }
  if (!['bank_transfer', 'qris', 'gopay'].includes(paymentType)) {
    return res.status(422).json({ success: false, message: 'Metode pembayaran tidak didukung' });
  }

  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });

    const orderId = makeOrderId(nasabah.id);
    const grossAmount = Math.round(amount);
    await db.query(
      `INSERT INTO midtrans_transactions
       (nasabah_id, order_id, transaction_type, gross_amount, status)
       VALUES (?, ?, 'topup', ?, 'pending')`,
      [nasabah.id, orderId, grossAmount],
    );

    const parameter: any = {
      payment_type: paymentType,
      transaction_details: { order_id: orderId, gross_amount: grossAmount },
      customer_details: {
        first_name: nasabah.nama,
        email: nasabah.email || undefined,
        phone: nasabah.telepon,
      },
    };

    if (paymentType === 'bank_transfer') {
      const bank = String(req.body.bank || '').toLowerCase();
      if (!['bca', 'bni', 'bri', 'permata'].includes(bank)) {
        return res.status(422).json({ success: false, message: 'Bank transfer harus bca, bni, bri, atau permata' });
      }
      parameter.bank_transfer = { bank };
    }
    if (paymentType === 'gopay') {
      parameter.gopay = { enable_callback: true };
    }
    if (paymentType === 'qris') {
      parameter.qris = { acquirer: 'gopay' };
    }

    const result = await getCoreApi().charge(parameter);
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const notification = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body: any = req.body;
    const signature = crypto
      .createHash('sha512')
      .update(`${body.order_id}${body.status_code}${body.gross_amount}${process.env.MIDTRANS_SERVER_KEY || ''}`)
      .digest('hex');

    if (!body.signature_key || signature !== body.signature_key) {
      return res.status(403).json({ success: false, message: 'Signature tidak valid' });
    }

    const [[payment]] = await db.query(
      'SELECT * FROM midtrans_transactions WHERE order_id = ? LIMIT 1',
      [body.order_id],
    );
    if (!payment) return res.status(404).json({ success: false, message: 'Transaksi tidak ditemukan' });

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[locked]] = await conn.query(
        'SELECT * FROM midtrans_transactions WHERE id = ? FOR UPDATE',
        [payment.id],
      );

      let status = 'pending';
      if (body.transaction_status === 'capture' || body.transaction_status === 'settlement') status = 'settlement';
      else if (body.transaction_status === 'pending') status = 'pending';
      else if (['expire', 'cancel', 'deny', 'failure'].includes(body.transaction_status)) status = body.transaction_status;

      if (body.fraud_status && body.fraud_status !== 'accept') {
        status = 'pending';
      }

      await conn.query(
        `UPDATE midtrans_transactions
         SET status = ?, midtrans_transaction_id = ?, payment_type = ?, fraud_status = ?, raw_notification = ?
         WHERE id = ?`,
        [status, body.transaction_id || null, body.payment_type || null, body.fraud_status || null, JSON.stringify(body), locked.id],
      );

      if (status === 'settlement' && locked.status !== 'settlement') {
        await conn.query(
          'UPDATE nasabah SET saldo = saldo + ? WHERE id = ?',
          [locked.gross_amount, locked.nasabah_id],
        );
        const [[nasabah]] = await conn.query(
          'SELECT saldo FROM nasabah WHERE id = ?',
          [locked.nasabah_id],
        );
        await conn.query(
          `INSERT INTO transaksi_saldo
           (nasabah_id, setoran_id, tipe, jumlah, poin, saldo_setelah, keterangan)
           VALUES (?, NULL, 'koreksi', ?, 0, ?, ?)`,
          [locked.nasabah_id, locked.gross_amount, nasabah.saldo, `Top up Midtrans ${body.order_id}`],
        );
      }

      const finalStatuses = ['settlement', 'expire', 'cancel', 'deny', 'failure'];
      const failedStatuses = ['expire', 'cancel', 'deny', 'failure'];
      const shouldNotify = status === 'settlement'
        ? locked.status !== 'settlement'
        : failedStatuses.includes(status) && locked.status === 'pending';
      if (locked.status !== status && finalStatuses.includes(status) && shouldNotify) {
        await notifyTopupStatus(conn, locked.nasabah_id, body.order_id, Number(locked.gross_amount), status);
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    return res.json({ success: true, message: 'Notifikasi diproses' });
  } catch (err) {
    next(err);
  }
};

export const checkStatus = async (req: Request, res: Response, next: NextFunction) => {
  if (!requireConfig(res)) return;

  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });

    const [rows]: any = await db.query(
      'SELECT * FROM midtrans_transactions WHERE order_id = ? AND nasabah_id = ? LIMIT 1',
      [req.params.orderId, nasabah.id],
    );
    if (!rows[0]) return res.status(404).json({ success: false, message: 'Transaksi tidak ditemukan' });

    const result: any = await getCoreApi().transaction.status(req.params.orderId);

    let status = 'pending';
    if (result.transaction_status === 'capture' || result.transaction_status === 'settlement') status = 'settlement';
    else if (result.transaction_status === 'pending') status = 'pending';
    else if (['expire', 'cancel', 'deny', 'failure'].includes(result.transaction_status)) status = result.transaction_status;

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[locked]] = await conn.query(
        'SELECT * FROM midtrans_transactions WHERE id = ? FOR UPDATE',
        [rows[0].id],
      );
      if (!locked) {
        await conn.rollback();
        return res.status(404).json({ success: false, message: 'Transaksi tidak ditemukan' });
      }
      if (status !== 'pending' && locked.status !== status) {
        await conn.query(
          'UPDATE midtrans_transactions SET status = ?, midtrans_transaction_id = ?, payment_type = ?, fraud_status = ?, raw_notification = ? WHERE id = ?',
          [status, result.transaction_id || null, result.payment_type || null, result.fraud_status || null, JSON.stringify(result), locked.id],
        );
        if (status === 'settlement' && locked.status !== 'settlement') {
          await conn.query(
            'UPDATE nasabah SET saldo = saldo + ? WHERE id = ?',
            [locked.gross_amount, locked.nasabah_id],
          );
          const [[nasabah]] = await conn.query(
            'SELECT saldo FROM nasabah WHERE id = ?',
            [locked.nasabah_id],
          );
          await conn.query(
            `INSERT INTO transaksi_saldo
             (nasabah_id, setoran_id, tipe, jumlah, poin, saldo_setelah, keterangan)
             VALUES (?, NULL, 'koreksi', ?, 0, ?, ?)`,
            [locked.nasabah_id, locked.gross_amount, nasabah.saldo, `Top up Midtrans ${locked.order_id}`],
          );
        }
        const finalStatuses = ['settlement', 'expire', 'cancel', 'deny', 'failure'];
        const failedStatuses = ['expire', 'cancel', 'deny', 'failure'];
        const shouldNotify = status === 'settlement'
          ? locked.status !== 'settlement'
          : failedStatuses.includes(status) && locked.status === 'pending';
        if (finalStatuses.includes(status) && shouldNotify) {
          await notifyTopupStatus(conn, locked.nasabah_id, locked.order_id, Number(locked.gross_amount), status);
        }
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const getPencairanMethods = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });
    const [rows] = await db.query(
      `SELECT id, metode, nama_pemilik, nomor_tujuan AS nomor_rekening,
              CASE WHEN utama = 1 THEN true ELSE false END AS utama
       FROM metode_pencairan WHERE nasabah_id = ? ORDER BY utama DESC, id ASC`,
      [nasabah.id],
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

export const addPencairanMethod = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });

    const metode = String(req.body.metode || '').trim();
    const namaPemilik = String(req.body.nama_pemilik || '').trim();
    const nomorTujuan = String(req.body.nomor_rekening || '').trim();
    if (!metode || !namaPemilik || !nomorTujuan) {
      return res.status(422).json({ success: false, message: 'Metode, nama pemilik, dan nomor tujuan wajib diisi' });
    }

    const [[count]] = await db.query(
      'SELECT COUNT(*) AS total FROM metode_pencairan WHERE nasabah_id = ?',
      [nasabah.id],
    );
    const utama = Number(count.total) === 0 ? 1 : 0;
    await db.query(
      `INSERT INTO metode_pencairan
       (nasabah_id, metode, nama_pemilik, nomor_tujuan, utama)
       VALUES (?, ?, ?, ?, ?)`,
      [nasabah.id, metode, namaPemilik, nomorTujuan, utama],
    );
    return res.status(201).json({ success: true, message: 'Metode pencairan ditambahkan' });
  } catch (err: any) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'Metode pencairan sudah ada' });
    }
    next(err);
  }
};

export const deletePencairanMethod = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });

    const methodId = Number(req.params.id);
    if (!Number.isSafeInteger(methodId) || methodId <= 0) {
      return res.status(422).json({ success: false, message: 'Metode pencairan tidak valid' });
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[method]] = await conn.query(
        'SELECT id, utama FROM metode_pencairan WHERE id = ? AND nasabah_id = ? FOR UPDATE',
        [methodId, nasabah.id],
      );
      if (!method) {
        await conn.rollback();
        return res.status(404).json({ success: false, message: 'Metode pencairan tidak ditemukan' });
      }

      await conn.query(
        'DELETE FROM metode_pencairan WHERE id = ? AND nasabah_id = ?',
        [methodId, nasabah.id],
      );

      if (Number(method.utama) === 1) {
        await conn.query('UPDATE metode_pencairan SET utama = 0 WHERE nasabah_id = ?', [nasabah.id]);
        const [[nextMethod]] = await conn.query(
          'SELECT id FROM metode_pencairan WHERE nasabah_id = ? ORDER BY id ASC LIMIT 1 FOR UPDATE',
          [nasabah.id],
        );
        if (nextMethod) {
          await conn.query(
            'UPDATE metode_pencairan SET utama = 1 WHERE id = ? AND nasabah_id = ?',
            [nextMethod.id, nasabah.id],
          );
        }
      }

      await conn.commit();
      return res.json({ success: true, message: 'Metode pencairan berhasil dihapus' });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    next(err);
  }
};

export const setPrimaryPencairanMethod = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });
    const methodId = Number(req.params.id);
    if (!Number.isInteger(methodId)) {
      return res.status(422).json({ success: false, message: 'Metode pencairan tidak valid' });
    }
    const [[method]] = await db.query(
      'SELECT id FROM metode_pencairan WHERE id = ? AND nasabah_id = ? LIMIT 1',
      [methodId, nasabah.id],
    );
    if (!method) return res.status(404).json({ success: false, message: 'Metode pencairan tidak ditemukan' });

    const conn = await db.getConnection();
    await conn.beginTransaction();
    try {
      await conn.query('UPDATE metode_pencairan SET utama = 0 WHERE nasabah_id = ?', [nasabah.id]);
      await conn.query('UPDATE metode_pencairan SET utama = 1 WHERE id = ? AND nasabah_id = ?', [methodId, nasabah.id]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return res.json({ success: true, message: 'Metode utama berhasil diubah' });
  } catch (err) {
    next(err);
  }
};

export const requestPencairan = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });

    const amount = Number(req.body.jumlah);
    const metode = String(req.body.metode || '').trim();
    const nomorTujuan = String(req.body.nomor_tujuan || '').trim();
    if (!Number.isFinite(amount) || amount < 50000) {
      return res.status(422).json({ success: false, message: 'Minimal penarikan adalah Rp50.000' });
    }
    if (!metode || !nomorTujuan) {
      return res.status(422).json({ success: false, message: 'Metode dan nomor tujuan wajib diisi' });
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[account]] = await conn.query(
        'SELECT id, saldo FROM nasabah WHERE id = ? FOR UPDATE',
        [nasabah.id],
      );
      const totalDebit = amount + 1000;
      if (Number(account.saldo) < totalDebit) {
        await conn.rollback();
        return res.status(422).json({ success: false, message: 'Saldo tidak cukup' });
      }
      await conn.query('UPDATE nasabah SET saldo = saldo - ? WHERE id = ?', [totalDebit, nasabah.id]);
      const [[nasabahAfter]] = await conn.query('SELECT saldo FROM nasabah WHERE id = ?', [nasabah.id]);
      const [[method]] = await conn.query(
        'SELECT id FROM metode_pencairan WHERE nasabah_id = ? AND metode = ? AND nomor_tujuan = ? LIMIT 1',
        [nasabah.id, metode, nomorTujuan],
      );
      const [request] = await conn.query(
        `INSERT INTO permintaan_pencairan
         (nasabah_id, metode_pencairan_id, jumlah, metode, nomor_tujuan, status)
         VALUES (?, ?, ?, ?, ?, 'berhasil')`,
        [nasabah.id, method?.id || null, amount, metode, nomorTujuan],
      );
      await conn.query(
        `INSERT INTO transaksi_saldo
         (nasabah_id, setoran_id, tipe, jumlah, poin, saldo_setelah, keterangan)
         VALUES (?, NULL, 'penarikan', ?, 0, ?, ?)`,
        [nasabah.id, totalDebit, nasabahAfter.saldo, `Permintaan penarikan ${metode}`],
      );
      await conn.query(
        `UPDATE permintaan_pencairan
            SET keterangan = 'Pencairan otomatis berhasil', processed_at = CURRENT_TIMESTAMP
          WHERE id = ?`,
        [request.insertId],
      );
      const kode = `PNC-${String(request.insertId).padStart(4, '0')}`;
      const nominal = `Rp${amount.toLocaleString('id-ID')}`;
      await notifikasiModel.createForUser(conn, (req as any).user.id, {
        tipe: 'sukses',
        judul: 'Penarikan berhasil',
        pesan: `Penarikan ${kode} sebesar ${nominal} berhasil diproses otomatis melalui ${metode}.`,
        referensiTipe: 'pencairan',
        referensiId: request.insertId,
      });
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return res.status(201).json({
      success: true,
      message: 'Permintaan penarikan diterima',
      data: { jumlah: amount, metode, nomor_tujuan: nomorTujuan },
    });
  } catch (err) {
    next(err);
  }
};

export const getPencairanHistory = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nasabah = await nasabahForUser((req as any).user.id);
    if (!nasabah) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });
    const [rows] = await db.query(
      `SELECT id, jumlah, metode, nomor_tujuan, status, created_at
       FROM permintaan_pencairan WHERE nasabah_id = ? ORDER BY created_at DESC`,
      [nasabah.id],
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

export const checkPayoutStatus = async (req: Request, res: Response, next: NextFunction) => {
  if (!requireConfig(res)) return;
  try {
    const [[payout]] = await db.query(
      'SELECT * FROM midtrans_payouts WHERE payout_id = ? LIMIT 1',
      [req.params.payoutId],
    );
    if (!payout) return res.status(404).json({ success: false, message: 'Payout tidak ditemukan' });

    const result: any = await getIris().getPayoutDetails(req.params.payoutId);
    const status = String(result.status || payout.status).toLowerCase();
    const conn = await db.getConnection();
    const failedStatuses = ['failed', 'rejected', 'denied', 'cancelled', 'canceled'];
    try {
      await conn.beginTransaction();
      const [[locked]] = await conn.query(
        'SELECT * FROM midtrans_payouts WHERE id = ? FOR UPDATE',
        [payout.id],
      );
      if (!locked) {
        await conn.rollback();
        return res.status(404).json({ success: false, message: 'Payout tidak ditemukan' });
      }

      const previousStatus = String(locked.status).toLowerCase();
      const alreadyFailed = failedStatuses.includes(previousStatus);
      await conn.query(
        'UPDATE midtrans_payouts SET status = ?, raw_response = ? WHERE id = ?',
        [status, JSON.stringify(result), locked.id],
      );
      if (previousStatus !== status) {
        if (failedStatuses.includes(status) && !alreadyFailed) {
          await conn.query('UPDATE nasabah SET saldo = saldo + ? WHERE id = ?', [locked.amount, locked.nasabah_id]);
          const [[nasabah]] = await conn.query('SELECT saldo FROM nasabah WHERE id = ?', [locked.nasabah_id]);
          await conn.query(
            `INSERT INTO transaksi_saldo
             (nasabah_id, setoran_id, tipe, jumlah, poin, saldo_setelah, keterangan)
             VALUES (?, NULL, 'koreksi', ?, 0, ?, ?)`,
            [locked.nasabah_id, locked.amount, nasabah.saldo, `Refund payout gagal ${locked.payout_id}`],
          );
        }
        if (!(failedStatuses.includes(status) && alreadyFailed)) {
          await notifyPayoutStatus(conn, locked, status);
        }
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const createPayout = async (req: Request, res: Response, next: NextFunction) => {
  if (!requireConfig(res)) return;

  const nasabahId = Number(req.params.nasabahId);
  const amount = Number(req.body.amount);
  if (!Number.isInteger(nasabahId) || !Number.isFinite(amount) || amount < 10000) {
    return res.status(422).json({ success: false, message: 'Nasabah dan nominal payout tidak valid' });
  }

  try {
    const payoutId = `RESIK-PAYOUT-${nasabahId}-${Date.now()}`;
    const [[nasabahBefore]] = await db.query(
      'SELECT id, nama, email, saldo FROM nasabah WHERE id = ? LIMIT 1',
      [nasabahId],
    );
    if (!nasabahBefore) return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan' });
    if (Number(nasabahBefore.saldo) < amount) {
      return res.status(422).json({ success: false, message: 'Saldo nasabah tidak cukup' });
    }

    const beneficiaryName = req.body.beneficiary_name || nasabahBefore.nama;
    const beneficiaryAccount = String(req.body.beneficiary_account || '').trim();
    const beneficiaryBank = String(req.body.beneficiary_bank || '').toLowerCase();
    const beneficiaryEmail = req.body.beneficiary_email || nasabahBefore.email || null;

    if (!beneficiaryAccount || !beneficiaryBank) {
      return res.status(422).json({ success: false, message: 'Nomor rekening dan bank tujuan wajib diisi' });
    }

    const payout = await getIris().createPayout({
      payouts: [{
        payout_id: payoutId,
        beneficiary_name: beneficiaryName,
        beneficiary_account: beneficiaryAccount,
        beneficiary_bank: beneficiaryBank,
        beneficiary_email: beneficiaryEmail,
        amount,
        notes: 'Pencairan saldo RESIK',
      }],
    });

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[locked]] = await conn.query(
        'SELECT id, saldo FROM nasabah WHERE id = ? FOR UPDATE',
        [nasabahId],
      );
      if (!locked || Number(locked.saldo) < amount) {
        await conn.rollback();
        return res.status(422).json({ success: false, message: 'Saldo nasabah tidak cukup' });
      }

      await conn.query(
        'UPDATE nasabah SET saldo = saldo - ? WHERE id = ?',
        [amount, nasabahId],
      );
      const [[nasabahAfter]] = await conn.query(
        'SELECT saldo FROM nasabah WHERE id = ?',
        [nasabahId],
      );
      await conn.query(
        `INSERT INTO transaksi_saldo
         (nasabah_id, setoran_id, tipe, jumlah, poin, saldo_setelah, keterangan)
         VALUES (?, NULL, 'penarikan', ?, 0, ?, ?)`,
        [nasabahId, amount, nasabahAfter.saldo, `Payout Midtrans ${payoutId}`],
      );
      const [payoutRow] = await conn.query(
        `INSERT INTO midtrans_payouts
         (nasabah_id, payout_id, amount, beneficiary_name, beneficiary_account, beneficiary_bank, beneficiary_email, status, raw_response)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [nasabahId, payoutId, amount, beneficiaryName, beneficiaryAccount, beneficiaryBank, beneficiaryEmail, JSON.stringify(payout)],
      );
      await notifikasiModel.createForNasabah(conn, nasabahId, {
        tipe: 'peringatan',
        judul: 'Pencairan sedang diproses',
        pesan: `Pencairan ${formatRupiah(amount)} ke ${beneficiaryBank.toUpperCase()} sedang diproses.`,
        referensiTipe: 'payout',
        referensiId: payoutRow.insertId,
      });
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    return res.status(201).json({ success: true, data: payout });
  } catch (err) {
    next(err);
  }
};

import express = require('express');
const router = express.Router();
import pool = require('../config/db');
import authNasabah = require('../middleware/authNasabah');
import __module2 = require('../services/chatbotKnowledge');
const { KNOWLEDGE_BASE } = __module2;

const rp = (n) => 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');

function getDataIntent(message) {
  const question = String(message).toLocaleLowerCase('id-ID').replace(/[?!.,]/g, ' ');
  if (/\b(tarik|penarikan|pencairan)\b/.test(question) && /\b(saldo|berapa|terakhir|tadi|riwayat)\b/.test(question)) {
    return 'penarikan_terakhir';
  }
  if (/\b(titik setor|tempat setor|lokasi setor|drop point)\b/.test(question)) return 'titik_setor';
  if (/\b(harga|tarif|per kg|per kilo)\b/.test(question)) return 'harga';
  if (/\b(setoran|setor|penyetoran)\b/.test(question)) return 'setoran';
  if (/\b(saldo|tabungan)\b/.test(question)) return 'saldo';
  if (/\b(transaksi)\b/.test(question) && /\b(hari ini|sekarang|today)\b/.test(question)) {
    return 'transaksi_hari_ini';
  }
  return null;
}

function answerKnowledgeQuestion(message) {
  const question = String(message).toLocaleLowerCase('id-ID').replace(/[?!.,]/g, ' ');

  if (
    /\b(cara|bagaimana|gimana|prosedur|langkah)\b/.test(question) &&
    /\b(setor|menyetor|penyetoran)\b/.test(question)
  ) {
    return 'Pisahkan dan bersihkan sampah berdasarkan jenisnya. Buka menu Setor, pilih jenis sampah, ' +
      'masukkan berat sesuai timbangan, lalu unggah foto bukti timbangan. Setelah dikirim, setoran ' +
      'akan berstatus verifikasi. Pengelola akan memeriksanya; setoran yang berhasil menambah saldo, ' +
      'sedangkan setoran yang ditolak akan disertai alasan.';
  }

  if (/\b(e[\s-]*wallet|wallet|gopay|dana|ovo|shopeepay)\b/.test(question) &&
      /\b(tersedia|ada|pilihan|bisa)\b/.test(question)) {
    return 'E-Wallet yang tersedia: GoPay, DANA, OVO, dan ShopeePay. Pilih salah satu di menu Tukar.';
  }

  if (
    /\b(cara|bagaimana|gimana|prosedur|langkah|proses)\b/.test(question) &&
    /\b(tarik|penarikan|mencairkan|pencairan|tukar)\b/.test(question)
  ) {
    return 'Buka menu Tukar, pilih E-Wallet atau Transfer Bank, lalu masukkan nomor tujuan dan nominal. ' +
      'Minimal penarikan Rp50.000. Biaya layanan Rp1.000 dipotong di luar nominal, jadi saldo harus ' +
      'cukup untuk nominal penarikan ditambah biaya. Setelah diajukan, penarikan langsung berstatus berhasil.';
  }

  if (
    /\b(jadwal|kapan)\b/.test(question) &&
    /\b(setor|setoran|penyetoran|sampah|penimbangan|penjemputan)\b/.test(question)
  ) {
    return 'Jadwal kegiatan setoran atau penjemputan belum tercantum dalam sistem. ' +
      'Silakan tanyakan langsung kepada pengelola bank sampah RESIK agar tidak terjadi kesalahpahaman.';
  }

  if (
    /\b(botol|plastik)\b/.test(question) &&
    /\b(jenis|masuk|dimasukkan|pilah|memilah|kode)\b/.test(question)
  ) {
    return 'Jenis botol plastik dilihat dari simbol daur ulangnya: ' +
      'botol air mineral yang jernih biasanya PET (kode 1), sedangkan botol deterjen atau susu yang lebih tebal biasanya HDPE (kode 2). ' +
      'Untuk PET, lepaskan tutup dan label, lalu bilas; untuk HDPE, bersihkan dari sisa isinya.';
  }

  return null;
}

async function answerDataQuestion(message, nasabahId) {
  const intent = getDataIntent(message);
  if (!intent) return null;

  if (intent === 'saldo') {
    const [[nasabah]] = await pool.query(
      'SELECT saldo FROM nasabah WHERE id = ?',
      [nasabahId]
    );
    return `Saldo Anda saat ini ${rp(nasabah.saldo)}.`;
  }

  if (intent === 'penarikan_terakhir') {
    const [[withdrawal]] = await pool.query(
      `SELECT jumlah, metode, nomor_tujuan, status, created_at
         FROM permintaan_pencairan
        WHERE nasabah_id = ?
        ORDER BY created_at DESC LIMIT 1`,
      [nasabahId]
    );
    if (!withdrawal) return 'Belum ada riwayat penarikan saldo.';
    const status = String(withdrawal.status) === 'berhasil' ? 'berhasil' : String(withdrawal.status);
    return `Penarikan terakhir Anda sebesar ${rp(withdrawal.jumlah)} melalui ${withdrawal.metode} ` +
      `ke ${withdrawal.nomor_tujuan} berstatus ${status}.`;
  }

  if (intent === 'titik_setor') {
    const [points] = await pool.query(
      `SELECT nama, alamat FROM titik_setor WHERE aktif = 1 ORDER BY nama`
    );
    if (!points.length) return 'Belum ada titik setor aktif yang terdaftar.';
    return `Titik setor aktif:\n${points.map((point) => `- ${point.nama}: ${point.alamat}`).join('\n')}`;
  }

  if (intent === 'setoran') {
    const [[summary]] = await pool.query(
      `SELECT COUNT(*) AS total,
              SUM(status = 'berhasil') AS berhasil,
              COALESCE(SUM(CASE WHEN status = 'berhasil' THEN total_berat ELSE 0 END), 0) AS total_berat,
              COALESCE(SUM(CASE WHEN status = 'berhasil' THEN total_nilai ELSE 0 END), 0) AS total_nilai,
              SUM(status = 'verifikasi') AS menunggu,
              SUM(status = 'ditolak') AS ditolak
         FROM setoran
        WHERE nasabah_id = ?`,
      [nasabahId]
    );
    return `Data setoran Anda: ${Number(summary.total)} setoran tercatat; ` +
      `${Number(summary.berhasil)} berhasil dengan total ${Number(summary.total_berat)} kg ` +
      `senilai ${rp(summary.total_nilai)}, ${Number(summary.menunggu)} menunggu verifikasi, ` +
      `dan ${Number(summary.ditolak)} ditolak.`;
  }

  if (intent === 'transaksi_hari_ini') {
    const [[summary]] = await pool.query(
      `SELECT COUNT(*) AS total,
              SUM(status = 'berhasil') AS berhasil,
              SUM(status = 'verifikasi') AS menunggu,
              SUM(status = 'ditolak') AS ditolak
         FROM setoran
        WHERE nasabah_id = ?
          AND created_at >= CURRENT_DATE
          AND created_at < CURRENT_DATE + INTERVAL 1 DAY`,
      [nasabahId]
    );
    return `Hari ini Anda tercatat memiliki ${Number(summary.total)} setoran: ` +
      `${Number(summary.berhasil)} berhasil, ${Number(summary.menunggu)} menunggu verifikasi, ` +
      `dan ${Number(summary.ditolak)} ditolak.`;
  }

  const [prices] = await pool.query(
    'SELECT nama, harga_per_kg FROM jenis_sampah WHERE aktif = 1 ORDER BY nama'
  );
  if (!prices.length) return 'Data harga sampah aktif belum tersedia.';
  return `Harga sampah yang berlaku:\n${prices
    .map((item) => `- ${item.nama}: ${rp(item.harga_per_kg)}/kg`)
    .join('\n')}`;
}

async function buildNasabahContext(userId) {
  const [[nasabah]] = await pool.query(
    'SELECT id, nama, saldo, poin, tier FROM nasabah WHERE user_id = ?',
    [userId]
  );
  if (!nasabah) return null;
  const nasabahId = nasabah.id;

  const [[total]] = await pool.query(
    `SELECT COALESCE(SUM(total_berat), 0) AS total_kg,
            COUNT(*) AS jumlah
       FROM setoran WHERE nasabah_id = ? AND status = 'berhasil'`,
    [nasabahId]
  );
  const [pending] = await pool.query(
    `SELECT COUNT(*) AS n FROM setoran WHERE nasabah_id = ? AND status = 'verifikasi'`,
    [nasabahId]
  );
  const [riwayat] = await pool.query(
    `SELECT id, status, total_berat, total_nilai, alasan_tolak, created_at
       FROM setoran WHERE nasabah_id = ?
       ORDER BY created_at DESC LIMIT 5`,
    [nasabahId]
  );
  const [harga] = await pool.query('SELECT * FROM jenis_sampah');

  const riwayatText = riwayat.length
    ? riwayat.map((r) =>
        `- #${r.id} | ${r.status} | ${Number(r.total_berat)} kg | ${rp(r.total_nilai)} | ` +
        `${new Date(r.created_at).toLocaleDateString('id-ID')}` +
        (r.alasan_tolak ? ` | alasan ditolak: ${r.alasan_tolak}` : '')
      ).join('\n')
    : '- (belum ada setoran)';

  return {
    nasabahId,
    text: `
[DATA NASABAH - dari database, selalu benar]
Nama: ${nasabah.nama}
Tier: ${nasabah.tier}
Saldo saat ini: ${rp(nasabah.saldo)}
Poin: ${nasabah.poin}
Total sampah yang sudah diverifikasi: ${Number(total.total_kg)} kg dalam ${total.jumlah} setoran
Setoran menunggu verifikasi: ${pending[0].n}

5 setoran terakhir:
${riwayatText}

Daftar jenis sampah & harga:
${harga.map((j) => `- ${JSON.stringify(j)}`).join('\n')}
`,
  };
}

router.post('/', authNasabah, async (req, res) => {
  try {
    const { message, history } = req.body;
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Pesan kosong.' });
    }

    const nasabahContext = await buildNasabahContext(req.user.id);
    if (!nasabahContext) {
      return res.status(404).json({ success: false, message: 'Nasabah tidak ditemukan.' });
    }

    const knowledgeAnswer = answerKnowledgeQuestion(message);
    if (knowledgeAnswer) return res.json({ success: true, reply: knowledgeAnswer });

    const dataAnswer = await answerDataQuestion(message, nasabahContext.nasabahId);
    if (dataAnswer) return res.json({ success: true, reply: dataAnswer });

    const systemInstruction = `
Kamu adalah Asisten DaurUang, chatbot aplikasi bank sampah RESIK.
Jawab dalam bahasa Indonesia yang ramah, singkat, dan jelas.

ATURAN:
1. Untuk saldo, poin, riwayat, dan harga, pakai HANYA angka dari [DATA NASABAH]. Jangan mengarang.
2. Untuk jadwal, cara setor, cara tarik saldo, dan panduan memilah, pakai HANYA [PENGETAHUAN RESIK].
3. Kalau informasinya tidak ada, bilang belum tahu dan arahkan ke pengelola bank sampah. Jangan menebak.
4. Hanya layani topik bank sampah RESIK. Untuk topik lain, tolak sopan dalam 1 kalimat lalu tawarkan bantuan seputar bank sampah.
5. Kamu hanya membaca data, tidak bisa mengubah saldo atau mencatat setoran.

${KNOWLEDGE_BASE}

${nasabahContext.text}
`;

    const past = (Array.isArray(history) ? history : [])
      .slice(-10)
      .filter((h) => h && h.text && (h.role === 'user' || h.role === 'model'))
      .map((h) => ({ role: h.role, parts: [{ text: String(h.text).slice(0, 1000) }] }));

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        success: false,
        message: 'Layanan chatbot belum dikonfigurasi.',
      });
    }

    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [...past, { role: 'user', parts: [{ text: String(message).slice(0, 1000) }] }],
          generationConfig: { temperature: 0.3, thinkingConfig: { thinkingBudget: 0 } },
        }),
      }
    );

    if (!geminiResponse.ok) {
      const body = await geminiResponse.text();
      const apiError: any = new Error(`Gemini API gagal: ${geminiResponse.status}`);
      apiError.status = geminiResponse.status;
      apiError.responseBody = body;
      throw apiError;
    }

    const result: any = await geminiResponse.json();
    const reply = result?.candidates?.[0]?.content?.parts
      ?.map((part: any) => part?.text || '')
      .join('')
      .trim();

    if (!reply) {
      throw new Error('Gemini API tidak mengembalikan teks jawaban.');
    }

    res.json({ success: true, reply });
  } catch (error) {
    console.error('Error chatbot:', error);
    const busy = error.status === 429 || error.status === 503;
    res.status(busy ? 503 : 500).json({
      success: false,
      message: busy
        ? 'Asisten sedang sibuk, coba lagi sebentar.'
        : 'Asisten tidak dapat menjawab saat ini.',
    });
  }
});

export = router;

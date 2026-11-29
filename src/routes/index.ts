import express = require('express');
import nasabahAuth from './nasabahAuth';
import appRoutes from './app';
import authRoutes from './auth';
import chatbotRoutes from './chatbot';
import adminRoutes from './admin';
import jenisSampahRoutes from './jenisSampah';
import nasabahRoutes from './nasabah';
import setoranRoutes from './setoran';
import dashboardRoutes from './dashboard';
import aktivitasRoutes from './aktivitas';
import paymentRoutes from './payment';
import notifikasiRoutes from './notifikasi';
import titikSetorRoutes = require('./titikSetor');
import laporanRoutes = require('./laporan');

const router = express.Router();

router.get('/health', (req, res) => res.json({ success: true, message: 'OK' }));
router.use('/payment', paymentRoutes);

// nasabah (Flutter) dan login: harus sebelum /auth
router.use('/auth/nasabah', nasabahAuth);
router.use('/app', appRoutes);
router.use('/auth', authRoutes);

// AI Chatbot
router.use('/app/chatbot', chatbotRoutes);

// admin
router.use('/admin', adminRoutes);
router.use('/jenis-sampah', jenisSampahRoutes);
router.use('/nasabah', nasabahRoutes);
router.use('/setoran', setoranRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/aktivitas', aktivitasRoutes);
router.use('/notifikasi', notifikasiRoutes);
router.use('/titik-setor', titikSetorRoutes);
router.use('/laporan', laporanRoutes);

export = router;
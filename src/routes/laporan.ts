import express = require('express');
import { verifyToken, onlyAdmin } from '../middleware/auth';
import * as controller from '../controllers/laporanController';

const router = express.Router();

router.use(verifyToken, onlyAdmin);
router.get('/', controller.list);
router.get('/export', controller.exportAll);

export = router;
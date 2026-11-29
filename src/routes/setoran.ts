import expressModule = require('express');
const express: any = expressModule;
const router = express.Router();
import __module1 = require('../middleware/auth');
const { verifyToken, onlyAdmin } = __module1;
import __module2 = require('../middleware/upload');
const { uploadImage } = __module2;
import c = require('../controllers/setoranController');

router.use(verifyToken, onlyAdmin);
router.get('/', c.list);
router.post('/', uploadImage('bukti-timbangan', 'bukti', { maxSize: null }), c.create); // tanpa batas ukuran
router.get('/:id', c.detail);
router.patch('/:id/setujui', c.approve);
router.patch('/:id/tolak', c.reject);

export = router;
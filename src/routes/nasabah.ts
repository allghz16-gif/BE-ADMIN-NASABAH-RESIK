import express = require('express');
const router = express.Router();
import validate = require('../middleware/validate');
import __module1 = require('../middleware/auth');
const { verifyToken, onlyAdmin } = __module1;
import __module2 = require('../middleware/upload');
const { uploadImage } = __module2;
import __module3 = require('../validators/nasabahValidator');
const {
  createNasabahSchema,
  updateNasabahSchema,
  statusSchema,
  listQuerySchema,
} = __module3;
import nasabah = require('../controllers/nasabahController');

// semua jalur di bawah ini wajib login sebagai admin
router.use(verifyToken, onlyAdmin);

router.get('/', validate(listQuerySchema, 'query'), nasabah.list);
router.get('/stats', nasabah.stats); // harus di atas '/:id'
router.post('/', uploadImage('foto-nasabah'), validate(createNasabahSchema), nasabah.create);
router.get('/:id', nasabah.detail);
router.put('/:id', uploadImage('foto-nasabah'), validate(updateNasabahSchema), nasabah.update);
router.patch('/:id/status', validate(statusSchema), nasabah.updateStatus);

export = router;
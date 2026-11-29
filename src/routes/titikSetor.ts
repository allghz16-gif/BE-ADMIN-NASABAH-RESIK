import express = require('express');
const router = express.Router();
import auth = require('../middleware/auth');
import titikSetor = require('../controllers/titikSetorController');

router.use(auth.verifyToken, auth.onlyAdmin);
router.get('/', titikSetor.list);
router.post('/', titikSetor.create);
router.put('/:id', titikSetor.update);
router.patch('/:id/status', titikSetor.updateStatus);

export = router;

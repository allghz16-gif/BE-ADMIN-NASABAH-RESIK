import JenisSampah = require('../models/jenisSampahModel');
import __module1 = require('../utils/response');
const { success } = __module1;

export const list = async (req, res) => success(res, await JenisSampah.listAktif());
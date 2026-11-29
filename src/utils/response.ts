export const success = (res, data = null, message = 'Berhasil', status = 200) =>
  res.status(status).json({ success: true, message, data });

export const fail = (res, message = 'Terjadi kesalahan', status = 400, errors = null) =>
  res.status(status).json({ success: false, message, ...(errors && { errors }) });
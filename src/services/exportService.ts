const escapeCell = (value: unknown) => {
  let text = value === null || value === undefined ? '' : String(value);

  // Prevent spreadsheet applications from evaluating exported values as formulas.
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const COLUMNS: Array<[string, string]> = [
  ['kode', 'Kode Setoran'],
  ['created_at', 'Tanggal'],
  ['nasabah_kode', 'Kode Nasabah'],
  ['nasabah', 'Nama Nasabah'],
  ['jenis', 'Jenis Sampah'],
  ['total_berat', 'Total Berat (kg)'],
  ['total_nilai', 'Total Nilai (Rp)'],
  ['total_poin', 'Total Poin'],
  ['status', 'Status'],
];

export const laporanToCsv = (rows: Array<Record<string, unknown>>) => {
  const header = COLUMNS.map(([, label]) => escapeCell(label)).join(',');
  const data = rows.map((row) =>
    COLUMNS.map(([key]) => escapeCell(row[key])).join(',')
  );
  return [header, ...data].join('\r\n');
};
import * as XLSX from 'xlsx';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatExcelDateCode(serial: number): string {
  const d = XLSX.SSF.parse_date_code(serial);
  if (!d) return String(serial);
  return `${d.y}.${pad2(d.m)}.${pad2(d.d)} ${pad2(d.H)}:${pad2(d.M)}:${pad2(d.S)}`;
}

function isLikelyDateFormatted(w: string | undefined): boolean {
  if (!w) return false;
  const trimmed = w.trim();
  return /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}(\s+\d{1,2}:\d{2}(:\d{2})?)?$/.test(trimmed);
}

function cellToString(
  cell: XLSX.CellObject | undefined,
  isTimeColumn: boolean
): string {
  if (!cell || cell.v === undefined || cell.v === null) return '';

  // Preserve formatted text when it already looks like an MT5/ISO full-year timestamp
  if (
    typeof cell.w === 'string' &&
    /^\d{4}[.\-/]\d{2}[.\-/]\d{2}/.test(cell.w.trim())
  ) {
    return cell.w.trim();
  }

  if (cell.t === 'd' && cell.v instanceof Date) {
    const dt = cell.v;
    return `${dt.getFullYear()}.${pad2(dt.getMonth() + 1)}.${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`;
  }

  if (cell.t === 'n' && typeof cell.v === 'number') {
    const fmt = typeof cell.z === 'string' ? cell.z : '';
    const validExcelSerialRange = cell.v >= 20000 && cell.v <= 90000;
    if (
      (fmt && XLSX.SSF.is_date(fmt)) ||
      (validExcelSerialRange && (isTimeColumn || isLikelyDateFormatted(cell.w)))
    ) {
      return formatExcelDateCode(cell.v);
    }
    return String(cell.v);
  }

  if (typeof cell.w === 'string' && cell.t === 's') {
    return cell.w;
  }

  return String(cell.v);
}

function isTimeHeaderName(header: string): boolean {
  const h = header.trim().toLowerCase();
  return (
    h === 'time' ||
    h === 'date' ||
    h === 'open time' ||
    h === 'close time' ||
    h === 'executed_at' ||
    h === 'executed at' ||
    h === 'timestamp'
  );
}

function sheetToMt5Csv(sheet: XLSX.WorkSheet): string {
  const ref = sheet['!ref'];
  if (!ref) return '';
  const range = XLSX.utils.decode_range(ref);
  const lines: string[] = [];
  let timeColumns = new Set<number>();

  for (let r = range.s.r; r <= range.e.r; r++) {
    const rawRowVals: string[] = [];
    let hasNonEmpty = false;

    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const val = cellToString(sheet[addr], timeColumns.has(c)).trim();
      if (val !== '') hasNonEmpty = true;
      rawRowVals.push(val);
    }

    if (!hasNonEmpty) continue;

    // Detect MT5 / CSV header rows so subsequent rows know which columns are Time columns
    const lowerSet = new Set(rawRowVals.map((v) => v.toLowerCase()));
    if (
      (lowerSet.has('symbol') && (lowerSet.has('position') || lowerSet.has('deal') || lowerSet.has('side'))) ||
      rawRowVals.some((v) => isTimeHeaderName(v))
    ) {
      const nextTimeCols = new Set<number>();
      rawRowVals.forEach((v, idx) => {
        if (isTimeHeaderName(v)) nextTimeCols.add(range.s.c + idx);
      });
      if (nextTimeCols.size > 0) {
        timeColumns = nextTimeCols;
      }
    }

    const rowCells = rawRowVals.map((v) => escapeCsvCell(v));
    while (rowCells.length > 0 && rowCells[rowCells.length - 1] === '') {
      rowCells.pop();
    }
    lines.push(rowCells.join(','));
  }

  return lines.join('\n');
}

export function convertExcelBufferToCsv(buffer: ArrayBuffer): {
  csvText: string;
  sheetName: string;
} {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellNF: true,
    cellDates: false,
  });

  if (workbook.SheetNames.length === 0) {
    throw new Error('The Excel workbook contains no sheets.');
  }

  let bestName = workbook.SheetNames[0];
  let bestCsv = '';

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const csv = sheetToMt5Csv(sheet);
    const lower = csv.toLowerCase();
    if (
      (lower.includes('position') && lower.includes('symbol') && lower.includes('profit')) ||
      (lower.includes('deals') && lower.includes('direction')) ||
      lower.includes('trade history report')
    ) {
      bestName = name;
      bestCsv = csv;
      break;
    }
    if (!bestCsv && csv.trim().length > 0) {
      bestName = name;
      bestCsv = csv;
    }
  }

  if (!bestCsv.trim()) {
    throw new Error('No trade rows found inside the Excel file.');
  }

  return { csvText: bestCsv, sheetName: bestName };
}

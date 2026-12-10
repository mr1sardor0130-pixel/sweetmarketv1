/**
 * Professional Accounting & CRM CSV Export Engine (Excel-ready UTF-8 BOM + Semicolon Delimiter)
 *
 * Features:
 * - UTF-8 BOM (\uFEFF) + semicolon (;) delimiter so Microsoft Excel (UZ/RU/EU),
 *   LibreOffice Calc, and Google Sheets automatically split every column cleanly
 * - Minimal RFC 4180 quoting (quotes ONLY when cell contains ;, ", or line breaks — zero "" clutter)
 * - Clean CWE-1236 formula defense without ugly visible ' prefixes on @usernames or +998 phones:
 *   @username -> t.me/username, +998901234567 -> 998 90 123 45 67, 20-digit bank H/R -> 4-digit groups
 * - CRLF (\r\n) line endings, Tashkent UTC+5 timestamps, sequence column (№), and aligned JAMI row
 */

export type CsvColumnType =
  | "text"
  | "currency"
  | "integer"
  | "number"
  | "percent"
  | "date"
  | "phone"
  | "code"
  | "boolean";

export interface CsvColumn<T> {
  header: string;
  type?: CsvColumnType;
  value: (row: T, index: number) => string | number | boolean | null | undefined;
  /** When true on currency/integer/number columns, calculates column sum in the JAMI footer row */
  sum?: boolean;
}

export interface CsvMetadataEntry {
  label: string;
  value: string | number;
}

export interface ProfessionalCsvOptions<T> {
  filename: string;
  title: string;
  organization?: string;
  subtitle?: string;
  filterSummary?: string;
  metadata?: CsvMetadataEntry[];
  columns: CsvColumn<T>[];
  rows: T[];
  /** Include automatic 1..N row number column (default: true) */
  includeRowNumber?: boolean;
  /** Label for the totals footer row (default: "JAMI:") */
  totalRowLabel?: string;
}

const CSV_DELIMITER = ";";
const FORMULA_PREFIX_RE = /^[\s]*[=+\-@\t\r]/;
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/**
 * Formats a date into clean, Excel-sortable Tashkent time: YYYY-MM-DD HH:mm
 */
export function formatCsvDateTime(input: string | number | Date | null | undefined): string {
  if (!input) return "";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  const shifted = new Date(d.getTime() + TASHKENT_OFFSET_MS);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const min = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function formatCsvDate(input: string | number | Date | null | undefined): string {
  const full = formatCsvDateTime(input);
  return full ? full.slice(0, 10) : "";
}

/**
 * Formats Uzbek phone numbers cleanly for Excel CSV without leading '+' formula trigger
 * (e.g. "998 90 123 45 67" — displays cleanly as text in Excel with no scientific notation or ' prefix)
 */
export function formatCsvPhone(raw: string | null | undefined): string {
  const cleaned = String(raw || "").trim();
  if (!cleaned || cleaned === "-" || cleaned.toLowerCase() === "kiritilmagan") return "";
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("998")) {
    return `998 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 10)} ${digits.slice(10, 12)}`;
  }
  if (digits.length === 9) {
    return `998 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)}`;
  }
  return cleaned.replace(/^\+/, "");
}

export function formatOrderStatusUz(status: string | null | undefined): string {
  switch (String(status || "").toLowerCase()) {
    case "pending":
      return "Kutilmoqda";
    case "preparing":
      return "Tayyorlanmoqda";
    case "delivering":
      return "Yo'lda";
    case "completed":
      return "Yetkazildi";
    case "cancelled":
      return "Bekor qilingan";
    default:
      return String(status || "-");
  }
}

export function formatPaymentStatusUz(status: string | null | undefined): string {
  switch (String(status || "").toLowerCase()) {
    case "paid":
      return "To'langan";
    case "awaiting_payment":
      return "To'lov kutilmoqda";
    case "pending":
      return "Kutilmoqda";
    case "refunded":
      return "Qaytarilgan";
    case "failed":
      return "Xato / Bekor";
    default:
      return String(status || "-");
  }
}

export function formatDeliverySpeedUz(speed: string | null | undefined): string {
  switch (String(speed || "").toLowerCase()) {
    case "fast":
      return "Tez (Ekspress)";
    case "medium":
      return "O'rtacha (Standart)";
    case "slow":
      return "Loob (Rejali)";
    case "scheduled":
      return "O'zimiz yetkazamiz";
    case "pickup":
      return "O'zim olib ketaman";
    default:
      return String(speed || "-");
  }
}

export function formatUserRoleUz(role: string | null | undefined): string {
  switch (String(role || "").toLowerCase()) {
    case "admin":
      return "Administrator";
    case "partner":
      return "Hamkor";
    case "customer":
      return "Mijoz";
    default:
      return String(role || "Mijoz");
  }
}

export function formatQuoteStatusUz(status: string | null | undefined): string {
  switch (String(status || "").toLowerCase()) {
    case "pending_quote":
      return "Narx kutilmoqda";
    case "quoted":
      return "Narx tasdiqlangan";
    case "ordered":
      return "Buyurtmaga o'tgan";
    case "rejected":
      return "Rad etilgan";
    case "generated":
      return "Yangi AI dizayn";
    default:
      return String(status || "-");
  }
}

/**
 * Formats bank account numbers / ultra-long digit codes into 4-digit readable blocks
 * so Excel keeps all 20 digits intact without converting to 2.02E+19 or showing a literal `'`.
 */
function formatCodeForSpreadsheet(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return "-";
  if (/^\d{16,24}$/.test(trimmed)) {
    return trimmed.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
  }
  return trimmed;
}

/**
 * Neutralizes CSV formula payloads (CWE-1236) cleanly without ugly visible apostrophes
 * for Telegram handles (@user -> t.me/user) or harmless '-' placeholders.
 */
function sanitizeTextValue(raw: string, isCode = false): string {
  const singleLine = raw
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!singleLine) return "";
  if (singleLine === "-") return "-";

  // Turn @username into clickable t.me/username (safe from '@' operator & clean in Excel)
  const tgMatch = singleLine.match(/^@([A-Za-z0-9_]{3,})$/);
  if (tgMatch) {
    return `t.me/${tgMatch[1]}`;
  }

  const normalized = isCode ? formatCodeForSpreadsheet(singleLine) : singleLine;

  if (FORMULA_PREFIX_RE.test(normalized)) {
    return `'${normalized}`;
  }

  return normalized;
}

/**
 * Minimal RFC 4180 cell encoder using semicolon (;) delimiter:
 * avoids wrapping plain values or empty cells in unnecessary quotes.
 */
function encodeCsvCell(value: string | number, isNumericLiteral = false): string {
  if (isNumericLiteral && typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  const str = String(value ?? "");
  if (str === "") return "";
  if (str.includes(CSV_DELIMITER) || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatTypedCell(
  rawVal: string | number | boolean | null | undefined,
  type: CsvColumnType = "text"
): { encoded: string; numericValue: number | null } {
  if (rawVal === null || rawVal === undefined || rawVal === "") {
    if (type === "currency" || type === "integer" || type === "number") {
      return { encoded: "0", numericValue: 0 };
    }
    return { encoded: encodeCsvCell("-"), numericValue: null };
  }

  switch (type) {
    case "currency":
    case "integer": {
      const n = Number(rawVal);
      const safe = Number.isFinite(n) ? Math.round(n) : 0;
      return { encoded: encodeCsvCell(safe, true), numericValue: safe };
    }
    case "number": {
      const n = Number(rawVal);
      const safe = Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
      return { encoded: encodeCsvCell(safe, true), numericValue: safe };
    }
    case "percent": {
      const n = Number(rawVal);
      if (Number.isFinite(n)) {
        const rounded = Number(n.toFixed(2));
        return { encoded: encodeCsvCell(`${rounded}%`), numericValue: rounded };
      }
      return { encoded: encodeCsvCell(sanitizeTextValue(String(rawVal))), numericValue: null };
    }
    case "boolean": {
      return { encoded: encodeCsvCell(rawVal ? "Ha" : "Yo'q"), numericValue: null };
    }
    case "date": {
      const formatted = formatCsvDateTime(
        typeof rawVal === "boolean" ? "" : (rawVal as string | number | Date)
      );
      return { encoded: encodeCsvCell(formatted || "-"), numericValue: null };
    }
    case "phone": {
      const formattedPhone = formatCsvPhone(String(rawVal));
      return {
        encoded: encodeCsvCell(sanitizeTextValue(formattedPhone || "-", true)),
        numericValue: null,
      };
    }
    case "code": {
      return {
        encoded: encodeCsvCell(sanitizeTextValue(String(rawVal), true)),
        numericValue: null,
      };
    }
    case "text":
    default: {
      return {
        encoded: encodeCsvCell(sanitizeTextValue(String(rawVal), false)),
        numericValue: null,
      };
    }
  }
}

export function buildProfessionalCsvContent<T>(options: ProfessionalCsvOptions<T>): string {
  const {
    title,
    organization = "SweetMarket Platforma",
    subtitle,
    filterSummary,
    metadata = [],
    columns,
    rows,
    includeRowNumber = true,
    totalRowLabel = "JAMI:",
  } = options;

  const lines: string[] = [];
  const exportedAt = `${formatCsvDateTime(new Date())} (Toshkent, UTC+5)`;

  // 1. Structured Document Header Block
  lines.push(
    [encodeCsvCell(sanitizeTextValue(title)), subtitle ? encodeCsvCell(sanitizeTextValue(subtitle)) : ""]
      .filter(Boolean)
      .join(CSV_DELIMITER)
  );
  lines.push(
    `${encodeCsvCell("Tashkilot / Bo'lim:")}${CSV_DELIMITER}${encodeCsvCell(sanitizeTextValue(organization))}`
  );
  lines.push(`${encodeCsvCell("Shakllantirilgan vaqt:")}${CSV_DELIMITER}${encodeCsvCell(exportedAt)}`);
  if (filterSummary) {
    lines.push(
      `${encodeCsvCell("Qo'llanilgan filtr:")}${CSV_DELIMITER}${encodeCsvCell(sanitizeTextValue(filterSummary))}`
    );
  }
  for (const meta of metadata) {
    lines.push(
      `${encodeCsvCell(sanitizeTextValue(`${meta.label}:`))}${CSV_DELIMITER}${encodeCsvCell(
        sanitizeTextValue(String(meta.value))
      )}`
    );
  }
  lines.push(`${encodeCsvCell("Jami yozuvlar soni:")}${CSV_DELIMITER}${encodeCsvCell(rows.length, true)}`);
  lines.push(""); // Blank visual separator row in Excel/Sheets

  // 2. Table Column Headers
  const headerCells = includeRowNumber
    ? [encodeCsvCell("№"), ...columns.map((c) => encodeCsvCell(sanitizeTextValue(c.header)))]
    : columns.map((c) => encodeCsvCell(sanitizeTextValue(c.header)));
  lines.push(headerCells.join(CSV_DELIMITER));

  // 3. Data Rows + Column Summation
  const sums = new Array<number>(columns.length).fill(0);
  const hasAnySum = columns.some((c) => c.sum);

  rows.forEach((row, rowIdx) => {
    const rowCells: string[] = [];
    if (includeRowNumber) {
      rowCells.push(encodeCsvCell(rowIdx + 1, true));
    }
    columns.forEach((col, colIdx) => {
      const raw = col.value(row, rowIdx);
      const { encoded, numericValue } = formatTypedCell(raw, col.type || "text");
      if (col.sum && numericValue !== null) {
        sums[colIdx] += numericValue;
      }
      rowCells.push(encoded);
    });
    lines.push(rowCells.join(CSV_DELIMITER));
  });

  // 4. Totals Summary Row (if at least one column requested summation and rows exist)
  if (hasAnySum && rows.length > 0) {
    lines.push(""); // Visual separator before totals
    const totalCells: string[] = [];
    if (includeRowNumber) {
      totalCells.push(encodeCsvCell(sanitizeTextValue(totalRowLabel)));
    }
    columns.forEach((col, colIdx) => {
      if (col.sum) {
        const type = col.type || "number";
        const val =
          type === "currency" || type === "integer"
            ? Math.round(sums[colIdx])
            : Number(sums[colIdx].toFixed(2));
        totalCells.push(encodeCsvCell(val, true));
      } else if (!includeRowNumber && colIdx === 0) {
        totalCells.push(encodeCsvCell(sanitizeTextValue(totalRowLabel)));
      } else {
        totalCells.push("");
      }
    });
    lines.push(totalCells.join(CSV_DELIMITER));
  }

  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/**
 * Generates and downloads a professionally formatted CSV file to the user's browser.
 */
export function downloadProfessionalCsv<T>(options: ProfessionalCsvOptions<T>): void {
  const safeFile = options.filename.toLowerCase().endsWith(".csv")
    ? options.filename
    : `${options.filename}.csv`;
  const csvContent = buildProfessionalCsvContent(options);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeFile;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

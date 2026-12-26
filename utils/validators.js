const crypto = require('crypto');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const VALID_PAYMENT_METHODS = ['TUNAI', 'QRIS', 'DEBIT'];
const PG_INT4_MAX = 2147483647;
const PG_NUMERIC_12_2_MAX = 9999999999.99;

const hashSha256 = (value) =>
  crypto.createHash('sha256').update(String(value)).digest('hex');

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const MAX_LENGTHS = {
  nama_lengkap: 100,
  username: 50,
  email: 100,
  nama_kategori: 100,
  kode_sku: 50,
  nama_produk: 150,
  warna: 50,
  nama_pelanggan: 100,
  judul_insight: 150,
};

const roundMoney = (value) => Math.round(value * 100) / 100;

const parsePositiveInt = (value) => {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 && value <= PG_INT4_MAX ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed > 0 && parsed <= PG_INT4_MAX ? parsed : null;
  }
  return null;
};

const parseNonNegativeInt = (value) => {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= PG_INT4_MAX ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 0 && parsed <= PG_INT4_MAX ? parsed : null;
  }
  return null;
};

const parseNonNegativeNumber = (value, max = PG_NUMERIC_12_2_MAX) => {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : null;
};

const validateUsername = (value) => {
  if (typeof value !== 'string') return 'Username harus berupa teks.';
  const trimmed = value.trim();
  if (trimmed.length < 3) return 'Username minimal 3 karakter.';
  if (trimmed.length > MAX_LENGTHS.username) {
    return `Username maksimal ${MAX_LENGTHS.username} karakter.`;
  }
  if (/\s/.test(trimmed)) return 'Username tidak boleh mengandung spasi.';
  return null;
};

const parseIsoDate = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
};

const wibDateString = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

const wibDayStartUtc = (dateStr) => new Date(`${dateStr}T00:00:00+07:00`);

const addDaysToDateStr = (dateStr, days) => {
  const base = new Date(`${dateStr}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
};

const parsePagination = (query = {}, defaultLimit = 50, maxLimit = 100) => {
  const hasPage = query.page !== undefined && query.page !== '';
  const hasLimit = query.limit !== undefined && query.limit !== '';
  if (!hasPage && !hasLimit) {
    return { enabled: false, page: 1, limit: maxLimit, offset: 0 };
  }
  const page = hasPage ? parsePositiveInt(query.page) : 1;
  const rawLimit = hasLimit ? parsePositiveInt(query.limit) : defaultLimit;
  if (!page || !rawLimit) {
    return { error: 'Parameter page dan limit harus berupa bilangan bulat positif.' };
  }
  const limit = Math.min(rawLimit, maxLimit);
  return {
    enabled: true,
    page,
    limit,
    offset: (page - 1) * limit,
  };
};

module.exports = {
  EMAIL_PATTERN,
  VALID_SIZES,
  VALID_PAYMENT_METHODS,
  PG_INT4_MAX,
  PG_NUMERIC_12_2_MAX,
  MAX_LENGTHS,
  roundMoney,
  parsePositiveInt,
  parseNonNegativeInt,
  parseNonNegativeNumber,
  validateUsername,
  parseIsoDate,
  wibDateString,
  wibDayStartUtc,
  addDaysToDateStr,
  parsePagination,
  hashSha256,
  isPlainObject,
};

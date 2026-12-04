const { sql, getPool } = require('../config/db');
const asyncHandler = require('../utils/asyncHandler');

// English A-Z order. Case is ignored, and numbers are compared by value (330ML before 1000ML).
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const sortByName = (list) => list.sort((a, b) => collator.compare(a.name, b.name));

// CHAR columns come back padded with spaces, which can disturb sorting and display.
const clean = (value) => String(value ?? '').trim();

// Detect the image type from the first bytes of the binary data.
function detectMime(buffer) {
  const hex = buffer.subarray(0, 4).toString('hex');
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex === '89504e47') return 'image/png';
  if (hex.startsWith('474946')) return 'image/gif';
  if (hex.startsWith('424d')) return 'image/bmp';
  if (hex === '52494646' && buffer.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

// Turn the PRODUCTIMAGE value into something an <img src> can load.
function toImageSrc(value) {
  if (!value) return null;

  // VARBINARY / IMAGE column
  if (Buffer.isBuffer(value)) {
    const mime = detectMime(value);
    return mime ? `data:${mime};base64,${value.toString('base64')}` : null;
  }

  const text = String(value).trim();

  // already a web URL or data URI
  if (/^(https?:\/\/|data:image\/)/i.test(text)) return text;

  // plain base64 text without the data: prefix
  if (text.startsWith('/9j/')) return `data:image/jpeg;base64,${text}`;
  if (text.startsWith('iVBOR')) return `data:image/png;base64,${text}`;
  if (text.startsWith('R0lGOD')) return `data:image/gif;base64,${text}`;
  if (text.startsWith('UklGR')) return `data:image/webp;base64,${text}`;

  // anything else (e.g. C:\Images\item.jpg) cannot be loaded by the browser
  return null;
}

const getDepartments = asyncHandler(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT DISTINCT DEPTCODE, DEPTNAME
    FROM tb_MAINMENU
  `);

  const departments = result.recordset.map((row) => ({
    id: row.DEPTCODE,
    code: row.DEPTCODE,
    name: clean(row.DEPTNAME)
  }));

  res.json(sortByName(departments));
});

const getCategories = asyncHandler(async (req, res) => {
  const { departmentId } = req.params;
  const pool = await getPool();
  const result = await pool
    .request()
    .input('deptCode', sql.VarChar, departmentId)
    .query(`
      SELECT DISTINCT CATCODE, CATNAME
      FROM tb_MAINMENU
      WHERE DEPTCODE = @deptCode
    `);

  const categories = result.recordset.map((row) => ({
    id: row.CATCODE,
    name: clean(row.CATNAME)
  }));

  res.json(sortByName(categories));
});

const getProducts = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;
  const pool = await getPool();
  const result = await pool
    .request()
    .input('catCode', sql.VarChar, categoryId)
    .query(`
      SELECT
        m.PRODUCT_CODE,
        p.PRODUCT_NAME,
        p.UNIT_PRICE,
        p.PRODUCTIMAGE
      FROM tb_MAINMENU m
      INNER JOIN tb_PRODUCT p ON p.PRODUCT_CODE = m.PRODUCT_CODE
      WHERE m.CATCODE = @catCode
    `);

  const products = result.recordset.map((row) => ({
    pCode: row.PRODUCT_CODE,
    name: clean(row.PRODUCT_NAME),
    price: Number(row.UNIT_PRICE) || 0,
    image: toImageSrc(row.PRODUCTIMAGE)
  }));

  res.json(sortByName(products));
});

module.exports = { getDepartments, getCategories, getProducts };
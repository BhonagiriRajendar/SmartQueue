const pool = require('../config/db');
const asyncHandler = require('../utils/asyncHandler');

const list = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT id, name, description FROM departments WHERE is_active = TRUE ORDER BY name',
  );
  res.json({ success: true, data: rows });
});

module.exports = { list };
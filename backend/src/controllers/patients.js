const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const create = asyncHandler(async (req, res) => {
  const { full_name, age, gender, contact_number, address } = req.body;
  const [result] = await pool.execute(
    `INSERT INTO patients (full_name, age, gender, contact_number, address, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [full_name, age, gender, contact_number, address?.trim() || null, req.user.id],
  );
  const [rows] = await pool.execute(
    `SELECT id, full_name, age, gender, contact_number, address, created_at
     FROM patients WHERE id = ?`,
    [result.insertId],
  );
  res.status(201).json({ success: true, data: rows[0] });
});

const list = asyncHandler(async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const like = `%${search}%`;
  const [rows] = await pool.execute(
    `SELECT id, full_name, age, gender, contact_number, created_at
     FROM patients
     WHERE (? = '' OR full_name LIKE ? OR contact_number LIKE ?)
     ORDER BY created_at DESC LIMIT 100`,
    [search, like, like],
  );
  res.json({ success: true, data: rows });
});

const getById = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT id, full_name, age, gender, contact_number, address, created_at
     FROM patients WHERE id = ? LIMIT 1`,
    [req.params.id],
  );
  if (!rows[0]) throw ApiError.notFound('Patient not found');
  res.json({ success: true, data: rows[0] });
});

module.exports = { create, list, getById };
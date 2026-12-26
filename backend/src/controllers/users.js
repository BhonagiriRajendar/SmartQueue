const bcrypt = require('bcrypt');
const pool = require('../config/db');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

const list = asyncHandler(async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const role = ['admin', 'doctor', 'receptionist'].includes(req.query.role) ? req.query.role : null;
  const [rows] = await pool.execute(
    `SELECT id, name, email, role, is_active, last_login_at, created_at
     FROM users
     WHERE (? IS NULL OR role = ?) AND (? = '' OR name LIKE ? OR email LIKE ?)
     ORDER BY name LIMIT 200`,
    [role, role, search, `%${search}%`, `%${search}%`],
  );
  res.json({ success: true, data: rows });
});

const create = asyncHandler(async (req, res) => {
  const passwordHash = await bcrypt.hash(req.body.password, 10);
  const [result] = await pool.execute(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    [req.body.name, req.body.email.toLowerCase(), passwordHash, req.body.role],
  );
  res.status(201).json({ success: true, data: { id: result.insertId } });
});

const update = asyncHandler(async (req, res) => {
  const fields = [];
  const values = [];
  for (const field of ['name', 'email', 'role', 'is_active']) {
    if (req.body[field] !== undefined) {
      fields.push(`${field} = ?`);
      values.push(field === 'email' ? req.body.email.toLowerCase() : req.body[field]);
    }
  }
  if (!fields.length) throw ApiError.badRequest('No changes were provided');
  values.push(req.params.id);
  const [result] = await pool.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
  if (!result.affectedRows) throw ApiError.notFound('User not found');
  res.json({ success: true, data: { updated: true } });
});

const deactivate = asyncHandler(async (req, res) => {
  const [result] = await pool.execute('UPDATE users SET is_active = FALSE WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) throw ApiError.notFound('User not found');
  res.json({ success: true, data: { deactivated: true } });
});

const resetPassword = asyncHandler(async (req, res) => {
  const passwordHash = await bcrypt.hash(req.body.password, 10);
  const [result] = await pool.execute(
    'UPDATE users SET password_hash = ? WHERE id = ?',
    [passwordHash, req.params.id],
  );
  if (!result.affectedRows) throw ApiError.notFound('User not found');
  res.json({ success: true, data: { password_reset: true } });
});

module.exports = { list, create, update, deactivate, resetPassword };
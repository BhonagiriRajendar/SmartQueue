const pool = require('../config/db');
const queueService = require('../services/queueService');
const asyncHandler = require('../utils/asyncHandler');

const list = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT d.id, d.user_id, d.specialization, d.is_available, d.queue_paused, u.name,
            GROUP_CONCAT(dep.id ORDER BY dep.name) AS department_ids,
            GROUP_CONCAT(dep.name ORDER BY dep.name SEPARATOR ', ') AS department_names
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN doctor_departments dd ON dd.doctor_id = d.id
     LEFT JOIN departments dep ON dep.id = dd.department_id
     GROUP BY d.id, d.user_id, d.specialization, d.is_available, d.queue_paused, u.name
     ORDER BY u.name`,
  );
  res.json({ success: true, data: rows });
});

const getQueue = asyncHandler(async (req, res) => {
  const doctorId = await queueService.findDoctorForUser(req.user, req.params.doctorId);
  const data = await queueService.getQueue(doctorId);
  res.json({ success: true, data });
});

module.exports = { list, getQueue };
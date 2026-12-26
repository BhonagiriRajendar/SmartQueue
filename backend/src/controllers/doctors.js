const pool = require('../config/db');
const queueService = require('../services/queueService');
const asyncHandler = require('../utils/asyncHandler');
const availabilityService = require('../services/availabilityService');

const list = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT d.id, d.user_id, d.specialization, d.is_available, d.availability_status,
            d.availability_reason, d.availability_updated_at, d.queue_paused, u.name,
            GROUP_CONCAT(dep.id ORDER BY dep.name) AS department_ids,
            GROUP_CONCAT(dep.name ORDER BY dep.name SEPARATOR ', ') AS department_names
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN doctor_departments dd ON dd.doctor_id = d.id
     LEFT JOIN departments dep ON dep.id = dd.department_id
     GROUP BY d.id, d.user_id, d.specialization, d.is_available, d.availability_status,
              d.availability_reason, d.availability_updated_at, d.queue_paused, u.name
     ORDER BY u.name`,
  );
  res.json({ success: true, data: rows });
});

const getQueue = asyncHandler(async (req, res) => {
  const doctorId = await queueService.findDoctorForUser(req.user, req.params.doctorId);
  const data = await queueService.getQueue(doctorId);
  res.json({ success: true, data });
});

const setAvailability = asyncHandler(async (req, res) => {
  const data = await availabilityService.setAvailability(
    req.params.doctorId,
    req.body.status,
    req.body.reason,
    req.user,
  );
  res.json({ success: true, data });
});

const workload = asyncHandler(async (req, res) => {
  const data = await availabilityService.getWorkload(req.query.department_id);
  res.json({ success: true, data });
});

const reassign = asyncHandler(async (req, res) => {
  const data = await availabilityService.reassignToken(
    req.body.token_id,
    req.body.target_doctor_id,
    req.body.reason,
    req.user,
  );
  res.json({ success: true, data });
});

const setSchedule = asyncHandler(async (req, res) => {
  const data = await availabilityService.setSchedule(
    req.params.doctorId,
    req.body.schedules,
    req.user,
  );
  res.json({ success: true, data });
});

module.exports = { list, getQueue, setAvailability, workload, reassign, setSchedule };
const queueService = require('../services/queueService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const presenceService = require('../services/presenceService');

const createToken = asyncHandler(async (req, res) => {
  const token = await queueService.createToken({
    patientId: req.body.patient_id,
    doctorId: req.body.doctor_id,
    departmentId: req.body.department_id,
    priorityCategory: req.body.priority_category || null,
    priorityReason: req.body.priority_reason || null,
    staffId: req.user.id,
  });
  res.status(201).json({ success: true, data: token });
});

const callNext = asyncHandler(async (req, res) => {
  if (!Number.isInteger(Number(req.body.doctor_id))) throw ApiError.badRequest('doctor_id is required');
  const doctorId = await queueService.findDoctorForUser(req.user, req.body.doctor_id);
  const data = await queueService.callNext(doctorId, req.user);
  res.json({ success: true, data });
});

const mutate = (action) => asyncHandler(async (req, res) => {
  const data = await queueService.mutateToken(
    req.body.token_id,
    req.user,
    action,
    req.body.notes,
    req.body.reason,
  );
  res.json({ success: true, data });
});

const mutateFromParam = (action) => asyncHandler(async (req, res) => {
  const data = await queueService.mutateToken(
    req.params.tokenId,
    req.user,
    action,
    req.body.notes,
    req.body.reason,
  );
  res.json({ success: true, data });
});

const setPriority = asyncHandler(async (req, res) => {
  const data = await queueService.setPriority(
    req.body.token_id,
    req.body.priority_category || null,
    req.body.reason || null,
    req.user,
  );
  res.json({ success: true, data });
});

const setPaused = (paused) => asyncHandler(async (req, res) => {
  if (!Number.isInteger(Number(req.body.doctor_id))) throw ApiError.badRequest('doctor_id is required');
  const doctorId = await queueService.findDoctorForUser(req.user, req.body.doctor_id);
  const data = await queueService.setQueuePaused(doctorId, paused, req.user);
  res.json({ success: true, data });
});

const publicDisplay = asyncHandler(async (req, res) => {
  const data = await queueService.getPublicDisplay(req.params.doctorId);
  res.json({ success: true, data });
});

const updatePresence = asyncHandler(async (req, res) => {
  const data = await presenceService.updatePresence(
    req.body.token_id,
    req.body.presence_status,
    req.user,
    req.body.reason,
  );
  res.json({ success: true, data });
});

const checkIn = asyncHandler(async (req, res) => {
  const data = await presenceService.checkInBySecret(req.params.qrSecret);
  res.json({ success: true, data });
});

module.exports = {
  createToken,
  callNext,
  start: mutate('start'),
  complete: mutate('complete'),
  skip: mutate('skip'),
  recall: mutateFromParam('recall'),
  cancel: mutateFromParam('cancel'),
  setPriority,
  pause: setPaused(true),
  resume: setPaused(false),
  publicDisplay,
  updatePresence,
  checkIn,
};
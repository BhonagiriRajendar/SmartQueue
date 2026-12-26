const ACTIVE_STATUSES = ['WAITING', 'APPROACHING', 'CALLED', 'IN_CONSULTATION'];
const ESTIMATE_DISCLAIMER =
  'Emergencies and unexpected delays can change this estimate.';

function validDurations(durationsSeconds) {
  return (durationsSeconds || [])
    .map(Number)
    .filter((seconds) => Number.isFinite(seconds) && seconds > 0);
}

function averageConsultationMinutes(durationsSeconds, fallbackMinutes, minimumSamples = 3) {
  const valid = validDurations(durationsSeconds);
  if (valid.length < minimumSamples) {
    return { minutes: Number(fallbackMinutes), source: 'fallback', sampleSize: valid.length };
  }

  const average = valid.reduce((sum, duration) => sum + duration, 0) / valid.length / 60;
  return { minutes: average, source: 'recent_average', sampleSize: valid.length };
}

function weightedAverageConsultationMinutes(
  durationsSeconds,
  fallbackMinutes,
  minimumSamples = 3,
  weightDecay = 0.5,
) {
  const valid = validDurations(durationsSeconds);
  if (valid.length < minimumSamples) {
    return { minutes: Number(fallbackMinutes), source: 'fallback', sampleSize: valid.length };
  }

  let weightedSum = 0;
  let weightSum = 0;
  valid.slice(0, 10).forEach((seconds, index) => {
    const weight = weightDecay ** index;
    weightedSum += seconds * weight;
    weightSum += weight;
  });
  return {
    minutes: weightedSum / weightSum / 60,
    source: 'weighted_recent_average',
    sampleSize: valid.length,
  };
}

function selectServiceTime({
  doctorDurationsSeconds,
  departmentDurationsSeconds,
  fallbackMinutes,
  minimumSamples,
}) {
  const doctor = weightedAverageConsultationMinutes(
    doctorDurationsSeconds,
    fallbackMinutes,
    minimumSamples,
  );
  const department = weightedAverageConsultationMinutes(
    departmentDurationsSeconds,
    fallbackMinutes,
    minimumSamples,
  );
  const doctorHasHistory = doctor.source !== 'fallback';
  const departmentHasHistory = department.source !== 'fallback';

  if (doctorHasHistory && departmentHasHistory) {
    return {
      minutes: (doctor.minutes * 0.7) + (department.minutes * 0.3),
      source: 'weighted_doctor_department',
      sampleSize: doctor.sampleSize + department.sampleSize,
    };
  }
  if (doctorHasHistory) return doctor;
  if (departmentHasHistory) return department;
  return doctor;
}

function roundToFive(minutes) {
  return minutes === 0 ? 0 : Math.ceil(minutes / 5) * 5;
}

function estimateWaitMinutes({
  patientsAhead,
  durationsSeconds = [],
  doctorDurationsSeconds,
  departmentDurationsSeconds = [],
  fallbackMinutes,
  minimumSamples = 3,
  currentConsultationSeconds = 0,
  queuePaused = false,
  now = new Date(),
}) {
  const serviceTime = selectServiceTime({
    doctorDurationsSeconds: doctorDurationsSeconds || durationsSeconds,
    departmentDurationsSeconds,
    fallbackMinutes,
    minimumSamples,
  });
  const ahead = Math.max(0, Number(patientsAhead) || 0);
  const elapsedSeconds = Math.max(0, Number(currentConsultationSeconds) || 0);
  const remainingCurrentMinutes = elapsedSeconds > 0
    ? Math.max(0, serviceTime.minutes - (elapsedSeconds / 60))
    : 0;
  const remainingPatients = elapsedSeconds > 0 ? Math.max(0, ahead - 1) : ahead;
  const rawEstimate = remainingCurrentMinutes + (remainingPatients * serviceTime.minutes);
  const roundedMinutes = roundToFive(rawEstimate);
  const rangeMargin = Math.max(5, serviceTime.minutes * 0.25);
  const rangeMin = rawEstimate === 0 ? 0 : Math.floor(Math.max(0, rawEstimate - rangeMargin) / 5) * 5;
  const rangeMax = rawEstimate === 0 ? 0 : roundToFive(rawEstimate + rangeMargin);
  const rangeLabel = rangeMin === rangeMax
    ? `${rangeMin} minutes`
    : `${rangeMin}-${rangeMax} minutes`;

  return {
    minutes: roundedMinutes,
    label: roundedMinutes === 0 ? 'Your turn is now' : `About ${roundedMinutes} minutes`,
    range: {
      min_minutes: rangeMin,
      max_minutes: rangeMax,
    },
    range_label: rangeLabel,
    source: serviceTime.source,
    sampleSize: serviceTime.sampleSize,
    sample_size: serviceTime.sampleSize,
    updated_at: now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
    disclaimer: ESTIMATE_DISCLAIMER,
    queue_paused: Boolean(queuePaused),
  };
}

function compareQueueOrder(a, b) {
  return Number(b.priority || 0) - Number(a.priority || 0)
    || new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    || Number(a.id) - Number(b.id);
}

function countPatientsAhead(token, queue, preserveOrder = false) {
  if (!ACTIVE_STATUSES.includes(token.status)) return 0;
  const ordered = preserveOrder
    ? queue.filter((candidate) => ACTIVE_STATUSES.includes(candidate.status))
    : queue
      .filter((candidate) => ACTIVE_STATUSES.includes(candidate.status))
      .sort(compareQueueOrder);
  const index = ordered.findIndex((candidate) => Number(candidate.id) === Number(token.id));
  return index < 0 ? 0 : index;
}

module.exports = {
  ACTIVE_STATUSES,
  averageConsultationMinutes,
  weightedAverageConsultationMinutes,
  estimateWaitMinutes,
  compareQueueOrder,
  countPatientsAhead,
};
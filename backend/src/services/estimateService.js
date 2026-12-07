const ACTIVE_STATUSES = ['WAITING', 'APPROACHING', 'CALLED', 'IN_CONSULTATION'];

function averageConsultationMinutes(durationsSeconds, fallbackMinutes, minimumSamples = 3) {
  const valid = durationsSeconds
    .map(Number)
    .filter((seconds) => Number.isFinite(seconds) && seconds > 0);
  if (valid.length < minimumSamples) {
    return { minutes: Number(fallbackMinutes), source: 'fallback', sampleSize: valid.length };
  }

  const average = valid.reduce((sum, duration) => sum + duration, 0) / valid.length / 60;
  return { minutes: average, source: 'recent_average', sampleSize: valid.length };
}

function estimateWaitMinutes({ patientsAhead, durationsSeconds, fallbackMinutes, minimumSamples = 3 }) {
  const serviceTime = averageConsultationMinutes(durationsSeconds, fallbackMinutes, minimumSamples);
  const rawEstimate = Math.max(0, Number(patientsAhead)) * serviceTime.minutes;
  const roundedMinutes = rawEstimate === 0 ? 0 : Math.ceil(rawEstimate / 5) * 5;
  return {
    minutes: roundedMinutes,
    label: roundedMinutes === 0 ? 'Your turn is now' : `About ${roundedMinutes} minutes`,
    source: serviceTime.source,
    sampleSize: serviceTime.sampleSize,
  };
}

function compareQueueOrder(a, b) {
  return Number(b.priority || 0) - Number(a.priority || 0)
    || new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    || Number(a.id) - Number(b.id);
}

function countPatientsAhead(token, queue) {
  if (!ACTIVE_STATUSES.includes(token.status)) return 0;
  const ordered = queue
    .filter((candidate) => ACTIVE_STATUSES.includes(candidate.status))
    .sort(compareQueueOrder);
  const index = ordered.findIndex((candidate) => Number(candidate.id) === Number(token.id));
  return index < 0 ? 0 : index;
}

module.exports = {
  ACTIVE_STATUSES,
  averageConsultationMinutes,
  estimateWaitMinutes,
  compareQueueOrder,
  countPatientsAhead,
};
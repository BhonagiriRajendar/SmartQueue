const {
  averageConsultationMinutes,
  estimateWaitMinutes,
} = require('../src/services/estimateService');

describe('consultation wait estimates', () => {
  test('uses configured fallback until enough completed consultations exist', () => {
    expect(averageConsultationMinutes([300, 600], 12)).toEqual({
      minutes: 12,
      source: 'fallback',
      sampleSize: 2,
    });
  });

  test('uses recent actual durations and rounds up to five-minute bands', () => {
    const result = estimateWaitMinutes({
      patientsAhead: 2,
      durationsSeconds: [600, 900, 1200],
      fallbackMinutes: 10,
    });
    expect(result).toEqual({
      minutes: 30,
      label: 'About 30 minutes',
      source: 'recent_average',
      sampleSize: 3,
    });
  });

  test('does not imply a positive wait for a patient at the front', () => {
    expect(estimateWaitMinutes({
      patientsAhead: 0,
      durationsSeconds: [],
      fallbackMinutes: 10,
    }).minutes).toBe(0);
  });
});
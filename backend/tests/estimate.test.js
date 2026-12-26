const {
  averageConsultationMinutes,
  weightedAverageConsultationMinutes,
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

  test('uses a weighted recent average and returns a waiting-time range', () => {
    const result = estimateWaitMinutes({
      patientsAhead: 2,
      durationsSeconds: [1200, 900, 600],
      fallbackMinutes: 10,
      now: new Date('2026-01-01T10:00:00Z'),
    });
    expect(result.minutes).toBe(35);
    expect(result.range).toEqual({ min_minutes: 25, max_minutes: 40 });
    expect(result.source).toBe('weighted_recent_average');
    expect(result.updated_at).toBe('2026-01-01T10:00:00.000Z');
  });

  test('uses department history when doctor history is insufficient', () => {
    const result = estimateWaitMinutes({
      patientsAhead: 1,
      doctorDurationsSeconds: [300],
      departmentDurationsSeconds: [1200, 1800, 2400],
      fallbackMinutes: 10,
    });
    expect(result.source).toBe('weighted_recent_average');
    expect(result.minutes).toBe(30);
  });

  test('subtracts elapsed current-consultation time from the estimate', () => {
    const result = estimateWaitMinutes({
      patientsAhead: 3,
      durationsSeconds: [],
      fallbackMinutes: 10,
      currentConsultationSeconds: 300,
    });
    expect(result.minutes).toBe(25);
    expect(result.range).toEqual({ min_minutes: 20, max_minutes: 30 });
  });

  test('weights newest consultation durations more heavily', () => {
    const result = weightedAverageConsultationMinutes([1200, 900, 600], 10);
    expect(result.minutes).toBeCloseTo(17.142857, 5);
    expect(result.source).toBe('weighted_recent_average');
    expect(result.sampleSize).toBe(3);
  });

  test('does not imply a positive wait for a patient at the front', () => {
    expect(estimateWaitMinutes({
      patientsAhead: 0,
      durationsSeconds: [],
      fallbackMinutes: 10,
    }).minutes).toBe(0);
  });
});
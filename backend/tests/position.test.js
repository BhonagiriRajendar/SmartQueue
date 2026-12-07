const { countPatientsAhead } = require('../src/services/estimateService');

const queue = [
  { id: 1, status: 'WAITING', priority: 0, created_at: '2026-01-01T10:00:00Z' },
  { id: 2, status: 'WAITING', priority: 1, created_at: '2026-01-01T10:05:00Z' },
  { id: 3, status: 'WAITING', priority: 0, created_at: '2026-01-01T10:10:00Z' },
  { id: 4, status: 'SKIPPED', priority: 1, created_at: '2026-01-01T09:00:00Z' },
  { id: 5, status: 'CANCELLED', priority: 1, created_at: '2026-01-01T09:30:00Z' },
];

describe('server queue position calculation', () => {
  test('orders priority patients first and excludes skipped/cancelled tokens', () => {
    expect(countPatientsAhead(queue[0], queue)).toBe(1);
    expect(countPatientsAhead(queue[2], queue)).toBe(2);
    expect(countPatientsAhead(queue[3], queue)).toBe(0);
  });

  test('returns zero ahead for a token no longer in an active state', () => {
    expect(countPatientsAhead({ ...queue[0], status: 'COMPLETED' }, queue)).toBe(0);
  });
});
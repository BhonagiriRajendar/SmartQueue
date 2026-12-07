const { getDateRange } = require('../src/controllers/analytics');

describe('analytics date range', () => {
  test('defaults to the most recent seven calendar days', () => {
    expect(getDateRange({ to: '2025-03-10' })).toEqual({
      from: '2025-03-04',
      to: '2025-03-10',
    });
  });

  test('rejects reversed and overlong ranges', () => {
    expect(() => getDateRange({ from: '2025-03-11', to: '2025-03-10' }))
      .toThrow('The analytics date range is invalid');
    expect(() => getDateRange({ from: '2025-01-01', to: '2025-02-01' }))
      .toThrow('Analytics date ranges cannot exceed 31 days');
  });
});

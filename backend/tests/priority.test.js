const { compareQueueOrder } = require('../src/services/estimateService');

describe('priority-aware queue ordering', () => {
  test('prioritizes only explicitly assigned tokens, then preserves arrival order', () => {
    const tokens = [
      { id: 1, priority: 0, created_at: '2026-01-01T09:00:00Z' },
      { id: 2, priority: 1, created_at: '2026-01-01T09:05:00Z' },
      { id: 3, priority: 1, created_at: '2026-01-01T09:04:00Z' },
    ];
    expect(tokens.sort(compareQueueOrder).map((token) => token.id)).toEqual([3, 2, 1]);
  });
});
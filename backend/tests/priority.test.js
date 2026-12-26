const { compareQueueOrder } = require('../src/services/estimateService');
const { orderQueue } = require('../src/services/priorityService');

describe('priority-aware queue ordering', () => {
  test('prioritizes only explicitly assigned tokens, then preserves arrival order', () => {
    const tokens = [
      { id: 1, priority: 0, created_at: '2026-01-01T09:00:00Z' },
      { id: 2, priority: 1, created_at: '2026-01-01T09:05:00Z' },
      { id: 3, priority: 1, created_at: '2026-01-01T09:04:00Z' },
    ];
    expect(tokens.sort(compareQueueOrder).map((token) => token.id)).toEqual([3, 2, 1]);
  });

  describe('configurable priority fairness', () => {
    test('serves a general patient after the configured priority interval', () => {
      const now = new Date('2026-01-01T12:00:00Z');
      const tokens = [
        { id: 1, priority: 1, queue_order_at: '2026-01-01T10:00:00Z' },
        { id: 2, priority: 1, queue_order_at: '2026-01-01T10:01:00Z' },
        { id: 3, priority: 0, queue_order_at: '2026-01-01T10:02:00Z' },
        { id: 4, priority: 1, queue_order_at: '2026-01-01T10:03:00Z' },
      ];
      expect(orderQueue(tokens, {
        priority_fairness_interval: 2,
        priority_escalation_minutes: 999,
      }, now).map((token) => token.id)).toEqual([1, 2, 3, 4]);
    });

    test('escalates a general patient after the configured maximum wait', () => {
      const now = new Date('2026-01-01T12:00:00Z');
      const tokens = [
        { id: 1, priority: 1, queue_order_at: '2026-01-01T11:00:00Z' },
        { id: 2, priority: 0, queue_order_at: '2026-01-01T10:00:00Z' },
      ];
      expect(orderQueue(tokens, {
        priority_fairness_interval: 4,
        priority_escalation_minutes: 60,
      }, now)[0].id).toBe(2);
    });
  });
});
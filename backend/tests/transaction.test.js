jest.mock('../src/config/db', () => ({
  getConnection: jest.fn(),
}));

const pool = require('../src/config/db');
const {
  isRetryableTransactionError,
  validateQueueTransition,
  withTransaction,
} = require('../src/services/queueService');

describe('transaction-safe queue operations', () => {
  beforeEach(() => {
    pool.getConnection.mockReset();
  });

  test('retries transient deadlocks and commits on the next attempt', async () => {
    const deadlock = Object.assign(new Error('deadlock'), { code: 'ER_LOCK_DEADLOCK' });
    const first = {
      beginTransaction: jest.fn(),
      commit: jest.fn(),
      rollback: jest.fn(),
      release: jest.fn(),
    };
    const second = {
      beginTransaction: jest.fn(),
      commit: jest.fn(),
      rollback: jest.fn(),
      release: jest.fn(),
    };
    pool.getConnection
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);

    const work = jest.fn()
      .mockRejectedValueOnce(deadlock)
      .mockResolvedValueOnce('committed');

    await expect(withTransaction(work, { maxAttempts: 2, retryDelayMs: 0 }))
      .resolves.toBe('committed');
    expect(first.rollback).toHaveBeenCalledTimes(1);
    expect(second.commit).toHaveBeenCalledTimes(1);
    expect(second.release).toHaveBeenCalledTimes(1);
  });

  test('does not retry application conflicts', () => {
    expect(isRetryableTransactionError({ code: 'ER_DUP_ENTRY' })).toBe(false);
  });

  test('rejects invalid queue transitions', () => {
    expect(() => validateQueueTransition('COMPLETED', 'start')).toThrow(
      'The start action is not valid from status COMPLETED',
    );
    expect(() => validateQueueTransition('CALLED', 'start')).not.toThrow();
  });
});

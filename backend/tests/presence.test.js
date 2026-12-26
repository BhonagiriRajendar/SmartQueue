const {
  validatePresenceTransition,
} = require('../src/services/presenceService');

describe('patient presence transitions', () => {
  test('allows receptionist check-in and later consultation progression', () => {
    expect(() => validatePresenceTransition('NOT_CHECKED_IN', 'PRESENT')).not.toThrow();
    expect(() => validatePresenceTransition('PRESENT', 'CALLED')).not.toThrow();
    expect(() => validatePresenceTransition('CALLED', 'IN_CONSULTATION')).not.toThrow();
    expect(() => validatePresenceTransition('IN_CONSULTATION', 'COMPLETED')).not.toThrow();
  });

  test('rejects invalid presence transitions', () => {
    expect(() => validatePresenceTransition('COMPLETED', 'PRESENT')).toThrow(
      'Presence cannot change from COMPLETED to PRESENT',
    );
  });
});

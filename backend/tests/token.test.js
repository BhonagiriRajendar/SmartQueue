const { createTrackingSecret } = require('../src/utils/crypto');
const { trackingUrl } = require('../src/services/qrService');

describe('secure QR tracking tokens', () => {
  test('generates unique 256-bit opaque values', () => {
    const first = createTrackingSecret();
    const second = createTrackingSecret();
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toBe(second);
  });

  test('QR tracking link includes only the opaque secret', () => {
    const secret = createTrackingSecret();
    const url = trackingUrl(secret);
    expect(url).toContain(`/track/${secret}`);
    expect(url).not.toMatch(/patient|name|phone|medical/i);
  });
});
const request = require('supertest');
const app = require('../src/app');

describe('HTTP API baseline', () => {
  test('health endpoint responds without database access', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok' });
  });

  test('staff data is not accessible without an access token', async () => {
    const response = await request(app).get('/api/patients');
    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  test('admin analytics and queue settings are protected', async () => {
    const [analytics, settings] = await Promise.all([
      request(app).get('/api/analytics/summary'),
      request(app).get('/api/settings/1'),
    ]);
    expect(analytics.status).toBe(401);
    expect(settings.status).toBe(401);
  });

  test('malformed public tracking tokens are rejected before database lookup', async () => {
    const response = await request(app).get('/api/queue/token/not-a-tracking-token');
    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Validation failed');
  });
});

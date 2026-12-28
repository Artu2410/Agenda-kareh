import express from 'express';
import request from 'supertest';
import { createResponseCache, invalidateOnWrite } from '../src/middlewares/responseCache.js';

const buildApp = (handler) => {
  const app = express();
  app.use((req, res, next) => { req.user = { userId: req.get('x-user') || 'u1', role: 'ADMIN' }; next(); });
  app.use(invalidateOnWrite);
  app.get('/metrics', createResponseCache({ ttlMs: 60000 }), handler);
  app.post('/appointments', (req, res) => res.status(201).json({ ok: true }));
  app.post('/fails', (req, res) => res.status(400).json({ ok: false }));
  return app;
};

describe('responseCache', () => {
  it('la segunda lectura sale de caché', async () => {
    const handler = jest.fn((req, res) => res.json({ n: 1 }));
    const app = buildApp(handler);
    await request(app).get('/metrics?x=1');
    const res = await request(app).get('/metrics?x=1');
    expect(res.headers['x-cache']).toBe('HIT');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('cada usuario tiene su propia caché', async () => {
    const handler = jest.fn((req, res) => res.json({ user: req.user.userId }));
    const app = buildApp(handler);
    await request(app).get('/metrics?y=1').set('x-user', 'a');
    const res = await request(app).get('/metrics?y=1').set('x-user', 'b');
    expect(res.body.user).toBe('b');
  });

  it('guardar algo invalida la caché; un error no', async () => {
    const handler = jest.fn((req, res) => res.json({ n: handler.mock.calls.length }));
    const app = buildApp(handler);
    await request(app).get('/metrics?z=1');
    await request(app).post('/fails');
    expect((await request(app).get('/metrics?z=1')).headers['x-cache']).toBe('HIT');
    await request(app).post('/appointments');
    const res = await request(app).get('/metrics?z=1');
    expect(res.headers['x-cache']).toBe('MISS');
    expect(handler).toHaveBeenCalledTimes(2);
  });
});

import { getCache, setCache } from '../services/cache.js';

// Caché corta para lecturas pesadas (Panel y Capacidad recalculan meses de turnos
// en cada carga). La clave incluye usuario, rol y profesional, así cada uno ve
// solo sus datos. Cualquier escritura exitosa en la API invalida todo: los
// números nunca quedan viejos después de guardar algo.
const PREFIX = 'response:';
let generation = 0;

export const invalidateResponseCache = () => {
  generation += 1;
};

export const createResponseCache = ({ ttlMs = 60000 } = {}) => (req, res, next) => {
  if (req.method !== 'GET' || !req.user) return next();

  const key = `${PREFIX}${generation}:${req.user.userId}:${req.user.role}:${req.user.professionalId || ''}:${req.originalUrl}`;
  const cached = getCache(key);
  if (cached) {
    res.set('X-Cache', 'HIT');
    return res.status(200).json(cached);
  }

  const keyGeneration = generation;
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode === 200 && keyGeneration === generation) setCache(key, body, ttlMs);
    res.set('X-Cache', 'MISS');
    return originalJson(body);
  };
  return next();
};

export const invalidateOnWrite = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  res.on('finish', () => {
    if (res.statusCode < 400) invalidateResponseCache();
  });
  return next();
};

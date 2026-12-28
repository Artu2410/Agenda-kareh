import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { PrismaClient } from '@prisma/client';
import dns from 'node:dns';
import crypto from 'node:crypto';
import logger, { createRequestLogger } from './src/config/logger.js';
import { validateEnv } from './src/config/env.js';
import { createHttpMetricsMiddleware, renderPrometheusMetrics } from './src/lib/metrics.js';
import { scheduleCokibaDailySync, runCokibaSync } from './src/services/cokibaSync.js';

// Phase 2: Swagger, Rate Limiting, Session Management
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './src/config/swagger.js';
import {
  apiLimiter,
  uploadLimiter,
  searchLimiter,
  userApiLimiter,
} from './src/config/rateLimits.js';
import SessionManager from './src/utils/sessionManager.js';
import {
  sessionValidationMiddleware,
  sessionCleanupMiddleware,
} from './src/middlewares/sessionMiddleware.js';

dns.setDefaultResultOrder('ipv4first');
dotenv.config();
const startedAt = new Date().toISOString();

// Validar variables de entorno antes de iniciar
const validatedEnv = validateEnv();

const prisma = new PrismaClient();
const app = express();

// Phase 2: Initialize SessionManager
const sessionManager = new SessionManager(prisma);

// La limpieza de sesiones vencidas la hace sessionCleanupMiddleware (como mucho 1 vez por hora).

import createAuthRoutes from './src/domain/auth/index.js';
import createAppointmentRoutes from './src/domain/appointments/index.js';
import createPatientRoutes from './src/domain/patients/index.js';
import createCashflowRoutes from './src/routes/cashflow.routes.js';
import createBillingRoutes from './src/domain/billing/index.js';
import createReceiptsRoutes from './src/routes/receipts.routes.js';
import createReportsRoutes from './src/routes/reports.routes.js';
import createCapacityRoutes from './src/routes/capacity.routes.js';
import createProfitabilityRoutes from './src/routes/profitability.routes.js';
import createFinancialProjectionRoutes from './src/routes/financialProjection.routes.js';
import createCrmIntelligenceRoutes from './src/routes/crmIntelligence.routes.js';
import createHiringRoutes from './src/routes/hiring.routes.js';
import createStrategicSimulatorRoutes from './src/routes/strategicSimulator.routes.js';
import createClinicalHistoryRoutes from './src/routes/clinicalHistory.routes.js';
import createMetricsRoutes from './src/domain/metrics/index.js';
import createProfessionalRoutes from './src/routes/professionalRoutes.js';
import createNotesRoutes from './src/routes/notes.routes.js';
import createUploadRoutes from './src/routes/upload.routes.js';
import createTranscriptionRoutes from './src/routes/transcription.routes.js';
import createAgendaRoutes from './src/routes/agenda.routes.js';
import createNotificationsRoutes from './src/routes/notifications.routes.js';
import createObrasSocialesRoutes from './src/routes/obrasSociales.routes.js';
import createUsersRoutes from './src/routes/users.routes.js';
import createAuditRoutes from './src/domain/audit/index.js';
import createSessionsRoutes from './src/routes/sessions.routes.js';
import createVersionRoutes from './src/routes/version.routes.js';
import { authMiddleware } from './src/middlewares/authMiddleware.js';
import { checkRole } from './src/middlewares/rbacMiddleware.js';
import { ROLES } from './src/constants/roles.js';
import { csrfProtection, getCsrfToken } from './src/middlewares/csrfMiddleware.js';
import { getBootstrapUsers } from './src/utils/auth.js';
import { getStartupMetadata } from './src/config/runtimeInfo.js';
import { NotFoundError } from './src/errors/AppError.js';
import { errorHandler } from './src/middlewares/errorHandler.js';
import { createResponseCache, invalidateOnWrite } from './src/middlewares/responseCache.js';
import { purgeExpiredAuditLogs } from './src/controllers/audit.controller.js';
import { createFileAccessMiddleware } from './src/middlewares/fileAccessMiddleware.js';
import { createFileHandler } from './src/services/storage.js';
import { signUploadUrlsInResponses, stripUploadUrlQueriesInRequests } from './src/utils/fileUrlSigning.js';

const isProduction = process.env.NODE_ENV === 'production';

const additionalAllowedOrigins = String(process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const allowedOrigins = new Set([
    'https://agenda.kareh.com.ar',
    'https://kareh.com.ar',
    'http://localhost:5173',
    'http://localhost:5174',
    process.env.CLIENT_URL,
    process.env.FRONTEND_URL,
    ...additionalAllowedOrigins,
].filter(Boolean));

// Previews de Vercel: solo los de tu cuenta (sufijo del scope, p.ej. "-artu2410s-projects.vercel.app").
// En producción, sin VERCEL_PREVIEW_SUFFIX no se acepta ningún preview.
const vercelPreviewSuffix = String(process.env.VERCEL_PREVIEW_SUFFIX || '').trim().toLowerCase();
const PREVIEW_PROJECT_PREFIXES = ['kareh-salud-'];

const isAllowedOrigin = (origin) => {
    if (!origin) {
        return true;
    }

    if (allowedOrigins.has(origin)) {
        return true;
    }

    try {
        const { protocol, hostname } = new URL(origin);
        const host = hostname.toLowerCase();

        if (!host.endsWith('.vercel.app')) {
            return false;
        }

        if (!isProduction) {
            return true;
        }

        return protocol === 'https:'
            && Boolean(vercelPreviewSuffix)
            && host.endsWith(vercelPreviewSuffix)
            && PREVIEW_PROJECT_PREFIXES.some((prefix) => host.startsWith(prefix));
    } catch {
        return false;
    }
};

const syncBootstrapUsers = async () => {
    const bootstrapUsers = getBootstrapUsers();

    if (bootstrapUsers.length === 0) {
        logger.warn('No hay usuarios bootstrap configurados');
        return;
    }

    await Promise.all(
        bootstrapUsers.map((user) =>
            prisma.user.upsert({
                where: { email: user.email },
                update: {
                    fullName: user.fullName,
                    role: user.role,
                    isActive: true,
                },
                create: {
                    email: user.email,
                    fullName: user.fullName,
                    role: user.role,
                    isActive: true,
                },
            })
        )
    );
};

app.set('trust proxy', 1);

// Agregar timestamp a cada request
app.use((req, res, next) => {
    req.startTime = Date.now();
    next();
});

// Request logger
app.use(createRequestLogger);
app.use(createHttpMetricsMiddleware());

// La sesión y el RBAC requieren acceso al cliente Prisma.
app.use((req, res, next) => {
    req.prisma = prisma;
    next();
});

// Phase 2: Session Management Middleware
app.use(sessionValidationMiddleware);
// deviceDetectionMiddleware se quitó: hacía un findMany de sesiones en cada request
// y su resultado (req.isNewDevice) no se usaba.
app.use(sessionCleanupMiddleware(sessionManager));

app.use(cors({
    origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
            return callback(null, true);
        }

        logger.error('CORS origin no permitido', { origin });
        return callback(new Error(`Origin no permitido por CORS: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token']
}));

// Comprime las respuestas JSON (Panel, Capacidad y Agenda pesan bastante).
app.use(compression());
app.use(cookieParser());
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
        useDefaults: true,
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'https:'],
            connectSrc: ["'self'", 'https://agenda.kareh.com.ar', 'https://kareh-backend.onrender.com'],
            fontSrc: ["'self'", 'data:', 'https:'],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
        },
    },
}));
// Los archivos van por multipart (/api/uploads); el JSON no necesita 50 MB.
// 5 MB por defecto para tolerar historias viejas con adjuntos en base64.
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || '5mb', strict: false }));

// Archivos: firmar URLs de /uploads en respuestas y no guardar firmas/tokens en la base.
app.use('/api', stripUploadUrlQueriesInRequests, signUploadUrlsInResponses);

// CSRF: endpoint para obtener token
app.get('/api/csrf-token', csrfProtection, getCsrfToken);

// CSRF: proteger rutas mutables (excluye el cron de sincronización COKIBA)
app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
        return next();
    }

    const path = req.path || '';
    if (path.startsWith('/cron/cokiba-sync')) {
        return next();
    }

    return csrfProtection(req, res, next);
});

prisma.$connect()
  .then(async () => {
    logger.info('DB conectada');
    await syncBootstrapUsers();

    if (isProduction && process.env.COKIBA_DAILY_SYNC_ENABLED !== 'false') {
      scheduleCokibaDailySync({ prisma, logger });
    }

    // Retención del log de auditoría: una vez al iniciar y luego cada 24 h.
    if (isProduction) {
      const runAuditRetention = () => purgeExpiredAuditLogs(prisma)
        .then(({ deletedCount, cutoffDate }) => {
          if (deletedCount > 0) logger.info('Auditoría: registros vencidos eliminados', { deletedCount, cutoffDate });
        })
        .catch((error) => logger.error('Auditoría: error en retención', { errorMessage: error.message }));
      void runAuditRetention();
      setInterval(runAuditRetention, 24 * 60 * 60 * 1000).unref();
    }
  })
  .catch((error) => {
    logger.error('Error de conexión DB', { errorMessage: error.message });
  });

// Comparación en tiempo constante para el token del cron (solo por header, nunca por query string).
const safeEqual = (expected, provided) => {
    const a = Buffer.from(String(expected));
    const b = Buffer.from(String(provided));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

app.post('/api/cron/cokiba-sync', async (req, res) => {
    const token = process.env.COKIBA_CRON_TOKEN;
    const provided = String(req.headers['x-cron-token'] || '');
    if (!token) {
        return res.status(500).json({ message: 'Cron token de COKIBA no configurado' });
    }
    if (!safeEqual(token, provided)) {
        return res.status(403).json({ message: 'No autorizado' });
    }
    try {
        const result = await runCokibaSync({ prisma, trigger: 'cron-route' });
        return res.json({ success: true, ...result });
    } catch (error) {
        logger.error('Error cron COKIBA', { errorMessage: error.message });
        return res.status(500).json({ message: 'Error en cron COKIBA' });
    }
});

// Logs para depuración
app.use((req, res, next) => {
    (req.logger || logger).debug('Incoming request', {
        method: req.method,
        url: req.originalUrl,
    });
    next();
});

// ==========================================
// RUTAS DE LA API
// ==========================================

// Auth Pública y Verificación
app.use('/api/auth', apiLimiter, createAuthRoutes(prisma));
app.use('/api', createVersionRoutes({ deployedAt: startedAt }));

// Swagger: desactivado en producción salvo ENABLE_API_DOCS=true.
if (!isProduction || process.env.ENABLE_API_DOCS === 'true') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.get('/api/swagger.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });
}

// Límite general por usuario autenticado (o por IP si no hay sesión).
app.use('/api', userApiLimiter);
// Cualquier escritura exitosa invalida la caché de lecturas pesadas.
app.use('/api', invalidateOnWrite);
const heavyReadCache = createResponseCache({ ttlMs: 60000 });

// ==========================================
// RUTAS PROTEGIDAS
// ==========================================

// Rutas protegidas
app.use('/api/appointments', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.PROFESSIONAL, ROLES.SECRETARIA), createAppointmentRoutes(prisma));
app.use('/api/patients', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.PROFESSIONAL, ROLES.SECRETARIA), searchLimiter, createPatientRoutes(prisma));
app.use('/api/cashflow', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA), createCashflowRoutes(prisma));
app.use('/api/billing', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA), createBillingRoutes(prisma));
app.use('/api/receipts', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA, ROLES.PROFESSIONAL), createReceiptsRoutes(prisma));
app.use('/api/reports', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA, ROLES.PROFESSIONAL), createReportsRoutes(prisma));
app.use('/api/capacity', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.PROFESSIONAL, ROLES.SECRETARIA), heavyReadCache, createCapacityRoutes(prisma));
app.use('/api/profitability', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA), createProfitabilityRoutes(prisma));
app.use('/api/financial-projection', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA), createFinancialProjectionRoutes(prisma));
app.use('/api/crm-intelligence', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA), createCrmIntelligenceRoutes(prisma));
app.use('/api/hiring', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA), createHiringRoutes(prisma));
app.use('/api/strategic-simulator', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.SECRETARIA), createStrategicSimulatorRoutes(prisma));
app.use('/api/clinical-history', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN, ROLES.PROFESSIONAL), createClinicalHistoryRoutes(prisma));
app.use('/api/metrics', authMiddleware, heavyReadCache, createMetricsRoutes(prisma));
app.use('/api/notes', authMiddleware, createNotesRoutes(prisma));
app.use('/api/professionals', authMiddleware, createProfessionalRoutes(prisma));
app.use('/api/uploads', authMiddleware, uploadLimiter, createUploadRoutes());
app.use('/uploads', createFileAccessMiddleware({
  handler: createFileHandler(),
  authMiddleware,
}));
app.use('/api/transcription', authMiddleware, createTranscriptionRoutes());
app.use('/api/agenda', authMiddleware, createAgendaRoutes(prisma));
app.use('/api/notifications', authMiddleware, createNotificationsRoutes(prisma));
app.use('/api/obras-sociales', authMiddleware, createObrasSocialesRoutes(prisma));
app.use('/api/users', authMiddleware, checkRole(ROLES.SUPER_USER, ROLES.ADMIN), createUsersRoutes(prisma));
app.use('/api/audit', authMiddleware, createAuditRoutes(prisma));
app.use('/api/sessions', authMiddleware, createSessionsRoutes(prisma, sessionManager));

// Utilidades
// Prometheus: requiere METRICS_TOKEN (Bearer). En producción sin token configurado, no se expone.
app.get('/metrics', (req, res) => {
    const metricsToken = process.env.METRICS_TOKEN;
    if (metricsToken) {
        const provided = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
        if (!safeEqual(metricsToken, provided)) {
            return res.status(401).json({ message: 'No autorizado' });
        }
    } else if (isProduction) {
        return res.status(404).json({ message: 'No encontrado' });
    }
    res.type('text/plain; version=0.0.4; charset=utf-8');
    return res.send(renderPrometheusMetrics());
});
// Liveness: el proceso responde.
app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
// Readiness: además la base de datos responde.
const readinessHandler = async (req, res) => {
    try {
        await prisma.$queryRaw`SELECT 1`;
        return res.status(200).json({ status: 'ok', database: 'ok' });
    } catch (error) {
        logger.error('Readiness: base de datos no disponible', { errorMessage: error.message });
        return res.status(503).json({ status: 'error', database: 'unavailable' });
    }
};
app.get('/health/ready', readinessHandler);
app.get('/api/health/ready', readinessHandler);

// ==========================================
// MANEJO DE ERRORES (JSON SIEMPRE)
// ==========================================

// Catch-all para cualquier ruta que NO sea /api (evita devolver HTML)
app.use((req, res, next) => {
    if (!req.url.startsWith('/api')) {
        return next(new NotFoundError('Ruta no encontrada. Recuerda usar el prefijo /api'));
    }
    next();
});

app.all('/api/*', (req, res, next) => {
    next(new NotFoundError(`Endpoint no encontrado en la API: ${req.originalUrl}`));
});

app.use(errorHandler);

const PORT = validatedEnv.PORT;
app.listen(PORT, '0.0.0.0', () => {
    logger.info('Servidor Kareh Pro iniciado', getStartupMetadata(PORT, startedAt));
});

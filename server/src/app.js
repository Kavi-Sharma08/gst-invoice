import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { clerkMiddleware } from '@clerk/express';
import { env } from './config/env.js';
import { connectDB } from './infrastructure/database/mongodb.js';
import { logger } from './infrastructure/logging/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { businessRoutes } from './modules/business/business.routes.js';
import { customerRoutes } from './modules/customers/customers.routes.js';
import { productRoutes } from './modules/products/products.routes.js';
import { invoiceRoutes } from './modules/invoices/invoices.routes.js';

dotenv.config();

const app = express();

// ── Middleware ─────────────────────────────────────────────────────────────────
app.use(
  cors({
    origin: env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Request ID and structured request logging
app.use((req, res, next) => {
  req.requestId = Math.random().toString(36).slice(2, 10);
  logger.info('Incoming request', {
    requestId: req.requestId,
    method: req.method,
    path: req.originalUrl
  });
  next();
});

// Health check endpoint mounted before authentication middleware
app.use('/api/v1/health', healthRoutes);

// Clerk authentication middleware (validates session tokens / cookies)
// Only initialize clerkMiddleware if a valid (non-placeholder) publishable and secret key are configured.
const hasValidClerkKeys =
  env.CLERK_SECRET_KEY &&
  !env.CLERK_SECRET_KEY.includes('placeholder') &&
  env.CLERK_PUBLISHABLE_KEY &&
  !env.CLERK_PUBLISHABLE_KEY.includes('placeholder');

if (hasValidClerkKeys) {
  try {
    app.use(
      clerkMiddleware({
        publishableKey: env.CLERK_PUBLISHABLE_KEY,
        secretKey: env.CLERK_SECRET_KEY
      })
    );
  } catch (err) {
    logger.warn('Failed to initialize Clerk middleware:', { error: err.message });
  }
}

// Ensure MongoDB connection is ready before any domain route (critical for cold starts / serverless)
app.use('/api/v1', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

// ── Authenticated / Domain Routes ──────────────────────────────────────────────
app.use('/api/v1/business-profile', businessRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/invoices', invoiceRoutes);

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `Cannot ${req.method} ${req.originalUrl}` }
  });
});

// ── Centralized Error Handler ──────────────────────────────────────────────────
app.use(errorHandler);

// ── Startup ───────────────────────────────────────────────────────────────────
const startServer = async () => {
  try {
    await connectDB();
    app.listen(env.PORT, () => {
      logger.info(`BillGST API server running`, {
        port: env.PORT,
        env: env.NODE_ENV
      });
    });
  } catch (err) {
    logger.error('Failed to start server', { error: err.message });
    process.exit(1);
  }
};

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully...');
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully...');
  process.exit(0);
});

if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  startServer();
}

export { app, startServer };
export default app;

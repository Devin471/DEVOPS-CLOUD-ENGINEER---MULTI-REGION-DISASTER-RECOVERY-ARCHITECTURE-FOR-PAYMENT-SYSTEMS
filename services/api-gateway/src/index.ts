import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import proxy from 'express-http-proxy';
import jwt from 'jsonwebtoken';
import { createClient } from 'redis';
import dotenv from 'dotenv';
import logger from './utils/logger';
import { metricsMiddleware, getMetrics } from './utils/metrics';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8000;
const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_paysecure_jwt_token';
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:8001';

// Initialize Redis
const redisClient = createClient({ url: REDIS_URL });
redisClient.on('error', (err) => logger.error('Redis Client Error', { error: err.message }));
redisClient.on('connect', () => logger.info('Redis connected successfully'));

// Connect Redis before starting the server
async function initRedis() {
  try {
    await redisClient.connect();
  } catch (err: any) {
    logger.error('Failed to connect to Redis', { error: err.message });
  }
}
initRedis();

// Middleware
app.use(helmet());
app.use(cors());
app.use(metricsMiddleware);

// Logging middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  logger.info(`HTTP ${req.method} ${req.url}`, {
    ip: req.ip,
    method: req.method,
    url: req.url,
    userAgent: req.headers['user-agent']
  });
  next();
});

// Rate Limiter middleware using Redis
const rateLimiter = async (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip || 'unknown-ip';
  const apiKey = req.headers['x-api-key'] as string;
  const identifier = apiKey ? `ratelimit:key:${apiKey}` : `ratelimit:ip:${ip}`;
  
  try {
    if (!redisClient.isOpen) {
      // Degrade gracefully if Redis is down
      return next();
    }
    
    const count = await redisClient.incr(identifier);
    if (count === 1) {
      await redisClient.expire(identifier, 60); // 60 seconds window
    }
    
    // Limits: 100 requests/min for API Keys, 30 requests/min for IPs
    const limit = apiKey ? 100 : 30;
    
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - count));
    
    if (count > limit) {
      logger.warn('Rate limit exceeded', { identifier, count, limit });
      return res.status(429).json({
        error: 'Too many requests',
        message: 'Rate limit exceeded. Please try again after a minute.'
      });
    }
    
    next();
  } catch (err: any) {
    logger.error('Rate limiting error', { error: err.message });
    next();
  }
};

app.use(rateLimiter);

// Liveness Healthcheck
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'UP', timestamp: new Date() });
});

// Readiness Healthcheck
app.get('/ready', async (req: Request, res: Response) => {
  try {
    const redisAlive = redisClient.isOpen ? await redisClient.ping() : false;
    if (redisAlive === 'PONG') {
      return res.status(200).json({ status: 'READY', services: { redis: 'UP' } });
    }
    return res.status(503).json({ status: 'DOWN', services: { redis: 'DOWN' } });
  } catch (err: any) {
    return res.status(503).json({ status: 'DOWN', error: err.message });
  }
});

// Prometheus Scrape Endpoint
app.get('/metrics', getMetrics);

// Authentication Endpoint (To trade API key for a dashboard JWT token)
// In express-body-parser, we need json parse only for auth route because proxy handles raw request streams
app.post('/api/v1/auth/token', express.json(), async (req: Request, res: Response) => {
  const { apiKey } = req.body;
  if (!apiKey) {
    return res.status(400).json({ error: 'API key is required' });
  }
  
  // Seed checks: verify against known keys (simulate DB check)
  const validKeys = [
    'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0',
    'sk_paysecure_test_90i8h7g6f5e4d3c2b1a5'
  ];
  
  if (!validKeys.includes(apiKey)) {
    return res.status(401).json({ error: 'Invalid API key' });
  }
  
  const merchantId = apiKey === 'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0' ? 'merch_paysecure_prod_001' : 'merch_paysecure_prod_002';
  
  // Sign JWT (valid for 1 hour)
  const token = jwt.sign({ merchantId, role: 'MERCHANT' }, JWT_SECRET, { expiresIn: '1h' });
  
  logger.info('JWT Token issued', { merchantId });
  return res.json({ token, expires_in: 3600 });
});

// Authentication Validation Middleware for Proxied API Routes
const validateAuth = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const apiKeyHeader = req.headers['x-api-key'];
  
  // 1. Check API Key
  if (apiKeyHeader) {
    const validKeys = [
      'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0',
      'sk_paysecure_test_90i8h7g6f5e4d3c2b1a5'
    ];
    if (validKeys.includes(apiKeyHeader as string)) {
      // Attach merchant ID for downstream consumption
      const mId = apiKeyHeader === 'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0' ? 'merch_paysecure_prod_001' : 'merch_paysecure_prod_002';
      req.headers['x-merchant-id'] = mId;
      return next();
    }
  }
  
  // 2. Check JWT Bearer token
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { merchantId: string; role: string };
      req.headers['x-merchant-id'] = decoded.merchantId;
      return next();
    } catch (err: any) {
      logger.warn('Failed JWT token validation', { error: err.message });
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid or expired token' });
    }
  }
  
  return res.status(401).json({ error: 'Unauthorized', message: 'API Key or JWT Token required' });
};

// Proxies
// All payment and transaction management routes proxy to payment-service
app.use('/api/v1/payments', validateAuth, proxy(PAYMENT_SERVICE_URL, {
  proxyReqPathResolver: (req) => {
    return `/payments${req.url}`;
  }
}));

app.use('/api/v1/merchants', validateAuth, proxy(PAYMENT_SERVICE_URL, {
  proxyReqPathResolver: (req) => {
    return `/merchants${req.url}`;
  }
}));

// Route not found error handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Not Found', message: 'The requested resource was not found on this API Gateway.' });
});

app.listen(PORT, () => {
  logger.info(`API Gateway running on port ${PORT}`);
});

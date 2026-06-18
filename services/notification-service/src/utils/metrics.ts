import client from 'prom-client';
import { Request, Response, NextFunction } from 'express';

client.collectDefaultMetrics({ register: client.register });

// Custom histogram to track HTTP request durations (for health endpoints)
export const httpRequestDurationMicroseconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.5, 1.0, 2.0, 5.0, 10.0]
});

// Custom counter to track notifications sent
export const notificationsSentTotal = new client.Counter({
  name: 'notifications_sent_total',
  help: 'Total number of notifications dispatched',
  labelNames: ['channel', 'status'] // EMAIL, SMS / SUCCESS, FAILED
});

client.register.registerMetric(httpRequestDurationMicroseconds);
client.register.registerMetric(notificationsSentTotal);

export const metricsMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const start = process.hrtime();
  
  res.on('finish', () => {
    const diff = process.hrtime(start);
    const timeInSecs = diff[0] + diff[1] / 1e9;
    const route = req.route ? req.route.path : req.path;
    
    httpRequestDurationMicroseconds
      .labels(req.method, route || req.path, res.statusCode.toString())
      .observe(timeInSecs);
  });
  
  next();
};

export const getMetrics = async (req: Request, res: Response) => {
  try {
    res.set('Content-Type', client.register.contentType);
    res.end(await client.register.metrics());
  } catch (err) {
    res.status(500).end(err);
  }
};

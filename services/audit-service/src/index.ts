import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { Kafka, Consumer } from 'kafkajs';
import { Pool } from 'pg';
import logger from './utils/logger';
import { metricsMiddleware, getMetrics, auditEventsLoggedTotal } from './utils/metrics';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8005;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

// Configs
const brokers = (process.env.KAFKA_BROKERS || 'localhost:29092').split(',');
const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/paysecure';

// Postgres Pool Setup
const pool = new Pool({ connectionString });
pool.on('error', (err) => logger.error('Postgres connection pool error in Audit', { error: err.message }));

// Kafka Setup
const kafka = new Kafka({
  clientId: 'audit-service',
  brokers,
  retry: {
    initialRetryTime: 300,
    retries: 10
  }
});

let consumer: Consumer | null = null;
let isKafkaConnected = false;

async function initKafka() {
  try {
    consumer = kafka.consumer({ groupId: 'audit-service-group' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'payment-events', fromBeginning: false });
    
    logger.info('Kafka Consumer subscribed to payment-events (Audit Service)');
    isKafkaConnected = true;

    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        if (!message.value) return;
        
        try {
          const event = JSON.parse(message.value.toString());
          await persistAuditLog(event);
        } catch (err: any) {
          logger.error('Error handling Kafka message in Audit', { error: err.message });
        }
      }
    });
  } catch (err: any) {
    logger.error('Kafka consumer initialization failure in Audit', { error: err.message });
    isKafkaConnected = false;
  }
}

initKafka();

// Persist the event to PostgreSQL
async function persistAuditLog(event: any) {
  const { eventType, timestamp, data } = event;
  logger.info('Audit logging event received', { eventType });

  // Map service name by event type
  let originatingService = 'unknown-service';
  if (eventType === 'PAYMENT.CREATED' || eventType === 'PAYMENT.REFUNDED') {
    originatingService = 'payment-service';
  } else if (eventType === 'PAYMENT.SUCCEEDED' || eventType === 'PAYMENT.FAILED') {
    originatingService = 'fraud-service';
  } else if (eventType === 'SETTLEMENT.PROCESSED') {
    originatingService = 'settlement-service';
  }

  try {
    const sql = `
      INSERT INTO audit_logs (service_name, event_type, event_data, timestamp)
      VALUES ($1, $2, $3, $4)
      RETURNING *;
    `;
    const result = await pool.query(sql, [
      originatingService,
      eventType,
      JSON.stringify(data),
      timestamp || new Date().toISOString()
    ]);
    
    auditEventsLoggedTotal.labels(eventType).inc();
    logger.info('Audit log saved to DB', { logId: result.rows[0].id, eventType });
  } catch (err: any) {
    logger.error('Failed to write audit log to database', { eventType, error: err.message });
  }
}

// Admin Audit API endpoint
app.get('/audit/logs', async (req: Request, res: Response) => {
  const eventType = req.query.eventType as string;
  const limit = Math.min(Number(req.query.limit) || 50, 100);

  try {
    let sql = 'SELECT * FROM audit_logs';
    let params: any[] = [];

    if (eventType) {
      sql += ' WHERE event_type = $1';
      params.push(eventType);
    }

    sql += ` ORDER BY timestamp DESC LIMIT $${params.length + 1}`;
    params.push(limit);

    const result = await pool.query(sql, params);
    return res.json({ logs: result.rows });
  } catch (err: any) {
    logger.error('Failed to retrieve audit logs', { error: err.message });
    return res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Liveness
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'UP', timestamp: new Date() });
});

// Readiness
app.get('/ready', async (req: Request, res: Response) => {
  let dbOk = false;
  try {
    const res = await pool.query('SELECT 1');
    dbOk = res.rowCount === 1;
  } catch (err) {}

  const status = dbOk && isKafkaConnected ? 200 : 503;
  res.status(status).json({
    status: dbOk && isKafkaConnected ? 'READY' : 'DOWN',
    services: {
      database: dbOk ? 'UP' : 'DOWN',
      kafka: isKafkaConnected ? 'UP' : 'DOWN'
    }
  });
});

app.get('/metrics', getMetrics);

app.listen(PORT, () => {
  logger.info(`Audit Service running on port ${PORT}`);
});

import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { Kafka, Consumer, Producer } from 'kafkajs';
import { Pool } from 'pg';
import logger from './utils/logger';
import { metricsMiddleware, getMetrics, fraudScansTotal, riskScoreGauge } from './utils/metrics';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8002;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

// Configs
const brokers = (process.env.KAFKA_BROKERS || 'localhost:29092').split(',');
const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/paysecure';

// Database Pool Setup
const pool = new Pool({ connectionString });
pool.on('error', (err) => logger.error('Postgres connection pool error', { error: err.message }));

// Kafka Setup
const kafka = new Kafka({
  clientId: 'fraud-service',
  brokers,
  retry: {
    initialRetryTime: 300,
    retries: 10
  }
});

let consumer: Consumer | null = null;
let producer: Producer | null = null;
let isKafkaConnected = false;

async function initKafka() {
  try {
    producer = kafka.producer();
    await producer.connect();
    logger.info('Kafka Producer connected (Fraud Service)');

    consumer = kafka.consumer({ groupId: 'fraud-service-group' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'payment-events', fromBeginning: false });
    
    logger.info('Kafka Consumer subscribed to payment-events (Fraud Service)');
    isKafkaConnected = true;

    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        if (!message.value) return;
        
        try {
          const event = JSON.parse(message.value.toString());
          if (event.eventType === 'PAYMENT.CREATED') {
            await processFraudCheck(event.data);
          }
        } catch (err: any) {
          logger.error('Error handling Kafka message', { error: err.message });
        }
      }
    });
  } catch (err: any) {
    logger.error('Kafka initialization failure', { error: err.message });
    isKafkaConnected = false;
  }
}

initKafka();

// Fraud Evaluation logic
async function processFraudCheck(payment: any) {
  const { transactionId, amount, customerEmail, merchantId } = payment;
  logger.info('Running fraud screening for transaction', { transactionId, amount, customerEmail });

  // 1. Calculate risk score
  let riskScore = Math.floor(Math.random() * 40) + 5; // default random 5-45
  let failureReason = null;

  if (amount > 50000) {
    riskScore = 85;
    failureReason = 'Amount exceeds high-value single transaction threshold (INR 50,000)';
  } else if (customerEmail.includes('fraud') || customerEmail.includes('blacklist')) {
    riskScore = 95;
    failureReason = 'Customer email matches high-risk blacklist database record';
  }

  const isApproved = riskScore < 80;
  const decision = isApproved ? 'APPROVED' : 'REJECTED';
  const status = isApproved ? 'SUCCEEDED' : 'FAILED';

  // Track metrics
  fraudScansTotal.labels(decision).inc();
  riskScoreGauge.labels(transactionId).set(riskScore);

  try {
    // 2. Update PostgreSQL transaction record
    const sql = `
      UPDATE transactions
      SET status = $1, risk_score = $2, failure_reason = $3, updated_at = NOW()
      WHERE id = $4
      RETURNING *;
    `;
    const result = await pool.query(sql, [status, riskScore, failureReason, transactionId]);
    
    if (result.rowCount === 0) {
      logger.warn('Transaction record not found during update', { transactionId });
      return;
    }

    const updatedTx = result.rows[0];
    logger.info('Transaction status updated in DB', { transactionId, status, riskScore });

    // 3. Publish PAYMENT.SUCCEEDED or PAYMENT.FAILED to Kafka
    if (!producer) throw new Error('Producer not initialized');
    
    const eventType = isApproved ? 'PAYMENT.SUCCEEDED' : 'PAYMENT.FAILED';
    const payload = {
      eventId: require('crypto').randomUUID(),
      eventType,
      timestamp: new Date().toISOString(),
      data: {
        transactionId: updatedTx.id,
        merchantId: updatedTx.merchant_id,
        amount: Number(updatedTx.amount),
        currency: updatedTx.currency,
        customerEmail: updatedTx.customer_email,
        paymentMethod: updatedTx.payment_method,
        riskScore: Number(updatedTx.risk_score),
        failureReason: updatedTx.failure_reason,
        updatedAt: updatedTx.updated_at
      }
    };

    await producer.send({
      topic: 'payment-events',
      messages: [
        {
          key: updatedTx.id,
          value: JSON.stringify(payload)
        }
      ]
    });

    logger.info(`Published ${eventType} event`, { transactionId });
  } catch (err: any) {
    logger.error('Error during fraud screening processing', { transactionId, error: err.message });
  }
}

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
  logger.info(`Fraud Detection Service running on port ${PORT}`);
});

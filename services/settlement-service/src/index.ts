import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { Kafka, Consumer, Producer } from 'kafkajs';
import { Pool } from 'pg';
import crypto from 'crypto';
import logger from './utils/logger';
import { metricsMiddleware, getMetrics, settlementsProcessedTotal, settlementAmountGauge } from './utils/metrics';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8004;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

// Configs
const brokers = (process.env.KAFKA_BROKERS || 'localhost:29092').split(',');
const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/paysecure';

// Postgres Pool Setup
const pool = new Pool({ connectionString });
pool.on('error', (err) => logger.error('Postgres connection pool error in Settlement', { error: err.message }));

// Kafka Setup
const kafka = new Kafka({
  clientId: 'settlement-service',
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
    logger.info('Kafka Producer connected (Settlement Service)');

    consumer = kafka.consumer({ groupId: 'settlement-service-group' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'payment-events', fromBeginning: false });
    
    logger.info('Kafka Consumer subscribed to payment-events (Settlement Service)');
    isKafkaConnected = true;

    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        if (!message.value) return;
        
        try {
          const event = JSON.parse(message.value.toString());
          if (event.eventType === 'PAYMENT.SUCCEEDED') {
            await queueSettlement(event.data);
          }
        } catch (err: any) {
          logger.error('Error handling Kafka message in Settlement', { error: err.message });
        }
      }
    });
  } catch (err: any) {
    logger.error('Kafka consumer initialization failure in Settlement', { error: err.message });
    isKafkaConnected = false;
  }
}

initKafka();

// Insert PENDING settlement when payment succeeds
async function queueSettlement(payment: any) {
  const { merchantId, amount, transactionId } = payment;
  logger.info('Queuing settlement for successful payment', { transactionId, merchantId, amount });

  try {
    const sql = `
      INSERT INTO settlements (merchant_id, amount, status)
      VALUES ($1, $2, 'PENDING')
      RETURNING *;
    `;
    await pool.query(sql, [merchantId, amount]);
    logger.info('Settlement queued in PENDING status', { merchantId, amount });
  } catch (err: any) {
    logger.error('Failed to queue settlement in DB', { transactionId, error: err.message });
  }
}

// Background Batch Settlement Processor (simulating end-of-day/hourly reconciliation)
async function processBatchSettlements() {
  try {
    logger.info('Executing scheduled batch settlement run...');
    
    // Select all PENDING settlements
    const selectPending = "SELECT * FROM settlements WHERE status = 'PENDING'";
    const pendingResult = await pool.query(selectPending);
    
    if (pendingResult.rows.length === 0) {
      logger.info('No pending settlements to process.');
      return;
    }

    logger.info(`Found ${pendingResult.rows.length} pending settlements. Processing batch...`);

    // Complete all pending settlements
    const updateSql = `
      UPDATE settlements
      SET status = 'COMPLETED', settled_at = NOW(), updated_at = NOW()
      WHERE status = 'PENDING'
      RETURNING *;
    `;
    const updateResult = await pool.query(updateSql);
    const completedSettlements = updateResult.rows;

    logger.info(`Batch settlement complete. Reconciled ${completedSettlements.length} payments.`);

    // Publish settlement completion events to Kafka for compliance auditing
    if (producer) {
      for (const settlement of completedSettlements) {
        // Track metrics
        settlementsProcessedTotal.labels(settlement.merchant_id, 'COMPLETED').inc();
        settlementAmountGauge.labels(settlement.merchant_id).set(Number(settlement.amount));

        const payload = {
          eventId: crypto.randomUUID(),
          eventType: 'SETTLEMENT.PROCESSED',
          timestamp: new Date().toISOString(),
          data: {
            settlementId: settlement.id,
            merchantId: settlement.merchant_id,
            amount: Number(settlement.amount),
            status: settlement.status,
            settledAt: settlement.settled_at
          }
        };

        await producer.send({
          topic: 'payment-events',
          messages: [
            {
              key: settlement.merchant_id,
              value: JSON.stringify(payload)
            }
          ]
        });

        logger.info('Settlement processed event published', { settlementId: settlement.id, merchantId: settlement.merchant_id });
      }
    }
  } catch (err: any) {
    logger.error('Error during batch settlement processing', { error: err.message });
  }
}

// Run batch reconciliation every 20 seconds (in production this would be 24h, simulated here)
setInterval(processBatchSettlements, 20000);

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
  logger.info(`Settlement Service running on port ${PORT}`);
});

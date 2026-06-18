import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import logger from './utils/logger';
import { metricsMiddleware, getMetrics, transactionsTotalCounter } from './utils/metrics';
import { query, checkDatabaseHealth } from './config/db';
import { connectKafka, publishEvent, checkKafkaHealth } from './config/kafka';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8001;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

// Initialize connections
async function init() {
  await connectKafka();
}
init();

// Liveness Check
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'UP', timestamp: new Date() });
});

// Readiness Check
app.get('/ready', async (req: Request, res: Response) => {
  const dbHealth = await checkDatabaseHealth();
  const kafkaHealth = await checkKafkaHealth();
  
  const status = dbHealth && kafkaHealth ? 200 : 503;
  res.status(status).json({
    status: dbHealth && kafkaHealth ? 'READY' : 'DOWN',
    services: {
      database: dbHealth ? 'UP' : 'DOWN',
      kafka: kafkaHealth ? 'UP' : 'DOWN'
    }
  });
});

// Metrics Endpoint
app.get('/metrics', getMetrics);

// CREATE PAYMENT
app.post('/payments', async (req: Request, res: Response) => {
  const merchantId = req.headers['x-merchant-id'] as string;
  const { amount, currency, customer_email, payment_method } = req.body;
  
  // Validation
  if (!merchantId) {
    return res.status(400).json({ error: 'Missing Merchant ID header' });
  }
  if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Invalid or missing amount' });
  }
  if (!currency || currency.length !== 3) {
    return res.status(400).json({ error: 'Invalid currency (must be ISO 3-letter code)' });
  }
  if (!customer_email) {
    return res.status(400).json({ error: 'Missing customer email' });
  }
  if (!payment_method || !['UPI', 'CARD', 'NETBANKING'].includes(payment_method.toUpperCase())) {
    return res.status(400).json({ error: 'Invalid payment method. Allowed: UPI, CARD, NETBANKING' });
  }

  try {
    // 1. Persist PENDING transaction in Postgres
    const sql = `
      INSERT INTO transactions (merchant_id, amount, currency, status, customer_email, payment_method)
      VALUES ($1, $2, $3, 'PENDING', $4, $5)
      RETURNING id, merchant_id, amount, currency, status, customer_email, payment_method, created_at;
    `;
    const result = await query(sql, [merchantId, amount, currency, customer_email, payment_method.toUpperCase()]);
    const tx = result.rows[0];

    logger.info('Transaction created in DB', { transactionId: tx.id, merchantId, status: tx.status });

    // Increment counter metric
    transactionsTotalCounter.labels('PENDING', tx.payment_method).inc();

    // 2. Publish PAYMENT.CREATED to Kafka
    await publishEvent('payment-events', 'PAYMENT.CREATED', {
      transactionId: tx.id,
      merchantId: tx.merchant_id,
      amount: Number(tx.amount),
      currency: tx.currency,
      customerEmail: tx.customer_email,
      paymentMethod: tx.payment_method,
      createdAt: tx.created_at
    });

    return res.status(201).json({
      message: 'Payment initiated successfully',
      transaction: tx
    });
  } catch (err: any) {
    logger.error('Error initiating payment', { error: err.message });
    return res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// VERIFY PAYMENT
app.get('/payments/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const merchantId = req.headers['x-merchant-id'] as string;

  if (!id) {
    return res.status(400).json({ error: 'Transaction ID is required' });
  }

  try {
    const sql = 'SELECT * FROM transactions WHERE id = $1 AND merchant_id = $2';
    const result = await query(sql, [id, merchantId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Transaction not found or unauthorized access' });
    }

    return res.json({ transaction: result.rows[0] });
  } catch (err: any) {
    logger.error('Error verifying transaction', { transactionId: id, error: err.message });
    return res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// REFUND PAYMENT
app.post('/payments/:id/refund', async (req: Request, res: Response) => {
  const { id } = req.params;
  const merchantId = req.headers['x-merchant-id'] as string;

  if (!id) {
    return res.status(400).json({ error: 'Transaction ID is required' });
  }

  try {
    // Check if transaction exists and is currently SUCCEEDED
    const fetchSql = 'SELECT * FROM transactions WHERE id = $1 AND merchant_id = $2';
    const fetchResult = await query(fetchSql, [id, merchantId]);

    if (fetchResult.rows.length === 0) {
      return res.status(404).json({ error: 'Transaction not found or unauthorized' });
    }

    const tx = fetchResult.rows[0];
    if (tx.status !== 'SUCCEEDED') {
      return res.status(400).json({ error: `Only transactions with status SUCCEEDED can be refunded. Current status is ${tx.status}` });
    }

    // Update status to REFUNDED
    const updateSql = "UPDATE transactions SET status = 'REFUNDED', updated_at = NOW() WHERE id = $1 RETURNING *";
    const updateResult = await query(updateSql, [id]);
    const updatedTx = updateResult.rows[0];

    logger.info('Refund updated in DB', { transactionId: id, merchantId });

    // Publish refund event to Kafka
    await publishEvent('payment-events', 'PAYMENT.REFUNDED', {
      transactionId: updatedTx.id,
      merchantId: updatedTx.merchant_id,
      amount: Number(updatedTx.amount),
      currency: updatedTx.currency,
      customerEmail: updatedTx.customer_email,
      paymentMethod: updatedTx.payment_method,
      refundedAt: updatedTx.updated_at
    });

    return res.json({
      message: 'Refund processed successfully',
      transaction: updatedTx
    });
  } catch (err: any) {
    logger.error('Error processing refund', { transactionId: id, error: err.message });
    return res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// GET MERCHANT TRANSACTIONS
app.get('/merchants/transactions', async (req: Request, res: Response) => {
  const merchantId = req.headers['x-merchant-id'] as string;
  
  if (!merchantId) {
    return res.status(400).json({ error: 'Merchant ID header is missing' });
  }

  try {
    const sql = 'SELECT * FROM transactions WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT 100';
    const result = await query(sql, [merchantId]);
    return res.json({ transactions: result.rows });
  } catch (err: any) {
    logger.error('Error fetching merchant transactions', { merchantId, error: err.message });
    return res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// REGISTER MERCHANT (Admin route, usually bypasses proxy or handled separately)
app.post('/merchants', async (req: Request, res: Response) => {
  const { id, name, api_key, webhook_url } = req.body;
  if (!id || !name || !api_key) {
    return res.status(400).json({ error: 'Missing id, name, or api_key in request body' });
  }

  try {
    const sql = `
      INSERT INTO merchants (id, name, api_key, webhook_url)
      VALUES ($1, $2, $3, $4)
      RETURNING id, name, webhook_url, status, created_at;
    `;
    const result = await query(sql, [id, name, api_key, webhook_url || null]);
    return res.status(201).json({
      message: 'Merchant registered successfully',
      merchant: result.rows[0]
    });
  } catch (err: any) {
    logger.error('Error registering merchant', { error: err.message });
    return res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

app.listen(PORT, () => {
  logger.info(`Payment Service running on port ${PORT}`);
});

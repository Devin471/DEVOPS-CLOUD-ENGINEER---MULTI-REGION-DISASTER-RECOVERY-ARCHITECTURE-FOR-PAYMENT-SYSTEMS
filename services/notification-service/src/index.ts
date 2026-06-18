import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { Kafka, Consumer } from 'kafkajs';
import logger from './utils/logger';
import { metricsMiddleware, getMetrics, notificationsSentTotal } from './utils/metrics';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8003;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

// Configs
const brokers = (process.env.KAFKA_BROKERS || 'localhost:29092').split(',');

// Kafka Setup
const kafka = new Kafka({
  clientId: 'notification-service',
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
    consumer = kafka.consumer({ groupId: 'notification-service-group' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'payment-events', fromBeginning: false });
    
    logger.info('Kafka Consumer subscribed to payment-events (Notification Service)');
    isKafkaConnected = true;

    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        if (!message.value) return;
        
        try {
          const event = JSON.parse(message.value.toString());
          await dispatchNotifications(event);
        } catch (err: any) {
          logger.error('Error handling Kafka message in Notification', { error: err.message });
        }
      }
    });
  } catch (err: any) {
    logger.error('Kafka consumer initialization failure in Notification', { error: err.message });
    isKafkaConnected = false;
  }
}

initKafka();

async function dispatchNotifications(event: any) {
  const { eventType, data } = event;
  const { transactionId, merchantId, amount, currency, customerEmail, paymentMethod, failureReason } = data;

  if (eventType === 'PAYMENT.SUCCEEDED') {
    logger.info('🔔 Processing success notifications', { transactionId });
    
    // Simulate Email
    logger.info(`📧 [EMAIL ALERT] To: ${customerEmail} | Subject: Payment Receipt for Tx ${transactionId} | Body: Your payment of ${amount} ${currency} via ${paymentMethod} was successful.`);
    notificationsSentTotal.labels('EMAIL', 'SUCCESS').inc();

    // Simulate SMS
    logger.info(`📱 [SMS ALERT] To: Customer | Body: Tx ${transactionId} succeeded. ${amount} ${currency} paid to ${merchantId}.`);
    notificationsSentTotal.labels('SMS', 'SUCCESS').inc();

    // Simulate Webhook to Merchant
    logger.info(`🔌 [WEBHOOK MOCK] Dispatching callback to merchant ${merchantId} | Event: PAYMENT.SUCCEEDED | Payload: ${JSON.stringify({ transactionId, status: 'SUCCEEDED', amount })}`);

  } else if (eventType === 'PAYMENT.FAILED') {
    logger.info('🔔 Processing failure notifications', { transactionId });

    // Simulate Email
    logger.info(`📧 [EMAIL ALERT] To: ${customerEmail} | Subject: Payment Failed for Tx ${transactionId} | Body: Your payment of ${amount} ${currency} failed. Reason: ${failureReason || 'Declined'}`);
    notificationsSentTotal.labels('EMAIL', 'SUCCESS').inc();

    // Simulate Webhook to Merchant
    logger.info(`🔌 [WEBHOOK MOCK] Dispatching callback to merchant ${merchantId} | Event: PAYMENT.FAILED | Payload: ${JSON.stringify({ transactionId, status: 'FAILED', reason: failureReason })}`);

  } else if (eventType === 'PAYMENT.REFUNDED') {
    logger.info('🔔 Processing refund notifications', { transactionId });

    // Simulate Email
    logger.info(`📧 [EMAIL ALERT] To: ${customerEmail} | Subject: Refund Processed for Tx ${transactionId} | Body: A refund of ${amount} ${currency} has been successfully processed to your original payment method.`);
    notificationsSentTotal.labels('EMAIL', 'SUCCESS').inc();

    // Simulate Webhook to Merchant
    logger.info(`🔌 [WEBHOOK MOCK] Dispatching callback to merchant ${merchantId} | Event: PAYMENT.REFUNDED | Payload: ${JSON.stringify({ transactionId, status: 'REFUNDED', amount })}`);
  }
}

// Liveness
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'UP', timestamp: new Date() });
});

// Readiness
app.get('/ready', async (req: Request, res: Response) => {
  const status = isKafkaConnected ? 200 : 503;
  res.status(status).json({
    status: isKafkaConnected ? 'READY' : 'DOWN',
    services: {
      kafka: isKafkaConnected ? 'UP' : 'DOWN'
    }
  });
});

app.get('/metrics', getMetrics);

app.listen(PORT, () => {
  logger.info(`Notification Service running on port ${PORT}`);
});

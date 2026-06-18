import { Kafka, Producer } from 'kafkajs';
import logger from '../utils/logger';
import crypto from 'crypto';

const brokers = (process.env.KAFKA_BROKERS || 'localhost:29092').split(',');

const kafka = new Kafka({
  clientId: 'payment-service',
  brokers,
  retry: {
    initialRetryTime: 300,
    retries: 10
  }
});

let producer: Producer | null = null;

export const connectKafka = async (): Promise<void> => {
  try {
    producer = kafka.producer();
    await producer.connect();
    logger.info('Kafka Producer connected successfully');
  } catch (err: any) {
    logger.error('Failed to connect Kafka Producer', { error: err.message });
  }
};

export const publishEvent = async (topic: string, eventType: string, data: any): Promise<void> => {
  if (!producer) {
    logger.error('Kafka Producer not connected. Cannot publish event.', { eventType });
    return;
  }
  
  const payload = {
    eventId: crypto.randomUUID(),
    eventType,
    timestamp: new Date().toISOString(),
    data
  };

  try {
    await producer.send({
      topic,
      messages: [
        {
          key: data.transactionId || data.merchantId || 'default-key',
          value: JSON.stringify(payload)
        }
      ]
    });
    logger.info('Event published to Kafka', { topic, eventType, key: data.transactionId });
  } catch (err: any) {
    logger.error('Error publishing event to Kafka', { topic, eventType, error: err.message });
    throw err;
  }
};

export const checkKafkaHealth = async (): Promise<boolean> => {
  return producer !== null;
};

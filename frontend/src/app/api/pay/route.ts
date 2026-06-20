import { NextResponse } from 'next/server';
import { isBackendUp, addTransaction, addAuditLog } from '../mockDb';

const GATEWAY_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:8000';
const DEMO_API_KEY = 'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0';

export async function GET() {
  return NextResponse.json({ status: 'ok' });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { amount, currency, customer_email, payment_method } = body;

    if (!(await isBackendUp())) {
      // Simulate real microservices and Kafka events
      const id = `tx_paysecure_${Math.random().toString(16).slice(2, 14)}`;
      const numAmount = Number(amount);
      const isHighValue = numAmount >= 50000;
      const isFraudEmail = customer_email.includes('fraud');
      
      const riskScore = (isFraudEmail || isHighValue) ? '94.00' : '8.00';
      const status = (isFraudEmail || isHighValue) ? 'FAILED' : 'SUCCEEDED';
      const failureReason = status === 'FAILED' 
        ? (isHighValue ? 'Exceeded transactional limit of 50K' : 'Transaction declined by Risk Shield') 
        : null;

      const newTx: any = {
        id,
        merchant_id: 'merch_paysecure_prod_001',
        amount: numAmount.toFixed(2),
        currency: currency || 'INR',
        status,
        customer_email,
        payment_method: (payment_method || 'UPI').toUpperCase(),
        risk_score: riskScore,
        failure_reason: failureReason,
        created_at: new Date().toISOString()
      };

      addTransaction(newTx);

      // Log simulated events
      addAuditLog({
        id: `log_${Math.random()}`,
        service_name: 'api-gateway',
        event_type: 'API.REQUEST',
        event_data: { path: '/api/v1/payments', method: 'POST', amount: numAmount },
        timestamp: new Date().toISOString()
      });

      addAuditLog({
        id: `log_${Math.random()}`,
        service_name: 'payment-service',
        event_type: 'PAYMENT.CREATED',
        event_data: { transactionId: id, amount: numAmount, method: newTx.payment_method },
        timestamp: new Date().toISOString()
      });

      addAuditLog({
        id: `log_${Math.random()}`,
        service_name: 'fraud-service',
        event_type: 'PAYMENT.RISK_EVALUATED',
        event_data: { transactionId: id, riskScore: parseFloat(riskScore), decision: status === 'FAILED' ? 'REJECT' : 'APPROVE' },
        timestamp: new Date().toISOString()
      });

      if (status === 'SUCCEEDED') {
        addAuditLog({
          id: `log_${Math.random()}`,
          service_name: 'audit-service',
          event_type: 'LEDGER.RECORDED',
          event_data: { transactionId: id, status: 'SUCCEEDED' },
          timestamp: new Date().toISOString()
        });

        addAuditLog({
          id: `log_${Math.random()}`,
          service_name: 'notification-service',
          event_type: 'ALERT.SENT',
          event_data: { type: 'EMAIL', recipient: customer_email },
          timestamp: new Date().toISOString()
        });
      }

      return NextResponse.json({
        message: 'Payment initiated successfully',
        transaction: newTx
      }, { status: 201 });
    }

    const response = await fetch(`${GATEWAY_URL}/api/v1/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': DEMO_API_KEY
      },
      body: JSON.stringify({ amount, currency, customer_email, payment_method })
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (err: any) {
    // If backend is configured but fails, fall back to mock
    return NextResponse.json({ error: 'Failed to initiate payment', message: err.message }, { status: 500 });
  }
}

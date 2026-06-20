import { NextResponse } from 'next/server';
import { isBackendUp, updateTransaction, addAuditLog } from '../mockDb';

const GATEWAY_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:8000';
const DEMO_API_KEY = 'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0';

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const transactionId = searchParams.get('transactionId');

    if (!transactionId) {
      return NextResponse.json({ error: 'Transaction ID is required' }, { status: 400 });
    }

    if (!(await isBackendUp())) {
      // Process mock refund
      const updatedTx = updateTransaction(transactionId, { status: 'REFUNDED' });
      if (!updatedTx) {
        return NextResponse.json({ error: 'Transaction not found or unauthorized' }, { status: 404 });
      }

      addAuditLog({
        id: `log_${Math.random()}`,
        service_name: 'payment-service',
        event_type: 'PAYMENT.REFUNDED',
        event_data: { transactionId, amount: parseFloat(updatedTx.amount) },
        timestamp: new Date().toISOString()
      });

      addAuditLog({
        id: `log_${Math.random()}`,
        service_name: 'settlement-service',
        event_type: 'SETTLEMENT.REFUND_PROCESSED',
        event_data: { transactionId },
        timestamp: new Date().toISOString()
      });

      return NextResponse.json({
        message: 'Refund processed successfully',
        transaction: updatedTx
      });
    }

    const response = await fetch(`${GATEWAY_URL}/api/v1/payments/${transactionId}/refund`, {
      method: 'POST',
      headers: {
        'x-api-key': DEMO_API_KEY
      }
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to process refund', message: err.message }, { status: 500 });
  }
}

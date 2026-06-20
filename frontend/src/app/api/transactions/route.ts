import { NextResponse } from 'next/server';
import { isBackendUp, getTransactions } from '../mockDb';

const GATEWAY_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:8000';
const DEMO_API_KEY = 'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0';

export async function GET() {
  try {
    if (!(await isBackendUp())) {
      return NextResponse.json({ transactions: getTransactions() });
    }

    const response = await fetch(`${GATEWAY_URL}/api/v1/merchants/transactions`, {
      method: 'GET',
      headers: {
        'x-api-key': DEMO_API_KEY
      }
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (err: any) {
    // Graceful fallback on any network error
    return NextResponse.json({ transactions: getTransactions() });
  }
}

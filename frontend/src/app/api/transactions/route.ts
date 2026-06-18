import { NextResponse } from 'next/server';

const GATEWAY_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:8000';
const DEMO_API_KEY = 'sk_paysecure_test_51a2b3c4d5e6f7g8h9i0';

export async function GET() {
  try {
    const response = await fetch(`${GATEWAY_URL}/api/v1/merchants/transactions`, {
      method: 'GET',
      headers: {
        'x-api-key': DEMO_API_KEY
      }
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to fetch transactions', message: err.message }, { status: 500 });
  }
}

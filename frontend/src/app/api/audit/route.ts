import { NextResponse } from 'next/server';
import { isBackendUp, getAuditLogs } from '../mockDb';

const AUDIT_SERVICE_URL = 'http://localhost:8005';

export async function GET(request: Request) {
  try {
    if (!(await isBackendUp())) {
      return NextResponse.json({ logs: getAuditLogs() });
    }

    const { searchParams } = new URL(request.url);
    const limit = searchParams.get('limit') || '50';
    const eventType = searchParams.get('eventType') || '';

    let url = `${AUDIT_SERVICE_URL}/audit/logs?limit=${limit}`;
    if (eventType) {
      url += `&eventType=${eventType}`;
    }

    const response = await fetch(url);
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (err: any) {
    // Graceful fallback on network error
    return NextResponse.json({ logs: getAuditLogs() });
  }
}

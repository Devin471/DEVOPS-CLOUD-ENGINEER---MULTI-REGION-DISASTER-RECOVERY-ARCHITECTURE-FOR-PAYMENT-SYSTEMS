export interface Transaction {
  id: string;
  merchant_id: string;
  amount: string;
  currency: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
  customer_email: string;
  payment_method: string;
  risk_score: string;
  failure_reason: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  service_name: string;
  event_type: string;
  event_data: any;
  timestamp: string;
}

// Global state container to persist across HMR / reload in Next.js development server
const globalForMock = global as unknown as {
  mockTransactions: Transaction[];
  mockAuditLogs: AuditLog[];
};

if (!globalForMock.mockTransactions) {
  globalForMock.mockTransactions = [
    {
      id: 'tx_paysecure_8b21c456a7d9',
      merchant_id: 'merch_paysecure_prod_001',
      amount: '1250.00',
      currency: 'INR',
      status: 'SUCCEEDED',
      customer_email: 'alice.smith@gmail.com',
      payment_method: 'UPI',
      risk_score: '8.00',
      failure_reason: null,
      created_at: new Date(Date.now() - 3600000 * 2).toISOString(), // 2 hours ago
    },
    {
      id: 'tx_paysecure_3c92e104f6a1',
      merchant_id: 'merch_paysecure_prod_001',
      amount: '450.00',
      currency: 'INR',
      status: 'FAILED',
      customer_email: 'fraud-blacklist-attacker@attacker.com',
      payment_method: 'CARD',
      risk_score: '94.00',
      failure_reason: 'Transaction declined by Risk Shield',
      created_at: new Date(Date.now() - 3600000).toISOString(), // 1 hour ago
    },
    {
      id: 'tx_paysecure_9f83a215d4e2',
      merchant_id: 'merch_paysecure_prod_001',
      amount: '750.00',
      currency: 'INR',
      status: 'SUCCEEDED',
      customer_email: 'customer@example.com',
      payment_method: 'UPI',
      risk_score: '12.00',
      failure_reason: null,
      created_at: new Date(Date.now() - 600000).toISOString(), // 10 minutes ago
    }
  ];
}

if (!globalForMock.mockAuditLogs) {
  globalForMock.mockAuditLogs = [
    {
      id: 'log_01',
      service_name: 'api-gateway',
      event_type: 'API.REQUEST',
      event_data: { path: '/api/v1/payments', method: 'POST', ip: '127.0.0.1' },
      timestamp: new Date(Date.now() - 602000).toISOString()
    },
    {
      id: 'log_02',
      service_name: 'payment-service',
      event_type: 'PAYMENT.CREATED',
      event_data: { transactionId: 'tx_paysecure_9f83a215d4e2', amount: 750, method: 'UPI' },
      timestamp: new Date(Date.now() - 601000).toISOString()
    },
    {
      id: 'log_03',
      service_name: 'fraud-service',
      event_type: 'PAYMENT.RISK_EVALUATED',
      event_data: { transactionId: 'tx_paysecure_9f83a215d4e2', riskScore: 12, decision: 'APPROVE' },
      timestamp: new Date(Date.now() - 600500).toISOString()
    },
    {
      id: 'log_04',
      service_name: 'audit-service',
      event_type: 'LEDGER.RECORDED',
      event_data: { transactionId: 'tx_paysecure_9f83a215d4e2', status: 'SUCCEEDED' },
      timestamp: new Date(Date.now() - 600000).toISOString()
    }
  ];
}

export function getTransactions() {
  return globalForMock.mockTransactions;
}

export function addTransaction(tx: Transaction) {
  globalForMock.mockTransactions.unshift(tx);
}

export function updateTransaction(id: string, updates: Partial<Transaction>) {
  const index = globalForMock.mockTransactions.findIndex(t => t.id === id);
  if (index !== -1) {
    globalForMock.mockTransactions[index] = {
      ...globalForMock.mockTransactions[index],
      ...updates
    };
    return globalForMock.mockTransactions[index];
  }
  return null;
}

export function getAuditLogs() {
  return globalForMock.mockAuditLogs;
}

export function addAuditLog(log: AuditLog) {
  globalForMock.mockAuditLogs.unshift(log);
}

// Function to dynamically check if the real backend is reachable
export async function isBackendUp(): Promise<boolean> {
  const gatewayUrl = process.env.PAYMENT_SERVICE_URL || 'http://localhost:8000';
  try {
    const res = await fetch(`${gatewayUrl}/health`, { signal: AbortSignal.timeout(500) });
    return res.ok;
  } catch {
    return false;
  }
}

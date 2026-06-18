"use client";

import React, { useState, useEffect } from 'react';

interface Transaction {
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

interface AuditLog {
  id: string;
  service_name: string;
  event_type: string;
  event_data: any;
  timestamp: string;
}

export default function Dashboard() {
  const [activeTab, setActiveTab] = useState<'sandbox' | 'merchant' | 'ops'>('sandbox');
  
  // Data States
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [healthStatus, setHealthStatus] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  
  // Form States
  const [amount, setAmount] = useState<string>('750.00');
  const [email, setEmail] = useState<string>('customer@example.com');
  const [method, setMethod] = useState<string>('UPI');
  const [vpa, setVpa] = useState<string>('paysecure@upi');
  const [cardNumber, setCardNumber] = useState<string>('4111 2222 3333 4444');
  const [cardExpiry, setCardExpiry] = useState<string>('12/28');
  const [cardCvv, setCardCvv] = useState<string>('123');
  
  // Checkout Processing States
  const [checkoutStep, setCheckoutStep] = useState<number>(0); // 0: Idle, 1: API Gateway (Route Limiting & Auth), 2: Fraud Evaluation (Risk Checks), 3: Notification & Ledgering, 4: Complete
  const [checkoutStatus, setCheckoutStatus] = useState<'SUCCESS' | 'FAILED' | 'ERROR' | null>(null);
  const [checkoutError, setCheckoutError] = useState<string>('');
  const [newTxDetails, setNewTxDetails] = useState<any>(null);

  // DR Operations States
  const [primaryRegion, setPrimaryRegion] = useState<'MUMBAI' | 'HYDERABAD'>('MUMBAI');
  const [chaosDbSplitBrain, setChaosDbSplitBrain] = useState<boolean>(false);
  const [chaosKafkaPartition, setChaosKafkaPartition] = useState<boolean>(false);
  const [simulatedMetrics, setSimulatedMetrics] = useState({
    activeUsers: 48,
    throughput: 12.4, // TPS
    replicationLag: 380, // ms
    uptime: 99.99
  });

  // Pull data on page load & poll
  const fetchData = async () => {
    try {
      // Fetch Transactions
      const txRes = await fetch('/api/transactions');
      if (txRes.ok) {
        const txData = await txRes.json();
        setTransactions(txData.transactions || []);
      }

      // Fetch Audit Logs
      const logRes = await fetch('/api/audit?limit=25');
      if (logRes.ok) {
        const logData = await logRes.json();
        setAuditLogs(logData.logs || []);
      }

      // Fetch Health Check Statuses
      const healthRes = await fetch('/api/health');
      if (healthRes.ok) {
        const healthData = await healthRes.json();
        setHealthStatus(healthData);
      }
    } catch (err) {
      console.error("Error fetching gateway data", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000); // Poll every 4 seconds
    return () => clearInterval(interval);
  }, []);

  // Sandbox Quick Fill Profile selectors
  const fillProfile = (profileType: 'success' | 'fraud' | 'limit') => {
    if (profileType === 'success') {
      setAmount('1250.00');
      setEmail('alice.smith@gmail.com');
      setMethod('UPI');
      setVpa('alice@okaxis');
    } else if (profileType === 'fraud') {
      setAmount('450.00');
      setEmail('fraud-blacklist-attacker@attacker.com');
      setMethod('CARD');
      setCardNumber('4111 0000 9999 8888');
    } else if (profileType === 'limit') {
      setAmount('75000.00');
      setEmail('merchant.buying.server@gmail.com');
      setMethod('NETBANKING');
    }
  };

  // Submit Payment Sandbox
  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    setCheckoutStatus(null);
    setNewTxDetails(null);
    setCheckoutStep(1); // Gateway Routing

    // Step 1: Gateway Routing & Validation simulation
    await new Promise(resolve => setTimeout(resolve, 1200));
    
    try {
      const res = await fetch('/api/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: parseFloat(amount),
          currency: 'INR',
          customer_email: email,
          payment_method: method
        })
      });

      const data = await res.json();
      
      if (!res.ok) {
        setCheckoutStep(4);
        setCheckoutStatus('ERROR');
        setCheckoutError(data.error || 'API Gateway Error');
        return;
      }

      const initiatedTx = data.transaction;
      setNewTxDetails(initiatedTx);

      // Step 2: Kafka Event & Fraud Service Analysis simulation
      setCheckoutStep(2);
      await new Promise(resolve => setTimeout(resolve, 1500));

      // Fetch transaction actual outcome from Postgres (polled via API)
      const outcomeRes = await fetch(`/api/pay`); // we'll use list and lookup
      const txCheckRes = await fetch(`/api/transactions`);
      if (txCheckRes.ok) {
        const txCheckData = await txCheckRes.json();
        const finalTx = txCheckData.transactions.find((t: any) => t.id === initiatedTx.id);
        
        if (finalTx) {
          setNewTxDetails(finalTx);
          // Step 3: Notification Service Alerts & Settlement simulation
          setCheckoutStep(3);
          await new Promise(resolve => setTimeout(resolve, 1000));
          
          setCheckoutStep(4);
          if (finalTx.status === 'SUCCEEDED') {
            setCheckoutStatus('SUCCESS');
          } else {
            setCheckoutStatus('FAILED');
            setCheckoutError(finalTx.failure_reason || 'Transaction declined by Risk Shield');
          }
        } else {
          setCheckoutStep(4);
          setCheckoutStatus('ERROR');
          setCheckoutError('Transaction timed out in event mesh');
        }
      }
      
      fetchData(); // refresh list
    } catch (err: any) {
      setCheckoutStep(4);
      setCheckoutStatus('ERROR');
      setCheckoutError(err.message || 'Network Timeout');
    }
  };

  // Request Refund
  const handleRefund = async (txId: string) => {
    try {
      const res = await fetch(`/api/refund?transactionId=${txId}`, {
        method: 'POST'
      });
      if (res.ok) {
        fetchData();
        alert('Refund request dispatched to Settlement processor!');
      } else {
        const data = await res.json();
        alert(`Refund failed: ${data.error || 'Internal error'}`);
      }
    } catch (err: any) {
      alert(`Refund error: ${err.message}`);
    }
  };

  // Chaos Actions
  const toggleRegionFailover = () => {
    if (primaryRegion === 'MUMBAI') {
      setPrimaryRegion('HYDERABAD');
      setSimulatedMetrics(prev => ({ ...prev, replicationLag: 1200, throughput: 11.2 }));
      setTimeout(() => {
        setSimulatedMetrics(prev => ({ ...prev, replicationLag: 12, throughput: 12.8 }));
      }, 3000);
    } else {
      setPrimaryRegion('MUMBAI');
      setSimulatedMetrics(prev => ({ ...prev, replicationLag: 380 }));
    }
  };

  // KPI Calculations
  const successfulTx = transactions.filter(t => t.status === 'SUCCEEDED');
  const totalVolume = successfulTx.reduce((sum, t) => sum + parseFloat(t.amount), 0);
  const successRate = transactions.length > 0 
    ? ((transactions.filter(t => t.status === 'SUCCEEDED').length / transactions.filter(t => t.status !== 'PENDING').length) * 100).toFixed(1)
    : '100.0';

  return (
    <div className="min-h-screen bg-[#07090e] text-[#e2e8f0] font-sans antialiased selection:bg-indigo-500 selection:text-white">
      {/* GLOW BACKGROUND EFFECT */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-violet-600/10 rounded-full blur-[120px] pointer-events-none"></div>

      {/* HEADER SECTION */}
      <header className="border-b border-[#1b253b] bg-[#0c1220]/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-tr from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <div>
              <span className="font-bold text-lg text-white tracking-wide">PaySecure</span>
              <span className="text-xs bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 font-semibold px-2 py-0.5 rounded-full ml-2">GATEWAY DR V2.0</span>
            </div>
          </div>

          {/* TAB SELECTION */}
          <nav className="flex space-x-1 bg-[#121c30] p-1 rounded-xl border border-[#1e2d4a]">
            <button
              onClick={() => setActiveTab('sandbox')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-300 ${
                activeTab === 'sandbox' 
                  ? 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-600/10' 
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <span>Payment Sandbox</span>
            </button>
            <button
              onClick={() => setActiveTab('merchant')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-300 ${
                activeTab === 'merchant' 
                  ? 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-600/10' 
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 002 2h2a2 2 0 002-2z" />
              </svg>
              <span>Merchant Analytics</span>
            </button>
            <button
              onClick={() => setActiveTab('ops')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-300 ${
                activeTab === 'ops' 
                  ? 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-600/10' 
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
              </svg>
              <span>DR Ops Control</span>
            </button>
          </nav>

          {/* REAL TIME SYSTEM STATUS LED */}
          <div className="flex items-center space-x-3 bg-[#11192e] border border-[#1b253b] px-3.5 py-1.5 rounded-full">
            <span className="relative flex h-2 w-2">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                healthStatus?.status === 'HEALTHY' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}></span>
              <span className={`relative inline-flex rounded-full h-2 w-2 ${
                healthStatus?.status === 'HEALTHY' ? 'bg-emerald-500' : 'bg-amber-500'
              }`}></span>
            </span>
            <span className="text-xs font-medium text-slate-300 tracking-wider">
              {healthStatus?.status === 'HEALTHY' ? 'SYSTEMS ACTIVE' : 'DEGRADED STATUS'}
            </span>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* ========================================================================= */}
        {/* TAB 1: SANDBOX CHECKOUT TERMINAL */}
        {/* ========================================================================= */}
        {activeTab === 'sandbox' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left Hand: Fill Profiles & Custom payment form */}
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"></div>
                <h2 className="text-xl font-semibold text-white mb-2">Transaction Simulation Engine</h2>
                <p className="text-sm text-[#94a3b8] mb-6">Select a pre-configured scenario profile to test specific event-driven policies, or configure transaction payloads manually.</p>

                {/* Profiles cards */}
                <div className="grid grid-cols-3 gap-4 mb-6">
                  <button
                    onClick={() => fillProfile('success')}
                    className="p-3 bg-[#11192e] border border-[#1b253b] hover:border-emerald-500/50 hover:bg-[#122230]/40 rounded-xl text-left transition duration-200 group"
                  >
                    <div className="text-xs font-semibold text-emerald-400 mb-1 flex items-center justify-between">
                      <span>Standard Success</span>
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
                    </div>
                    <p className="text-[11px] text-[#94a3b8] group-hover:text-slate-300">Clean route, standard risk checks, instant audit entry.</p>
                  </button>

                  <button
                    onClick={() => fillProfile('fraud')}
                    className="p-3 bg-[#11192e] border border-[#1b253b] hover:border-rose-500/50 hover:bg-[#251b27]/40 rounded-xl text-left transition duration-200 group"
                  >
                    <div className="text-xs font-semibold text-rose-400 mb-1 flex items-center justify-between">
                      <span>Risk Blacklist</span>
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400"></span>
                    </div>
                    <p className="text-[11px] text-[#94a3b8] group-hover:text-slate-300">Triggers Fraud Detection Service to fail transaction based on email score.</p>
                  </button>

                  <button
                    onClick={() => fillProfile('limit')}
                    className="p-3 bg-[#11192e] border border-[#1b253b] hover:border-amber-500/50 hover:bg-[#27211b]/40 rounded-xl text-left transition duration-200 group"
                  >
                    <div className="text-xs font-semibold text-amber-400 mb-1 flex items-center justify-between">
                      <span>Value Threshold</span>
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
                    </div>
                    <p className="text-[11px] text-[#94a3b8] group-hover:text-slate-300">Exceeds 50K transactional limit, forcing structural fraud check reject.</p>
                  </button>
                </div>

                <form onSubmit={handleCheckout} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">Amount (INR)</label>
                      <input
                        type="text"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="w-full bg-[#121a2c] border border-[#1e2d4a] rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 text-sm font-mono"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">Customer Email</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full bg-[#121a2c] border border-[#1e2d4a] rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 text-sm"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">Payment Method</label>
                    <div className="grid grid-cols-3 gap-3">
                      {['UPI', 'CARD', 'NETBANKING'].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMethod(m)}
                          className={`py-2 px-3 text-sm font-semibold rounded-xl border transition-all duration-200 ${
                            method === m 
                              ? 'bg-indigo-600/25 border-indigo-500 text-white' 
                              : 'bg-[#11192e] border-[#1b253b] text-[#94a3b8] hover:text-white'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  {method === 'UPI' && (
                    <div className="animate-fadeIn">
                      <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">UPI ID (VPA)</label>
                      <input
                        type="text"
                        value={vpa}
                        onChange={(e) => setVpa(e.target.value)}
                        className="w-full bg-[#121a2c] border border-[#1e2d4a] rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 text-sm font-mono"
                        placeholder="username@bank"
                      />
                    </div>
                  )}

                  {method === 'CARD' && (
                    <div className="space-y-4 animate-fadeIn">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">Card Number</label>
                        <input
                          type="text"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          className="w-full bg-[#121a2c] border border-[#1e2d4a] rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 text-sm font-mono"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">Expiration Date</label>
                          <input
                            type="text"
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(e.target.value)}
                            className="w-full bg-[#121a2c] border border-[#1e2d4a] rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 text-sm font-mono"
                            placeholder="MM/YY"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">CVV / CVN</label>
                          <input
                            type="password"
                            value={cardCvv}
                            onChange={(e) => setCardCvv(e.target.value)}
                            maxLength={3}
                            className="w-full bg-[#121a2c] border border-[#1e2d4a] rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 text-sm font-mono"
                            placeholder="•••"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {method === 'NETBANKING' && (
                    <div className="animate-fadeIn">
                      <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">Select Bank Institution</label>
                      <select className="w-full bg-[#121a2c] border border-[#1e2d4a] rounded-xl py-2.5 px-3 text-white focus:outline-none focus:border-indigo-500 text-sm">
                        <option>State Bank of India (SBI)</option>
                        <option>HDFC Bank</option>
                        <option>ICICI Bank</option>
                        <option>Axis Bank</option>
                      </select>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={checkoutStep > 0 && checkoutStep < 4}
                    className="w-full bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white font-bold py-3 rounded-xl transition duration-200 shadow-lg shadow-indigo-600/15 disabled:opacity-50 flex items-center justify-center space-x-2"
                  >
                    <span>Authorize Transaction</span>
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                  </button>
                </form>
              </div>
            </div>

            {/* Right Hand: Interactive Pipeline Monitor */}
            <div className="lg:col-span-5">
              <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl h-full flex flex-col justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-white mb-2">Replication Pipeline Monitor</h2>
                  <p className="text-sm text-[#94a3b8] mb-6">Trace operations synchronously as events flow downstream through Kafka partitions.</p>
                  
                  {/* Step Visualizers */}
                  <div className="space-y-6">
                    {/* STEP 1: API GATEWAY */}
                    <div className="flex items-start space-x-4">
                      <div className="relative flex items-center justify-center mt-0.5">
                        <div className={`h-8 w-8 rounded-full border flex items-center justify-center transition duration-300 font-semibold text-sm ${
                          checkoutStep >= 1 ? 'bg-indigo-500/10 border-indigo-500 text-indigo-400' : 'bg-[#11192e] border-[#1b253b] text-slate-500'
                        }`}>
                          {checkoutStep > 1 ? '✓' : '1'}
                        </div>
                        {checkoutStep >= 1 && <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-indigo-500 animate-ping"></span>}
                      </div>
                      <div>
                        <h4 className={`text-sm font-semibold transition ${checkoutStep >= 1 ? 'text-white' : 'text-slate-500'}`}>API Gateway Proxy Shield</h4>
                        <p className="text-xs text-[#94a3b8]">Performs JWT validations, rate-limiting evaluations, and parses merchant credentials.</p>
                        {checkoutStep === 1 && <span className="text-[10px] text-indigo-400 font-mono">Routing to payment-service...</span>}
                      </div>
                    </div>

                    {/* STEP 2: EVENT SHIELD & FRAUD CHECK */}
                    <div className="flex items-start space-x-4">
                      <div className="relative flex items-center justify-center mt-0.5">
                        <div className={`h-8 w-8 rounded-full border flex items-center justify-center transition duration-300 font-semibold text-sm ${
                          checkoutStep >= 2 ? 'bg-indigo-500/10 border-indigo-500 text-indigo-400' : 'bg-[#11192e] border-[#1b253b] text-slate-500'
                        }`}>
                          {checkoutStep > 2 ? '✓' : '2'}
                        </div>
                        {checkoutStep === 2 && <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-indigo-500 animate-ping"></span>}
                      </div>
                      <div>
                        <h4 className={`text-sm font-semibold transition ${checkoutStep >= 2 ? 'text-white' : 'text-slate-500'}`}>Kafka Mesh & Fraud Analyzer</h4>
                        <p className="text-xs text-[#94a3b8]">Publishes PAYMENT.CREATED event. Fraud Detection Service consumes, analyzes logs, and calculates risk scores.</p>
                        {checkoutStep === 2 && <span className="text-[10px] text-indigo-400 font-mono">Screening risk payload & calculating threat levels...</span>}
                        {checkoutStep > 2 && newTxDetails?.risk_score && (
                          <span className="text-[10px] block mt-0.5 bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono w-max">
                            Risk Evaluated: {Number(newTxDetails.risk_score).toFixed(0)}% Threat Index
                          </span>
                        )}
                      </div>
                    </div>

                    {/* STEP 3: COMPLIANCE LOGS & WEBHOOKS */}
                    <div className="flex items-start space-x-4">
                      <div className="relative flex items-center justify-center mt-0.5">
                        <div className={`h-8 w-8 rounded-full border flex items-center justify-center transition duration-300 font-semibold text-sm ${
                          checkoutStep >= 3 ? 'bg-indigo-500/10 border-indigo-500 text-indigo-400' : 'bg-[#11192e] border-[#1b253b] text-slate-500'
                        }`}>
                          {checkoutStep > 3 ? '✓' : '3'}
                        </div>
                        {checkoutStep === 3 && <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-indigo-500 animate-ping"></span>}
                      </div>
                      <div>
                        <h4 className={`text-sm font-semibold transition ${checkoutStep >= 3 ? 'text-white' : 'text-slate-500'}`}>Audits & Notification Delivery</h4>
                        <p className="text-xs text-[#94a3b8]">Audit logs saved to immutable DB. Notifications Service simulates email updates and dispatches webhooks.</p>
                        {checkoutStep === 3 && <span className="text-[10px] text-indigo-400 font-mono">Writing ledger blocks & alerts...</span>}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Outcome Alerts */}
                <div className="mt-8">
                  {checkoutStep === 4 && checkoutStatus === 'SUCCESS' && (
                    <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 flex items-start space-x-3 animate-fadeIn">
                      <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <div>
                        <h4 className="font-bold text-sm text-emerald-300">Transaction Authorized</h4>
                        <p className="text-xs mt-0.5 text-emerald-400/80">ID: {newTxDetails?.id}</p>
                        <p className="text-xs mt-1 text-slate-400">Total charge: {newTxDetails?.amount} INR. Audit logs committed successfully.</p>
                      </div>
                    </div>
                  )}

                  {checkoutStep === 4 && checkoutStatus === 'FAILED' && (
                    <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 flex items-start space-x-3 animate-fadeIn">
                      <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      <div>
                        <h4 className="font-bold text-sm text-rose-300">Transaction Blocked (Risk Trigger)</h4>
                        <p className="text-xs mt-0.5 text-rose-400/80">ID: {newTxDetails?.id || 'N/A'}</p>
                        <p className="text-xs mt-1 text-slate-400">{checkoutError}</p>
                      </div>
                    </div>
                  )}

                  {checkoutStep === 4 && checkoutStatus === 'ERROR' && (
                    <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400 flex items-start space-x-3 animate-fadeIn">
                      <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      <div>
                        <h4 className="font-bold text-sm text-amber-300">Connection Intercept Error</h4>
                        <p className="text-xs mt-1 text-slate-400">{checkoutError}</p>
                      </div>
                    </div>
                  )}

                  {checkoutStep === 0 && (
                    <div className="p-4 bg-[#11192e] border border-[#1b253b] rounded-xl text-[#94a3b8] text-center py-8">
                      <p className="text-sm">Initiate a payment simulation to monitor microservice communications.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: MERCHANT ANALYTICS CONSOLE */}
        {/* ========================================================================= */}
        {activeTab === 'merchant' && (
          <div className="space-y-6">
            {/* KPI metrics row */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl relative overflow-hidden group">
                <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-emerald-500 to-teal-400"></div>
                <span className="text-xs font-semibold uppercase text-slate-400 tracking-wider">Settled Payout Vol</span>
                <h3 className="text-2xl font-bold text-white mt-2 font-mono">₹{totalVolume.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</h3>
                <p className="text-xs text-slate-500 mt-1">Sum of all successful checkout conversions</p>
              </div>

              <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-indigo-500 to-violet-500"></div>
                <span className="text-xs font-semibold uppercase text-slate-400 tracking-wider">Conversion Success Rate</span>
                <h3 className="text-2xl font-bold text-white mt-2 font-mono">{successRate}%</h3>
                <p className="text-xs text-slate-500 mt-1">Excluded pending; SLA target 99.9%</p>
              </div>

              <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-amber-500 to-orange-500"></div>
                <span className="text-xs font-semibold uppercase text-slate-400 tracking-wider">Total Scans Initiated</span>
                <h3 className="text-2xl font-bold text-white mt-2 font-mono">{transactions.length}</h3>
                <p className="text-xs text-slate-500 mt-1">Lifetime checkout requests routed</p>
              </div>

              <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-rose-500 to-pink-500"></div>
                <span className="text-xs font-semibold uppercase text-slate-400 tracking-wider">Declined Threats Blocked</span>
                <h3 className="text-2xl font-bold text-white mt-2 font-mono text-rose-400">{transactions.filter(t => t.status === 'FAILED').length}</h3>
                <p className="text-xs text-slate-500 mt-1">Intercepted by risk blacklist scoring</p>
              </div>
            </div>

            {/* LIVE STREAM LIST */}
            <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-lg font-semibold text-white">Live Transactions Stream</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Real-time ledger updates reflecting database records.</p>
                </div>
                <button
                  onClick={fetchData}
                  className="bg-[#121c30] border border-[#1e2d4a] hover:bg-[#1a2844] hover:text-white text-slate-300 font-semibold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1.5 transition"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H18.25" />
                  </svg>
                  <span>Sync Ledger</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[#1b253b] text-[#94a3b8] font-medium text-xs uppercase tracking-wider">
                      <th className="pb-3 pl-4">Transaction ID</th>
                      <th className="pb-3">Customer Email</th>
                      <th className="pb-3 text-right">Amount (INR)</th>
                      <th className="pb-3 pl-8">Method</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3 text-center">Risk Index</th>
                      <th className="pb-3 pr-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#131b2e]">
                    {transactions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[#94a3b8]">
                          No records found. Visit the Payment Sandbox tab to initiate transactions.
                        </td>
                      </tr>
                    ) : (
                      transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#10192e]/40 transition duration-150">
                          <td className="py-4 pl-4 font-mono text-xs text-slate-300 font-semibold">{tx.id}</td>
                          <td className="py-4 text-[#e2e8f0]">{tx.customer_email}</td>
                          <td className="py-4 text-right font-mono text-white font-semibold">₹{parseFloat(tx.amount).toFixed(2)}</td>
                          <td className="py-4 pl-8"><span className="text-xs bg-slate-800 text-slate-300 font-medium px-2 py-0.5 rounded-full">{tx.payment_method}</span></td>
                          <td className="py-4">
                            {tx.status === 'SUCCEEDED' && <span className="text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-semibold px-2.5 py-0.5 rounded-full">SUCCEEDED</span>}
                            {tx.status === 'PENDING' && <span className="text-xs bg-amber-500/10 border border-amber-500/30 text-amber-400 font-semibold px-2.5 py-0.5 rounded-full">PENDING</span>}
                            {tx.status === 'FAILED' && <span className="text-xs bg-rose-500/10 border border-rose-500/30 text-rose-400 font-semibold px-2.5 py-0.5 rounded-full" title={tx.failure_reason || ''}>FAILED</span>}
                            {tx.status === 'REFUNDED' && <span className="text-xs bg-sky-500/10 border border-sky-500/30 text-sky-400 font-semibold px-2.5 py-0.5 rounded-full">REFUNDED</span>}
                          </td>
                          <td className="py-4 text-center">
                            <span className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded ${
                              parseFloat(tx.risk_score) >= 80 ? 'text-rose-400 bg-rose-500/10' :
                              parseFloat(tx.risk_score) >= 50 ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400 bg-slate-800'
                            }`}>
                              {parseFloat(tx.risk_score).toFixed(0)}%
                            </span>
                          </td>
                          <td className="py-4 pr-4 text-center">
                            {tx.status === 'SUCCEEDED' ? (
                              <button
                                onClick={() => handleRefund(tx.id)}
                                className="bg-rose-500/10 hover:bg-rose-500 text-rose-400 hover:text-white border border-rose-500/30 font-semibold px-2.5 py-1 rounded text-[11px] transition"
                              >
                                Refund
                              </button>
                            ) : (
                              <span className="text-slate-500 text-[11px]">-</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: DR & CHAOS ENGINEERING OPERATIONS CONTROL */}
        {/* ========================================================================= */}
        {activeTab === 'ops' && (
          <div className="space-y-8 animate-fadeIn">
            {/* Regional Replication Topo */}
            <div className="bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl relative overflow-hidden">
              <h2 className="text-xl font-semibold text-white mb-2">DR Multi-Region Replication Topology</h2>
              <p className="text-sm text-[#94a3b8] mb-6">Visual mapping of RBI and PCI-DSS compliant active-active setup spanning AWS Indian Regions.</p>
              
              <div className="grid grid-cols-1 lg:grid-cols-11 gap-6 items-center">
                {/* Mumbai */}
                <div className={`lg:col-span-4 p-5 rounded-xl border relative transition ${
                  primaryRegion === 'MUMBAI' ? 'bg-[#121d33]/50 border-indigo-500 shadow-md shadow-indigo-600/5' : 'bg-[#101524] border-[#1e2d4a] opacity-80'
                }`}>
                  {primaryRegion === 'MUMBAI' && (
                    <span className="absolute -top-2.5 left-4 bg-indigo-500 text-white font-bold text-[9px] px-2 py-0.5 rounded uppercase tracking-wider">PRIMARY ACTIVE</span>
                  )}
                  <h3 className="font-bold text-white text-md">AWS AP-SOUTH-1</h3>
                  <p className="text-xs text-indigo-400 font-mono mt-0.5">Mumbai, India</p>

                  <div className="mt-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">EKS Cluster Liveness:</span>
                      <span className="text-emerald-400 font-semibold">100% (Ready)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Aurora DB Mode:</span>
                      <span className="text-emerald-400 font-semibold">Writer Node</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Traffic Share:</span>
                      <span className="text-white font-bold font-mono">{primaryRegion === 'MUMBAI' ? '100%' : '0%'}</span>
                    </div>
                  </div>
                </div>

                {/* Connection arrows */}
                <div className="lg:col-span-3 flex flex-col items-center justify-center p-4">
                  <span className="text-slate-400 text-xs font-semibold mb-2">Cross-Region Mirroring</span>
                  
                  {/* Visual moving line */}
                  <div className="w-full h-1 bg-[#1a2845] relative rounded-full overflow-hidden">
                    <div className="absolute inset-y-0 w-8 bg-gradient-to-r from-transparent via-indigo-500 to-transparent animate-shimmer" style={{ animationDuration: '2s' }}></div>
                  </div>

                  <div className="mt-3 space-y-1 text-center font-mono text-[11px]">
                    <span className="block text-emerald-400">Aurora Storage Sync: IN-SYNC</span>
                    <span className="block text-slate-400">Replication Lag: <b className="text-indigo-400">{simulatedMetrics.replicationLag}ms</b></span>
                  </div>
                </div>

                {/* Hyderabad */}
                <div className={`lg:col-span-4 p-5 rounded-xl border relative transition ${
                  primaryRegion === 'HYDERABAD' ? 'bg-[#121d33]/50 border-indigo-500 shadow-md shadow-indigo-600/5' : 'bg-[#101524] border-[#1e2d4a] opacity-80'
                }`}>
                  {primaryRegion === 'HYDERABAD' && (
                    <span className="absolute -top-2.5 left-4 bg-indigo-500 text-white font-bold text-[9px] px-2 py-0.5 rounded uppercase tracking-wider">PRIMARY ACTIVE</span>
                  )}
                  <h3 className="font-bold text-white text-md">AWS AP-SOUTH-2</h3>
                  <p className="text-xs text-indigo-400 font-mono mt-0.5">Hyderabad, India</p>

                  <div className="mt-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">EKS Cluster Liveness:</span>
                      <span className="text-emerald-400 font-semibold">100% (Hot-Standby)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Aurora DB Mode:</span>
                      <span className="text-white font-semibold">{primaryRegion === 'HYDERABAD' ? 'Promoted Writer' : 'Reader Replica'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Traffic Share:</span>
                      <span className="text-white font-bold font-mono">{primaryRegion === 'HYDERABAD' ? '100%' : '0%'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* CHAOS TRIGGERS PANEL */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl">
                <h3 className="text-lg font-semibold text-white mb-2">DR Playbook Chaos Simulators</h3>
                <p className="text-xs text-[#94a3b8] mb-6">Perform drills on real-world failover scenarios. Simulates network partitions, DNS routing modifications, and database promotion.</p>

                <div className="grid grid-cols-2 gap-4">
                  <button
                    onClick={toggleRegionFailover}
                    className="p-4 bg-[#11192e] border border-[#1b253b] hover:border-indigo-500/50 hover:bg-[#1a2033] rounded-xl text-left transition duration-200"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-semibold text-white">Region Failure (Route53 DNS)</span>
                      <svg className="w-5 h-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    </div>
                    <p className="text-[11px] text-[#94a3b8]">Simulate primary EKS region failure. Forces Route53 records to point to Hyderabad hot-standby (RTO &lt; 5m).</p>
                  </button>

                  <button
                    onClick={() => setChaosDbSplitBrain(!chaosDbSplitBrain)}
                    className={`p-4 border rounded-xl text-left transition duration-200 ${
                      chaosDbSplitBrain 
                        ? 'bg-rose-500/10 border-rose-500/50 hover:bg-rose-500/15' 
                        : 'bg-[#11192e] border-[#1b253b] hover:border-rose-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-semibold text-white">Database Split-Brain</span>
                      <svg className="w-5 h-5 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                    </div>
                    <p className="text-[11px] text-[#94a3b8]">Simulate network partition causing both Mumbai and Hyderabad to act as database writers. Tests conflict resolution logic.</p>
                  </button>

                  <button
                    onClick={() => setChaosKafkaPartition(!chaosKafkaPartition)}
                    className={`p-4 border rounded-xl text-left transition duration-200 ${
                      chaosKafkaPartition 
                        ? 'bg-rose-500/10 border-rose-500/50 hover:bg-rose-500/15' 
                        : 'bg-[#11192e] border-[#1b253b] hover:border-amber-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-semibold text-white">Kafka Partition Failover</span>
                      <svg className="w-5 h-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
                      </svg>
                    </div>
                    <p className="text-[11px] text-[#94a3b8]">Mock broker cluster isolation forcing partition re-assignment and replica broker elevations to prevent pipeline lag.</p>
                  </button>

                  <button
                    onClick={() => {
                      alert('Injected peak-load test sequence. 50 virtual transaction payments spawned.');
                      // Call /api/pay multiple times in loop
                      for (let i = 0; i < 5; i++) {
                        fetch('/api/pay', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            amount: 100 * (i + 1),
                            currency: 'INR',
                            customer_email: `load-test-${i}@example.com`,
                            payment_method: 'UPI'
                          })
                        });
                      }
                      setTimeout(fetchData, 1500);
                    }}
                    className="p-4 bg-[#11192e] border border-[#1b253b] hover:border-emerald-500/50 hover:bg-[#152723]/40 rounded-xl text-left transition duration-200"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-semibold text-white">Peak Load Payouts (HPA)</span>
                      <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 002 2h2a2 2 0 002-2z" />
                      </svg>
                    </div>
                    <p className="text-[11px] text-[#94a3b8]">Inject concurrent transaction batch payload. Demonstrates Kubernetes Horizontal Pod Autoscaler scaling EKS nodes.</p>
                  </button>
                </div>
              </div>

              {/* LIVE COMPLIANCE AUDIT FEED */}
              <div className="lg:col-span-5 bg-[#0c1220] border border-[#1e2d4a] rounded-2xl p-6 shadow-xl flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-white mb-1">Compliance Audit Logs</h3>
                  <p className="text-xs text-slate-400 mb-4">Immutable logs collected from the Audit Microservice.</p>

                  <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 font-mono text-[11px]">
                    {auditLogs.length === 0 ? (
                      <div className="text-slate-500 text-center py-12">No audit trails registered.</div>
                    ) : (
                      auditLogs.map(log => (
                        <div key={log.id} className="p-2.5 bg-[#101626] border border-[#1b253b] rounded-lg">
                          <div className="flex justify-between text-[#94a3b8] mb-1">
                            <span className="font-bold text-indigo-400">{log.event_type}</span>
                            <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                          </div>
                          <p className="text-[#e2e8f0]">Origin: <b className="text-indigo-300">{log.service_name}</b></p>
                          <p className="text-slate-500 overflow-hidden text-ellipsis whitespace-nowrap mt-0.5">Data: {JSON.stringify(log.event_data)}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}

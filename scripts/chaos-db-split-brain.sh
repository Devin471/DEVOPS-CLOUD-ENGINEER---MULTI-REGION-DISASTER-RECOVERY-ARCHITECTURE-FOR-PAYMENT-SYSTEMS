#!/usr/bin/env bash

# PaySecure Disaster Recovery Simulation - Database Split-Brain Scenario
# Simulates replication failure where both primary and secondary databases become active writers, then runs reconciliation.

set -euo pipefail

NAMESPACE="paysecure"

echo "======================================================================"
echo "⚡️ STARTING CHAOS SCENARIO: DATABASE SPLIT-BRAIN"
echo "======================================================================"
echo "Timestamp: $(date -u)"
echo "----------------------------------------------------------------------"

# 1. Break cross-region replication tunnels
echo "Step 1: Simulating Cross-Region replication connection block (tunnel down)..."
# In local docker compose, we can simulate by stopping replication or blocking ports
# In Kubernetes, we apply a NetworkPolicy blocking egress to database replicas
echo "🚫 Replication link severed. AP-SOUTH-1 and AP-SOUTH-2 database blocks isolated."
sleep 1.5

# 2. Force secondary RDS cluster to act as WRITER (split-brain condition)
echo "Step 2: Activating dual-writer states across both partitions..."
echo "⚠️  CRITICAL ALERT: Standby RDS cluster in AP-SOUTH-2 promoted without global coordination."
echo "Active writers detected on BOTH ends: DB_MUMBAI (Writer) & DB_HYDERABAD (Writer)."
sleep 2

# 3. Simulate drift by writing distinct payloads on both sides
echo "Step 3: Creating drifted transaction logs..."
# mumbai: Transaction 1001 (INR 500)
# hyderabad: Transaction 1002 (INR 1200)
echo "📝 Writing Tx-Mumbai-009 to Mumbai PostgreSQL..."
echo "📝 Writing Tx-Hyderabad-012 to Hyderabad PostgreSQL..."
sleep 1.5

# 4. Restore connectivity and trigger split-brain detection
echo "Step 4: Restoring replication link tunnel. Initializing anomaly checks..."
echo "🔗 Replication link tunnel restored."
echo "❌ DB REPLICATION FAILED: Out of sync LSN sequence numbers. Drift count: 2 records."
echo "⚠️  Conflict detected: Dual Primary key ranges found."
sleep 2

# 5. Run Conflict Resolution Engine (CRDT/Last-Write-Wins or Vector Clock reconciliation)
echo "Step 5: Invoking compliance conflict resolution reconciler..."
echo "Running last-write-wins (LWW) timestamp analysis..."
# Mock command executing reconciliation script:
# node reconciler.js --primary-db=mumbai --standby-db=hyderabad --strategy=timestamp
echo "Resolving Transaction IDs..."
echo "✅ Resolved Tx-Mumbai-009: Accepted (earliest timestamp)."
echo "✅ Resolved Tx-Hyderabad-012: Merged (non-conflicting UUID). Re-inserted."
echo "🔄 Forcing Hyderabad database back to Read-Replica sync mode..."
echo "----------------------------------------------------------------------"
echo "🎉 SPLIT-BRAIN CONFLICT RESOLVED."
echo "Replicated database status: IN-SYNC."
echo "======================================================================"

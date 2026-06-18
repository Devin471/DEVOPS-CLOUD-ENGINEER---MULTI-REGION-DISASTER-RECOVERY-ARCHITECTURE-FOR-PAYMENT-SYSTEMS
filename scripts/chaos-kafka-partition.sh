#!/usr/bin/env bash

# PaySecure Disaster Recovery Simulation - Kafka Broker & Partition Anomaly
# Simulates a Kafka broker container/pod crash, partition leader elections, and consumer offset recoveries.

set -euo pipefail

NAMESPACE="paysecure"

echo "======================================================================"
echo "⚡️ STARTING CHAOS DRILL: KAFKA PARTITION & BROKER OUTAGE"
echo "======================================================================"
echo "Timestamp: $(date -u)"
echo "----------------------------------------------------------------------"

# 1. Kill one of the simulated brokers or block traffic
echo "Step 1: Terminating active Kafka Broker replica..."
# Mock command for local docker / minikube:
# docker stop paysecure-kafka
# kubectl delete pod -l app=kafka -n $NAMESPACE
echo "❌ Broker 'kafka-broker-1' terminated suddenly."
sleep 1.5

# 2. Monitor partition leader re-election
echo "Step 2: Triggering Partition Leader elections..."
echo "Broker 1 was the leader for topic 'payment-events', partitions: [0, 2]"
echo "🔄 Controller electing new leaders..."
sleep 2
echo "✅ New Partition Leaders elected: Broker 2 (Partition 0), Broker 3 (Partition 2)."
echo "Replica Status: DEGRADED (Under-Replicated Partitions count: 3)."
sleep 1

# 3. Simulate lag in consumer groups due to connection retry delays
echo "Step 3: Monitoring consumer group offset lag..."
echo "Fraud service consumer group 'fraud-service-group' disconnected."
echo "Settlement service consumer group 'settlement-service-group' disconnected."
sleep 1.5
echo "🔄 Consumer groups reconnecting to new cluster coordinators..."
echo "Consumer group offset lag: 48 messages."
sleep 1.5

# 4. Recover broker and wait for replica catch-up
echo "Step 4: Restarting Broker replica..."
# Mock command:
# docker start paysecure-kafka
echo "🔗 'kafka-broker-1' back online. Syncing logs..."
sleep 2
echo "✅ Under-Replicated Partitions: 0 (Cluster stabilized)."
echo "✅ Offset Lag: 0 (All consumers caught up)."
echo "----------------------------------------------------------------------"
echo "🎉 KAFKA PARTITION & BROKER DRILL COMPLETE."
echo "======================================================================"

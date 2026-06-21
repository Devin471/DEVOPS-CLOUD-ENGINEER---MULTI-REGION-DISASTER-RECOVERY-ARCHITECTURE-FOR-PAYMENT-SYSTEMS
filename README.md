# PaySecure Gateway: Active-Active Multi-Region Disaster Recovery Simulation

A production-grade, event-driven payment aggregation engine simulation built with **Next.js 15, Node.js, TypeScript, PostgreSQL, Redis, Kafka, and Kubernetes**. This repository simulates the transaction pipelines and disaster recovery operations of a high-throughput financial gateway.

---

## 🏛 Architecture Overview

The system consists of a Next.js frontend and 6 specialized TypeScript backend microservices coordinating asynchronously through Apache Kafka event partitions.

```mermaid
graph TD
    User([Customer / Merchant]) -->|HTTP| Ingress[Kubernetes Ingress / Nginx]
    
    subgraph Frontend Layer
        Ingress -->|Route / | UI[Next.js 15 Dashboard]
    end

    subgraph API Gateway Shield
        Ingress -->|Route /api/*| GW[API Gateway Service]
        GW -->|Rate Limit / Cache| Redis[(Redis Caching)]
    end

    subgraph Microservices Layer
        GW -->|Proxy HTTP| PM[Payment Service]
        PM -->|Save Pending| DB[(PostgreSQL Database)]
        
        PM -->|Publish PAYMENT.CREATED| Kafka[Apache Kafka Broker]
        
        Kafka -->|Consume| FR[Fraud Shield Service]
        FR -->|DB Risk Updates| DB
        FR -->|Publish PAYMENT.SUCCEEDED/FAILED| Kafka
        
        Kafka -->|Consume| NT[Notification Service]
        NT -->|Email/SMS Mock Webhooks| Logs[Stdout Logs]
        
        Kafka -->|Consume| ST[Settlement Service]
        ST -->|Batch Process Settlements| DB
        
        Kafka -->|Consume| AD[Audit Compliance Service]
        AD -->|Immutable Ledgering| DB
    end
```

---

## 🛠 Tech Stack

- **Frontend Application**: Next.js 15 (App Router), TypeScript, TailwindCSS v4.
- **Backend Microservices**: Node.js, Express, TypeScript.
- **Storage & Caching**: PostgreSQL (Stateful Store), Redis (Rate Limiting & Token Cache).
- **Event Streaming**: Apache Kafka, Apache Zookeeper.
- **Orchestration & Deployments**: Docker, Kubernetes (StatefulSets, Ingress, NetworkPolicies, HPA).
- **CI/CD**: GitHub Actions (CI Build, SAST Scans, Image Build & Push, Kubernetes Rolling Deployments, Rollback).
- **Monitoring & Observability**: Prometheus metrics client (`/metrics` endpoints) and custom Grafana dashboard JSON.

---

## 📂 Codebase Structure

```bash
paysecure-gateway/
├── frontend/                     # Next.js 15 Tailwind Dashboard UI
├── services/                     # 6 Node.js / TypeScript Microservices
│   ├── api-gateway/              # Auth, Rate-limiting, Reverse Proxy
│   ├── payment-service/          # HTTP API checkout & Database entry
│   ├── fraud-service/            # Kafka consumer running Risk screening
│   ├── notification-service/     # Consumer triggering SMS/Email alerts
│   ├── settlement-service/       # Batch payout consolidator
│   └── audit-service/            # Immutable database ledgering
├── infrastructure/               # DevOps Configuration Files
│   ├── docker/                   # Docker stack configurations (docker-compose, init.sql)
│   ├── github-actions/           # GitHub Actions workflows config
│   ├── kubernetes/               # Manifest files (HPA, NetworkPolicy, Ingress)
│   └── monitoring/               # Prometheus target maps & Grafana charts
├── scripts/                      # Chaos Engineering Simulation scripts
└── README.md                     # Main documentation
```

---

## 🚀 Quick Start (Local Docker Compose)

To launch the complete infrastructure (databases, caches, event streams) and all 6 microservices with the frontend, run:

```bash
# Clone and navigate to infrastructure/docker
cd paysecure-gateway/infrastructure/docker

# Build and start all containers
docker compose up --build
```

Once started, the services will be exposed at:
* **Frontend UI Dashboard**: [http://localhost:3000](http://localhost:3000)
* **API Gateway Service**: [http://localhost:8000](http://localhost:8000)
* **Kafka Event UI Control**: [http://localhost:8080](http://localhost:8080)
* **Prometheus Metrics Scraper**: [http://localhost:9090](http://localhost:9090)

---

## 📊 Database Schema Details (`init.sql`)

PostgreSQL tables are seeded with compliance indices:
1. **`merchants`**: Identifiers and API keys for merchants.
2. **`transactions`**: Payment state tracking (`PENDING`, `SUCCEEDED`, `FAILED`, `REFUNDED`), risk assessment values, and merchant links.
3. **`settlements`**: Consolidated payouts queued in batches.
4. **`audit_logs`**: Immutable, PCI-DSS compliant logs of all transactions.

---

## 🕸 Kubernetes Deployment (`infrastructure/kubernetes/`)

Production deployments are mapped using standard manifests. Apply them in order:

```bash
cd paysecure-gateway/infrastructure/kubernetes

# 1. Apply namespace
kubectl apply -f namespace.yaml

# 2. Apply Storage claims
kubectl apply -f storage.yaml

# 3. Apply ConfigMaps and Secrets
kubectl apply -f config.yaml

# 4. Deploy Databases and Message Brokers
kubectl apply -f infrastructure.yaml

# 5. Deploy API Gateway and Backend Services
kubectl apply -f microservices.yaml

# 6. Apply Ingress, Security NetworkPolicies, and Autoscalers (HPA)
kubectl apply -f ingress.yaml
kubectl apply -f network-policy.yaml
kubectl apply -f hpa.yaml
```

---

## ⚡️ Chaos Engineering DR Drills (`scripts/`)

Simulate disaster recovery drills to satisfy regulatory uptime objectives (RTO < 5m, RPO < 1m):

| Chaos Drill Script | Simulation Action | Compliance Target |
| :--- | :--- | :--- |
| [`chaos-region-failover.sh`](file:///paysecure-gateway/scripts/chaos-region-failover.sh) | Simulates a Route53 traffic failover from AWS Mumbai (`ap-south-1`) to Hyderabad (`ap-south-2`). | NPCI / RBI Uptime |
| [`chaos-db-split-brain.sh`](file:///paysecure-gateway/scripts/chaos-db-split-brain.sh) | Mimics replication network partition causing dual-primary writes, resolving conflict logs. | Data Integrity |
| [`chaos-kafka-partition.sh`](file:///paysecure-gateway/scripts/chaos-kafka-partition.sh) | Simulates a broker crash, triggering automatic leader elections on Kafka partitions. | SLA Reliability |
| [`chaos-pod-failure.sh`](file:///paysecure-gateway/scripts/chaos-pod-failure.sh) | Simulates Chaos Monkey pod deletion to verify Kubernetes replica controller healing. | Availability |
| [`load-injector.sh`](file:///paysecure-gateway/scripts/load-injector.sh) | Injects spike transaction volume to evaluate Ingress limits and Horizontal Pod Autoscaling. | Elasticity |

Execute scripts via shell:
```bash
chmod +x scripts/*.sh
./scripts/chaos-region-failover.sh
```

---

## 🔒 Regulatory & Compliance Alignments

- **PCI-DSS v4.0 Compliance**: Restricting database access to designated microservices via Kubernetes `NetworkPolicies` and encrypting JWT payloads.
- **NPCI UPI Technical Standards**: Incorporating immutable log entries in the `audit_logs` table for all transaction events.
- **RBI Master Directions**: Retaining complete multi-region hot-standby architectures (RPO < 1 min, RTO < 5 min) for financial recovery.

<!-- CI trigger: 2026-06-21 15:59:47 -->

#!/usr/bin/env bash

# PaySecure Workload Generator
# Dispatches concurrent transaction payloads to test API Gateway rate limiting and Horizontal Pod Autoscaling (HPA).

set -euo pipefail

GATEWAY_URL="http://localhost:8000"
API_KEY="sk_paysecure_test_51a2b3c4d5e6f7g8h9i0"
CONCURRENCY=5
TOTAL_REQUESTS=25

echo "======================================================================"
echo "🚀 INJECTING TRAFFIC WORKLOAD SPKIE: $TOTAL_REQUESTS REQUESTS"
echo "======================================================================"
echo "Target Host: $GATEWAY_URL"
echo "API Key: $API_KEY"
echo "Concurrency: $CONCURRENCY worker threads"
echo "----------------------------------------------------------------------"

# Check if curl is available
if ! command -v curl &> /dev/null; then
  echo "Error: curl is required to run this load injector."
  exit 1
fi

send_request() {
  local index=$1
  local amount=$(( (RANDOM % 2000) + 150 ))
  local email="customer-${index}@loadtest.com"
  local method="UPI"
  
  # Inject random fraud emails to trigger alerts in dashboard
  if [ $((RANDOM % 5)) -eq 0 ]; then
    email="fraud-blacklist-${index}@attacker.com"
  fi

  # Inject high values to exceed limit checks
  if [ $((RANDOM % 8)) -eq 0 ]; then
    amount=$(( (RANDOM % 30000) + 55000 ))
  fi

  # Make API call
  response=$(curl -s -o /dev/null -w "%{http_code}" \
    -X POST "$GATEWAY_URL/api/v1/payments" \
    -H "Content-Type: application/json" \
    -H "x-api-key: $API_KEY" \
    -d "{\"amount\": $amount, \"currency\": \"INR\", \"customer_email\": \"$email\", \"payment_method\": \"$method\"}")
  
  echo "Request #$index: Amount = ₹$amount, Target = $email, Status = $response"
}

export -f send_request
export GATEWAY_URL
export API_KEY

# Process requests in parallel batches
for ((i=1; i<=TOTAL_REQUESTS; i+=CONCURRENCY)); do
  for ((j=0; j<CONCURRENCY; j++)); do
    idx=$((i + j))
    if [ $idx -le $TOTAL_REQUESTS ]; then
      send_request "$idx" &
    fi
  done
  wait # Wait for current concurrency batch to complete
  sleep 0.5
done

echo "----------------------------------------------------------------------"
echo "✅ Load injection batch processing completed."
echo "Check the DR Operations Control tab to monitor HPA metric reactions."
echo "======================================================================"

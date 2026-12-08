# Monitoring & Observability

> Logs, metrics, traces and alerts, whatever the language. Use the logging, metrics and tracing
> libraries the project already has; the examples show the data, not a library.

## The Three Pillars of Observability

| Pillar | Answers | Typical tools |
|--------|---------|---------------|
| **Logs** | What happened | The platform's structured logger + a log store (Loki, ELK) |
| **Metrics** | How the system is behaving | Prometheus client of the language + Grafana |
| **Traces** | Why something is slow | OpenTelemetry SDK or agent + Jaeger/Tempo |

## Logging Rules

### Log Levels
| Level | When to Use |
|-------|-------------|
| `error` | Unexpected failure requiring attention |
| `warn` | Unexpected but recoverable situation |
| `info` | Normal significant events (startup, request lifecycle) |
| `debug` | Detailed debugging info (dev only) |
| `trace` | Very verbose (never in production) |

### Log Format — Structured, One Event per Line
A log line is a set of named fields, not a sentence with values pasted in, so it can be searched.

```json
{
  "level": "info",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "service": "order-service",
  "version": "1.2.3",
  "environment": "production",
  "requestId": "uuid",
  "userId": "uuid",
  "event": "order.placed",
  "durationMs": 45
}
```

- Carry a request or correlation id through every log line and every outgoing call.
- Log the event name and ids; avoid messages that only make sense with the code open.

### What NOT to Log
- Passwords, tokens, session ids, authorization headers, keys.
- Personal data (national ids, card numbers, full names with case data); mask or leave them out.
- Whole request or response bodies, and query results.

## Metrics (Prometheus + Grafana)

### Metric Types
| Type | Use Case | Example |
|------|----------|---------|
| **Counter** | Values that only increase | `http_requests_total` |
| **Gauge** | Values that go up and down | `active_connections`, `memory_usage_bytes` |
| **Histogram** | Distribution of values | `http_request_duration_seconds` |
| **Summary** | Pre-calculated percentiles | `request_latency_percentiles` |

### Naming Convention
```
# Pattern: {namespace}_{subsystem}_{name}_{unit}
# All lowercase, underscores, snake_case

http_request_duration_seconds         # histogram
http_requests_total                   # counter
http_requests_in_flight               # gauge
db_query_duration_seconds             # histogram
cache_hits_total                      # counter
cache_misses_total                    # counter
queue_messages_pending                # gauge
queue_processing_duration_seconds     # histogram
payment_transactions_total            # counter (+ status label)
```

### Labels (Dimensions)
- Use labels for meaningful, bounded dimensions: method, normalized route, status code, service.
- Never use high-cardinality labels (user id, order id, raw URL): each value is a new time series.

## Grafana Dashboard Design

### Dashboard Naming
```
# Pattern: {Service} — {Category}
User Service — Overview
User Service — Errors & Latency
Order Service — Business Metrics
Infrastructure — Redis
Infrastructure — PostgreSQL
```

### Panel Naming
```
# Use title case, include units in title
Request Rate (req/s)
P99 Latency (ms)
Error Rate (%)
Active DB Connections
Cache Hit Rate (%)
Queue Depth
Memory Usage (MB)
```

### The RED Method (for Services)
Every service dashboard MUST have these 3 panels:
- **R** — **Rate**: requests per second
- **E** — **Errors**: error rate (%)
- **D** — **Duration**: P50, P95, P99 latency

```promql
# Rate
rate(http_requests_total{service="order-service"}[5m])

# Error rate
rate(http_requests_total{status_code=~"5.."}[5m])
/ rate(http_requests_total[5m]) * 100

# P99 latency (ms)
histogram_quantile(0.99,
  rate(http_request_duration_seconds_bucket{service="order-service"}[5m])
) * 1000
```

### The USE Method (for Infrastructure)
Every infrastructure dashboard MUST have:
- **U** — **Utilization**: % of resource being used
- **S** — **Saturation**: queue depth, wait time
- **E** — **Errors**: error count/rate

### Standard Dashboard Layout
```
Row 1: Summary / Health Overview (traffic lights)
Row 2: RED metrics (Rate, Errors, Duration)
Row 3: Resource usage (CPU, Memory, DB connections)
Row 4: Business metrics (orders/min, signups, payments)
Row 5: Logs panel (Loki integration)
```

---

## Alerting Rules

### Severity Levels
| Level | Response Time | Example |
|-------|--------------|---------|
| `critical` | Immediate (PagerDuty) | Service down, payment failures |
| `warning` | Within 30min (Slack) | High error rate, slow queries |
| `info` | Business hours | Unusual traffic patterns |

### Standard Alert Rules (Prometheus AlertManager)
```yaml
groups:
  - name: service-alerts
    rules:
      # Service is down
      - alert: ServiceDown
        expr: up{job="my-service"} == 0
        for: 1m
        severity: critical
        annotations:
          summary: "Service {{ $labels.job }} is down"

      # High error rate
      - alert: HighErrorRate
        expr: |
          rate(http_requests_total{status_code=~"5.."}[5m])
          / rate(http_requests_total[5m]) > 0.05
        for: 5m
        severity: warning
        annotations:
          summary: "Error rate > 5% on {{ $labels.service }}"

      # High P99 latency
      - alert: HighLatency
        expr: |
          histogram_quantile(0.99,
            rate(http_request_duration_seconds_bucket[5m])
          ) > 1
        for: 5m
        severity: warning
        annotations:
          summary: "P99 latency > 1s on {{ $labels.service }}"

      # Low cache hit rate
      - alert: LowCacheHitRate
        expr: |
          rate(cache_hits_total[5m])
          / (rate(cache_hits_total[5m]) + rate(cache_misses_total[5m])) < 0.7
        for: 10m
        severity: warning
```

### Alert Naming Convention
```
{Severity}{Service}{Problem}
CriticalPaymentServiceDown
WarningOrderServiceHighLatency
WarningRedisLowHitRate
CriticalDatabaseConnectionsExhausted
```

---

## Distributed Tracing (OpenTelemetry)
- Instrument with the OpenTelemetry SDK or agent for the language; export to the tracing backend the
  team runs.
- Propagate the trace context on every outgoing call (HTTP headers, message metadata).
- Add spans around slow boundaries: database calls, remote calls, queue publish and consume.

### Span Naming
```
# HTTP: {method} {route}
GET /api/v1/users/:id

# DB: {operation} {table}
SELECT users
INSERT orders

# Cache: {operation} {key_pattern}
GET user:{id}
SET session:{id}

# Queue: {operation} {queue_name}
PUBLISH order.placed
CONSUME email.send
```

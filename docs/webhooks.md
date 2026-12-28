# Merchant Webhook Integration Guide

FacilPay sends HTTP `POST` webhooks to notify your backend when payments, refunds, and escrows change state on Stellar.

## 1. Create an Endpoint

1. Open **Developers -> Webhooks** in the FacilPay dashboard.
2. Click **Add Endpoint** and enter your HTTPS listener URL (for local development, `http://localhost:3000/api/webhooks` is supported).
3. Select the events your integration handles:
   - **Payments:** `payment.created`, `payment.completed`, `payment.failed`
   - **Refunds:** `refund.created`, `refund.completed`, `refund.failed`
   - **Escrow:** `escrow.funded`, `escrow.released`, `escrow.disputed`
4. Save the endpoint and copy the generated signing secret (`whsec_...`). Store it in an environment variable such as `FACILPAY_WEBHOOK_SECRET`.

## 2. Test with "Send test event"

Before wiring live traffic, verify your listener end-to-end:

1. Open your endpoint in **Developers -> Webhooks**.
2. Click **Send test event** and pick an event type (for example `payment.completed`).
3. Confirm your server returns a `2xx` status code and inspect the delivery log in **Developers -> Logs** (`X-FacilPay-Event-ID`, `X-FacilPay-Delivery-ID`, and `X-FacilPay-Signature`).

## 3. Verify Webhook Signatures

Every delivery includes an `X-FacilPay-Signature` header in the format:

```text
X-FacilPay-Signature: t=1790418376,v1=7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f
```

The signature is an HMAC-SHA256 hex digest over `${timestamp}.${rawBody}` using your endpoint's `whsec_...` secret. Always read the **raw unparsed request body** before JSON parsing, enforce a timestamp tolerance window (for example 300 seconds) to block replay attacks, and use a constant-time comparison.

### Node.js

```js
const crypto = require('crypto');

function verifyFacilPaySignature(rawBody, signatureHeader, secret, toleranceSeconds = 300) {
  if (!signatureHeader || !secret) {
    throw new Error('Missing signature header or secret');
  }

  const elements = signatureHeader.split(',');
  const timestampItem = elements.find((item) => item.startsWith('t='));
  const signatureItem = elements.find((item) => item.startsWith('v1='));
  if (!timestampItem || !signatureItem) {
    throw new Error('Malformed signature header');
  }

  const timestamp = timestampItem.slice(2);
  const signature = signatureItem.slice(3);
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number.parseInt(timestamp, 10)) > toleranceSeconds) {
    throw new Error('Webhook timestamp outside allowed tolerance window');
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const computedHex = crypto
    .createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');

  const computedBuf = Buffer.from(computedHex, 'utf8');
  const signatureBuf = Buffer.from(signature, 'utf8');
  if (computedBuf.length !== signatureBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(computedBuf, signatureBuf);
}

module.exports = { verifyFacilPaySignature };
```

### Python

```python
import hashlib
import hmac
import time


def verify_facilpay_signature(
    raw_body: str | bytes,
    signature_header: str,
    secret: str,
    tolerance_seconds: int = 300,
) -> bool:
    if not signature_header or not secret:
        raise ValueError("Missing signature header or secret")

    parts = dict(item.split("=", 1) for item in signature_header.split(",") if "=" in item)
    timestamp_str = parts.get("t")
    signature = parts.get("v1")
    if not timestamp_str or not signature:
        raise ValueError("Malformed signature header")

    now = int(time.time())
    if abs(now - int(timestamp_str)) > tolerance_seconds:
        raise ValueError("Webhook timestamp outside allowed tolerance window")

    body_bytes = raw_body.encode("utf-8") if isinstance(raw_body, str) else raw_body
    signed_payload = timestamp_str.encode("utf-8") + b"." + body_bytes
    expected_hex = hmac.new(
        secret.encode("utf-8"),
        signed_payload,
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(expected_hex, signature)
```

## 4. Retries, Backoff, Secret Rotation, and Idempotency

### Retries and Exponential Backoff

- Return any `2xx` HTTP status promptly (within a few seconds) to acknowledge receipt; run heavy downstream work asynchronously in a queue.
- Non-`2xx` responses and network timeouts are retried with exponential backoff. If an endpoint fails repeatedly, inspect the attempt count and response code in **Developers -> Logs**.

### Secret Rotation

When rotating a signing secret, avoid dropping in-flight deliveries by verifying against both the new secret and the previous secret during the cutover window:

1. Generate the new secret and configure `FACILPAY_WEBHOOK_SECRETS=whsec_new,whsec_old` in your server.
2. Accept the request if `verifyFacilPaySignature` succeeds for any configured secret.
3. Remove `whsec_old` once all pending retries signed with the old secret have completed.

### Idempotent Handling

- Network retries can deliver the same event more than once.
- Deduplicate using `X-FacilPay-Event-ID` (which matches `payload.id`, e.g. `evt_pay_99a8b1c2`), not `X-FacilPay-Delivery-ID` (which changes on each delivery attempt).
- Record processed event IDs in a unique database column or idempotency store before applying side effects so duplicate deliveries return `200 OK` without double-crediting orders.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentProviderName, getPaymentProvider } from "@/lib/server/payments/paymentProvider";

// Updated for ADR-003. The seam changed shape: charge() used to answer
// "did this succeed?" synchronously, which a real gateway cannot do.
// createChargeIntent() now answers "what should I hand the client?", and
// `pending` — meaning the webhook decides — is a first-class outcome.
//
// Provider selection also takes a currency now: real Razorpay is scoped to
// INR, so an out-of-scope region falls back to the mock even on a fully
// configured deployment.

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;

const INR = "INR";
const GBP = "GBP";

beforeEach(() => {
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  global.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
});

function intent(amount: number, currency = INR) {
  return getPaymentProvider(currency).createChargeIntent({
    amount,
    currency,
    receipt: "payment-row-id",
    description: "test",
  });
}

describe("getPaymentProvider / currentProviderName — provider selection", () => {
  it("falls back to the mock provider when Razorpay isn't configured", async () => {
    expect(currentProviderName(INR)).toBe("mock");
    const result = await intent(500);
    expect(result.status).toBe("completed");
    expect(result.providerRef).toMatch(/^mock_/);
    expect(result.providerOrderId).toBeNull();
  });

  it("falls back even if only one of the two env vars is set", async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_abc";
    // RAZORPAY_KEY_SECRET deliberately left unset.
    expect(currentProviderName(INR)).toBe("mock");
    expect((await intent(500)).providerRef).toMatch(/^mock_/);
  });

  it("switches to razorpay once both env vars are set", () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_abc";
    process.env.RAZORPAY_KEY_SECRET = "secret123";
    expect(currentProviderName(INR)).toBe("razorpay");
  });

  // The money-safety property behind ADR-003's currency scope: a fully
  // configured account must NOT be handed a currency it would charge as
  // INR. £38 billed as ₹38 is a real mis-billing, not a rounding detail.
  it("stays on the mock for a currency the gateway isn't scoped to", async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_abc";
    process.env.RAZORPAY_KEY_SECRET = "secret123";
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(currentProviderName(GBP)).toBe("mock");
    const result = await intent(38, GBP);
    expect(result.status).toBe("completed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("MockPaymentProvider", () => {
  it("settles immediately, with no order for the client to pay", async () => {
    const result = await intent(500);
    expect(result.status).toBe("completed");
    expect(result.providerOrderId).toBeNull();
    expect(result.providerRef).toMatch(/^mock_/);
  });

  it("fails a non-positive charge without a providerRef", async () => {
    expect(await intent(0)).toEqual({ providerOrderId: null, providerRef: null, status: "failed" });
  });

  it("refunds any non-empty providerRef", async () => {
    expect(await getPaymentProvider(INR).refund("mock_123", 500)).toEqual({ status: "refunded" });
  });

  it("fails a refund with no providerRef", async () => {
    expect(await getPaymentProvider(INR).refund("", 500)).toEqual({ status: "failed" });
  });
});

describe("RazorpayPaymentProvider", () => {
  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_abc";
    process.env.RAZORPAY_KEY_SECRET = "secret123";
  });

  it("creates an Order and returns it as PENDING, never completed", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "order_LiveTest123" }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await intent(500);

    // The critical assertion of this whole change: creating an order is
    // NOT a completed payment. Only a verified webhook may say that.
    expect(result).toEqual({ providerOrderId: "order_LiveTest123", providerRef: null, status: "pending" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect(init.method).toBe("POST");
    // Basic auth header — base64(key_id:key_secret), per Razorpay's REST API convention.
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("rzp_test_abc:secret123").toString("base64")}`);
    const body = JSON.parse(init.body);
    expect(body.amount).toBe(50000); // ₹500 -> paise
    expect(body.currency).toBe("INR");
    // Our Payment row id doubles as the gateway-side idempotency handle:
    // Razorpay rejects a duplicate receipt, so a retried creation can
    // never produce two orders for one payment.
    expect(body.receipt).toBe("payment-row-id");
  });

  it("returns failed without calling the API for a non-positive amount", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(await intent(-10)).toEqual({ providerOrderId: null, providerRef: null, status: "failed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Order creation now THROWS rather than returning a failed result, so
  // the caller can tell "the gateway is down" (retryable, 502, release the
  // reservation) apart from "the gateway declined this" — a distinction
  // the old swallow-everything version erased.
  it("throws when the Orders API responds with a non-2xx status", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      text: async () => "bad gateway",
    }) as unknown as typeof fetch;

    await expect(intent(500)).rejects.toThrow(/502/);
  });

  it("propagates a network-level failure", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch;
    await expect(intent(500)).rejects.toThrow("network down");
  });

  it("calls the Refunds API with the payment id and paise amount", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await getPaymentProvider(INR).refund("pay_LiveTest123", 500);

    expect(result).toEqual({ status: "refunded" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    // A PAYMENT id, not an order id — Razorpay's refund endpoint is keyed
    // on payments, and passing an order id there simply fails.
    expect(url).toBe("https://api.razorpay.com/v1/payments/pay_LiveTest123/refund");
    expect(JSON.parse(init.body).amount).toBe(50000);
  });

  it("returns failed for a refund with no providerRef, without calling the API", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(await getPaymentProvider(INR).refund("", 500)).toEqual({ status: "failed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns failed when the Refunds API responds with a non-2xx status", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => "already refunded",
    }) as unknown as typeof fetch;

    expect(await getPaymentProvider(INR).refund("pay_LiveTest123", 500)).toEqual({ status: "failed" });
  });
});

// PAYMENTS_MODE=simulated is the pilot kill switch (see ADR-004). It must
// win over a fully configured live gateway, because its whole purpose is
// running a pilot on a deployment that already holds real credentials —
// leaving those secrets in place, verified and ready, instead of pulling
// them out and having to re-verify at production time.
describe("PAYMENTS_MODE=simulated (pilot kill switch)", () => {
  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = "rzp_live_realkey";
    process.env.RAZORPAY_KEY_SECRET = "livesecret";
  });

  afterEach(() => {
    delete process.env.PAYMENTS_MODE;
  });

  it("forces the mock provider even with live keys and an in-scope currency", async () => {
    process.env.PAYMENTS_MODE = "simulated";
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(currentProviderName(INR)).toBe("mock");
    const result = await intent(500, INR);
    expect(result.status).toBe("completed");
    expect(result.providerRef).toMatch(/^mock_/);
    // The decisive assertion: no money can move if the gateway is never called.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves the real gateway selected when unset", () => {
    delete process.env.PAYMENTS_MODE;
    expect(currentProviderName(INR)).toBe("razorpay");
  });

  // Fails safe in the wrong direction on purpose: an unrecognised value must
  // not silently disable payments on a production deployment. Only the exact
  // string "simulated" switches the gateway off.
  it("ignores any value other than the exact string 'simulated'", () => {
    for (const v of ["", "SIMULATED", "true", "mock", "yes", "1"]) {
      process.env.PAYMENTS_MODE = v;
      expect(currentProviderName(INR)).toBe("razorpay");
    }
  });
});

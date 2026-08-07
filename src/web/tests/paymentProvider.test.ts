import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentProviderName, getPaymentProvider } from "@/lib/server/payments/paymentProvider";

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;

beforeEach(() => {
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  global.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
});

describe("getPaymentProvider / currentProviderName — provider selection", () => {
  it("falls back to the mock provider when Razorpay isn't configured", async () => {
    expect(currentProviderName()).toBe("mock");
    const result = await getPaymentProvider().charge(500, "test");
    expect(result.status).toBe("completed");
    expect(result.providerRef).toMatch(/^mock_/);
  });

  it("falls back even if only one of the two env vars is set", async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_abc";
    // RAZORPAY_KEY_SECRET deliberately left unset.
    expect(currentProviderName()).toBe("mock");
    const result = await getPaymentProvider().charge(500, "test");
    expect(result.providerRef).toMatch(/^mock_/);
  });

  it("switches to razorpay once both env vars are set", () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_abc";
    process.env.RAZORPAY_KEY_SECRET = "secret123";
    expect(currentProviderName()).toBe("razorpay");
  });
});

describe("MockPaymentProvider", () => {
  it("fails a non-positive charge without a providerRef", async () => {
    const result = await getPaymentProvider().charge(0, "test");
    expect(result).toEqual({ providerRef: "", status: "failed" });
  });

  it("refunds any non-empty providerRef", async () => {
    const result = await getPaymentProvider().refund("mock_123", 500);
    expect(result).toEqual({ status: "refunded" });
  });

  it("fails a refund with no providerRef", async () => {
    const result = await getPaymentProvider().refund("", 500);
    expect(result).toEqual({ status: "failed" });
  });
});

describe("RazorpayPaymentProvider", () => {
  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_abc";
    process.env.RAZORPAY_KEY_SECRET = "secret123";
  });

  it("creates a real Order via the Orders API and returns its id as providerRef", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "order_LiveTest123" }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await getPaymentProvider().charge(500, "BridgeGuru instructor booking");

    expect(result).toEqual({ providerRef: "order_LiveTest123", status: "completed" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect(init.method).toBe("POST");
    // Basic auth header — base64(key_id:key_secret), per Razorpay's REST API convention.
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("rzp_test_abc:secret123").toString("base64")}`);
    const body = JSON.parse(init.body);
    expect(body.amount).toBe(50000); // ₹500 -> paise
    expect(body.currency).toBe("INR");
  });

  it("returns failed without calling the API for a non-positive amount", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await getPaymentProvider().charge(-10, "test");
    expect(result).toEqual({ providerRef: "", status: "failed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns failed when the Orders API responds with a non-2xx status", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;

    const result = await getPaymentProvider().charge(500, "test");
    expect(result).toEqual({ providerRef: "", status: "failed" });
  });

  it("returns failed if the network call itself throws", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch;

    const result = await getPaymentProvider().charge(500, "test");
    expect(result).toEqual({ providerRef: "", status: "failed" });
  });

  it("calls the Refunds API with the payment id and paise amount", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await getPaymentProvider().refund("pay_LiveTest123", 500);

    expect(result).toEqual({ status: "refunded" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.razorpay.com/v1/payments/pay_LiveTest123/refund");
    const body = JSON.parse(init.body);
    expect(body.amount).toBe(50000);
  });

  it("returns failed for a refund with no providerRef, without calling the API", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await getPaymentProvider().refund("", 500);
    expect(result).toEqual({ status: "failed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns failed when the Refunds API responds with a non-2xx status", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;

    const result = await getPaymentProvider().refund("pay_LiveTest123", 500);
    expect(result).toEqual({ status: "failed" });
  });
});

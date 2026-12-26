import crypto from "node:crypto";
// Razorpay over plain HTTPS. The secret never leaves the server. RAZORPAY_API_BASE points tests at a fake.

export class RazorpayError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
export function razorpay(env) {
  const id = (env.RAZORPAY_KEY_ID || "").trim(),
    secret = (env.RAZORPAY_KEY_SECRET || "").trim(),
    hookSecret = (env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const base = (env.RAZORPAY_API_BASE || "https://api.razorpay.com/v1").replace(/\/$/, "");
  const hmac = (text, key) => crypto.createHmac("sha256", key).update(text, "utf8").digest("hex");
  const same = (a, b) =>
    a.length === b.length && a.length > 0 && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

  async function call(method, path, body, headers = {}) {
    const r = await fetch(base + path, {
      method,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
      headers: {
        authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers
      }
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new RazorpayError(j.error?.description || `Razorpay answered ${r.status}`, r.status);
    return j;
  }
  /** Accounts that don't capture on their own leave payments "authorized"; capture them here. */
  async function captured(p) {
    if (p?.status !== "authorized") return p;
    return call("POST", `/payments/${encodeURIComponent(p.id)}/capture`, {
      amount: p.amount,
      currency: "INR"
    }).catch(e => {
      console.error("capture", p.id, e.message);
      return p;
    });
  }
  return {
    ready: !!(id && secret),
    test: id.startsWith("rzp_test_"),
    hook: !!hookSecret,
    qr: env.RAZORPAY_QR === "1",
    keyId: id,
    createOrder: ({ amount, receipt, notes }) =>
      call("POST", "/orders", { amount, currency: "INR", receipt, notes }),
    payment: async pid => captured(await call("GET", `/payments/${encodeURIComponent(pid)}`)),
    async orderPayment(orderId) {
      const list = (await call("GET", `/orders/${encodeURIComponent(orderId)}/payments`)).items || [];
      const paid =
        list.find(p => p.status === "captured") ||
        (await captured(list.find(p => p.status === "authorized")));
      return {
        payment: paid?.status === "captured" ? paid : null,
        busy: list.some(p => ["created", "authorized"].includes(p.status))
      };
    },
    signatureOk: async (orderId, paymentId, signature) =>
      same(hmac(`${orderId}|${paymentId}`, secret), signature.toLowerCase()),
    webhookOk: async (raw, signature) => !!hookSecret && same(hmac(raw, hookSecret), String(signature || "")),
    // The idempotency header makes a retried refund safe: Razorpay won't send the money twice for one id.
    refund: (pid, amount, { order, reason, id: key }) =>
      call(
        "POST",
        `/payments/${encodeURIComponent(pid)}/refund`,
        {
          amount,
          speed: "normal",
          receipt: key,
          notes: { order, reason: String(reason || "").slice(0, 200) }
        },
        { "X-Refund-Idempotency": key }
      ),
    createQr: ({ amount, code }) =>
      call("POST", "/payments/qr_codes", {
        type: "upi_qr",
        name: "Agamani",
        usage: "single_use",
        fixed_amount: true,
        payment_amount: amount,
        description: `Order ${code}`,
        close_by: Math.floor(Date.now() / 1000) + 30 * 60,
        notes: { order: code }
      }),
    async qrPayment(qrId) {
      const list = (await call("GET", `/payments/qr_codes/${encodeURIComponent(qrId)}/payments`)).items || [];
      const p = await captured(list.find(x => ["captured", "authorized"].includes(x.status)));
      return p?.status === "captured" ? p : null;
    }
  };
}

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const send = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const result = await send(input, init);
    if (!result.ok && typeof input === "string" &&
        input.startsWith("https://generativelanguage.googleapis.com/v1beta/models/") &&
        input.endsWith(":generateContent")) {
      try {
        const json = await result.clone().json();
        const msg = String(json.error?.message ?? "");
        const known = ["API_KEY_INVALID","API_KEY_SERVICE_BLOCKED","SERVICE_DISABLED","BILLING_DISABLED","API_KEY_HTTP_REFERRER_BLOCKED","API_KEY_IP_ADDRESS_BLOCKED","CONSUMER_SUSPENDED"];
        const reason = (json.error?.details ?? []).map((d: {reason?: string}) => d.reason).find((r: string) => known.includes(r));
        const category = reason ?? (/leaked/i.test(msg) ? "KEY_LEAKED" : /expired/i.test(msg) ? "KEY_EXPIRED" : /not found|no longer available/i.test(msg) ? "MODEL_NOT_FOUND" : /API key not valid/i.test(msg) ? "KEY_INVALID" : /location/i.test(msg) ? "LOCATION" : /quota/i.test(msg) ? "QUOTA" : "OTHER");
        console.warn("ANYQ Gemini failure", result.status, category);
      } catch { /* Diagnostics must never interrupt adaptation. */ }
    }
    return result;
  };
}

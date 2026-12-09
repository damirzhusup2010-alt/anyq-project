export type MediaPart =
  { text: string } | { inlineData: { mimeType: string; data: string } };
export const routerModel = "nvidia/nemotron-3.5-super-vl:free";
export const cloudModel = "@cf/google/gemma-4-26b-a4b-it";
export type Provider = "gemini" | "openrouter" | "cloudflare";

let cachedAccount: { value: string; expires: number } | undefined;
async function cloudAccount(signal: AbortSignal) {
  const supplied = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "";
  const ids = supplied.match(/(?<![a-f0-9])[a-f0-9]{32}(?![a-f0-9])/gi);
  if (ids?.length === 1) return ids[0];
  if (cachedAccount && cachedAccount.expires > Date.now())
    return cachedAccount.value;
  // An AI token sometimes also has Accounts Read. Never guess between multiple accounts.
  const res = await fetch(
    "https://api.cloudflare.com/client/v4/accounts?per_page=2",
    {
      headers: {
        Authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN!.trim(),
      },
      cache: "no-store",
      signal,
    },
  );
  if (res.ok) {
    const data = await res.json();
    if (
      data.result?.length === 1 &&
      /^[a-f0-9]{32}$/i.test(data.result[0].id)
    ) {
      cachedAccount = {
        value: data.result[0].id,
        expires: Date.now() + 300000,
      };
      return cachedAccount.value;
    }
  }
  return null;
}
export async function chatVision(
  provider: Exclude<Provider, "gemini">,
  model: string,
  system: string,
  parts: MediaPart[],
  schema: object,
  signal: AbortSignal,
) {
  const router = provider === "openrouter";
  const account = router ? null : await cloudAccount(signal);
  if (!router && !account)
    return Response.json(
      { error: { status: "INVALID_ACCOUNT" } },
      { status: 403 },
    );
  const url = router
    ? "https://openrouter.ai/api/v1/chat/completions"
    : "https://api.cloudflare.com/client/v4/accounts/" +
      encodeURIComponent(account!) +
      "/ai/run/" +
      model;
  const token = router
    ? process.env.OPENROUTER_API_KEY
    : process.env.CLOUDFLARE_API_TOKEN;
  const content = parts.map((part) => {
    if ("text" in part) return { type: "text", text: part.text };
    const { mimeType, data } = part.inlineData;
    if (mimeType === "application/pdf")
      return {
        type: "file",
        file: {
          filename: "worksheet.pdf",
          file_data: "data:application/pdf;base64," + data,
        },
      };
    return {
      type: "image_url",
      image_url: { url: "data:" + mimeType + ";base64," + data },
    };
  });
  return fetch(url, {
    method: "POST",
    cache: "no-store",
    signal,
    headers: {
      Authorization: "Bearer " + token!.trim(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ...(router ? { model } : {}),
      messages: [
        {
          role: "system",
          content: router
            ? system +
              "\nВерни один объект JSON по схеме: " +
              JSON.stringify(schema)
            : system,
        },
        {
          role: "user",
          content:
            parts.length === 1 && "text" in parts[0] ? parts[0].text : content,
        },
      ],
      ...(router &&
      parts.some(
        (p) => "inlineData" in p && p.inlineData.mimeType === "application/pdf",
      )
        ? { plugins: [{ id: "file-parser", pdf: { engine: "native" } }] }
        : {}),
      ...(router
        ? { max_tokens: 4500 }
        : {
            max_completion_tokens: 3200,
            store: false,
            chat_template_kwargs: { enable_thinking: false },
            response_format: {
              type: "json_schema",
              json_schema: { name: "worksheet", schema },
            },
          }),
      temperature: 0.15,
      ...(router
        ? {
            provider: {
              sort: "throughput",
              max_price: { prompt: 0, completion: 0 },
            },
          }
        : {}),
    }),
  });
}

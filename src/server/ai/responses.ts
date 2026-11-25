interface StructuredRequest {
  name: string;
  schema: object;
  instructions: string;
  input: unknown;
  maxOutputTokens: number;
  signal?: AbortSignal;
}

const providers = {
  openai: { label: "OpenAI", key: "OPENAI_API_KEY", model: "OPENAI_MODEL", defaultModel: "gpt-4.1-mini" },
  deepseek: { label: "DeepSeek", key: "DEEPSEEK_API_KEY", model: "DEEPSEEK_MODEL", defaultModel: "deepseek-flash" },
  gemini: { label: "Gemini", key: "GEMINI_API_KEY", model: "GEMINI_MODEL", defaultModel: "gemini-3.5-flash-lite" }
} as const;
type Provider = keyof typeof providers;

function configuredProvider() {
  const id = (process.env.AI_PROVIDER?.trim().toLowerCase() || "openai") as Provider;
  if (!Object.hasOwn(providers, id)) return null;
  const provider = providers[id];
  const key = process.env[provider.key]?.trim();
  const model = process.env[provider.model]?.trim() || provider.defaultModel;
  return key ? { id, key, model, label: provider.label } : null;
}

export function aiProviderLabel(): string | null {
  return configuredProvider()?.label || null;
}

export async function requestStructuredOutput(request: StructuredRequest): Promise<string> {
  const provider = configuredProvider();
  if (!provider) throw new Error("AI is not configured.");
  const timeout = AbortSignal.timeout(40_000);
  const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
  const { id, key, model } = provider;
  const input = JSON.stringify(request.input);
  const post = (url: string, body: object, auth = { Authorization: `Bearer ${key}` } as Record<string, string>) =>
    fetch(url, { method: "POST", signal, redirect: "error", headers: { "Content-Type": "application/json", ...auth }, body: JSON.stringify(body) })
      .then(response => {
        if (!response.ok) throw new Error("The AI provider could not process the request.");
        return response.json();
      });

  if (id === "gemini") {
    const result = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      systemInstruction: { parts: [{ text: request.instructions }] },
      contents: [{ role: "user", parts: [{ text: input }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: request.schema, maxOutputTokens: request.maxOutputTokens }
    }, { "x-goog-api-key": key }) as { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    const candidate = result.candidates?.[0];
    return candidate?.finishReason === "STOP" ? (candidate.content?.parts || []).filter(part => !part.thought).map(part => part.text || "").join("") : "";
  }

  if (id === "deepseek") {
    const result = await post("https://api.deepseek.com/chat/completions", {
      model, thinking: { type: "disabled" }, max_tokens: request.maxOutputTokens, response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `${request.instructions}\nOutput a JSON object matching this JSON Schema: ${JSON.stringify(request.schema)}` },
        { role: "user", content: input }
      ]
    }) as { choices?: { finish_reason?: string; message?: { content?: string | null } }[] };
    const choice = result.choices?.[0];
    return choice?.finish_reason === "stop" ? choice.message?.content?.trim() || "" : "";
  }

  const result = await post("https://api.openai.com/v1/responses", {
    model, store: false, max_output_tokens: request.maxOutputTokens, instructions: request.instructions, input,
    text: { format: { type: "json_schema", name: request.name, strict: true, schema: request.schema } }
  }) as { status?: string; output?: { type: string; content?: { type: string; text?: string }[] }[] };
  if (result.status && result.status !== "completed") return "";
  return (result.output || []).filter(o => o.type === "message").flatMap(o => o.content || [])
    .filter(c => c.type === "output_text").map(c => c.text || "").join("");
}

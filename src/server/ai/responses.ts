interface StructuredRequest {
  name: string;
  schema: object;
  instructions: string;
  input: unknown;
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export async function requestStructuredOutput(request: StructuredRequest): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("AI is not configured.");
  const timeout = AbortSignal.timeout(40_000);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: request.signal ? AbortSignal.any([request.signal, timeout]) : timeout,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      store: false,
      max_output_tokens: request.maxOutputTokens,
      instructions: request.instructions,
      input: JSON.stringify(request.input),
      text: { format: { type: "json_schema", name: request.name, strict: true, schema: request.schema } }
    })
  });
  if (!response.ok) throw new Error("The AI provider could not process the request.");
  const result = await response.json() as { status?: string; output?: { type: string; content?: { type: string; text?: string }[] }[] };
  if (result.status === "incomplete") return "";
  return (result.output || []).filter(o => o.type === "message").flatMap(o => o.content || [])
    .filter(c => c.type === "output_text").map(c => c.text || "").join("");
}

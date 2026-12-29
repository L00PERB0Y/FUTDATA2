const GEMINI_MODEL = 'gemini-3-flash-preview';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const MAX_BODY_BYTES = 200_000;
const ALLOWED_FIELDS = ['contents', 'tools', 'generationConfig', 'systemInstruction'] as const;

export interface ProxyResult {
  status: number;
  body: unknown;
}

const errorResult = (status: number, message: string): ProxyResult => ({
  status,
  body: { error: { message } },
});

export async function proxyGeminiRequest(rawBody: string, apiKey: string | undefined): Promise<ProxyResult> {
  if (!apiKey) {
    return errorResult(500, 'GEMINI_API_KEY no está configurada en el servidor.');
  }
  if (rawBody.length > MAX_BODY_BYTES) {
    return errorResult(413, 'La solicitud es demasiado grande.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return errorResult(400, 'JSON inválido.');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.contents)) {
    return errorResult(400, 'Falta el campo "contents".');
  }

  const payload: Record<string, unknown> = {};
  for (const field of ALLOWED_FIELDS) {
    if (parsed[field] !== undefined) payload[field] = parsed[field];
  }

  try {
    const upstream = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(payload),
    });
    const data = await upstream.json().catch(() => ({}));
    return { status: upstream.status, body: data };
  } catch {
    return errorResult(502, 'No se pudo contactar con Gemini.');
  }
}

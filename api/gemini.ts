import { proxyGeminiRequest } from '../server/gemini-proxy.js';

export async function POST(request: Request): Promise<Response> {
  const { status, body } = await proxyGeminiRequest(await request.text(), process.env.GEMINI_API_KEY);
  return Response.json(body, { status });
}

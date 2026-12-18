export const type = 'http.request';

export async function execute({
  url, method = 'GET', headers = {}, body, timeoutMs = 30000, failOnError = true,
}) {
  if (!url) throw new Error('http.request: "url" is required');
  const hasBody = body !== undefined && body !== null;
  const res = await fetch(url, {
    method,
    headers: { ...(hasBody && typeof body === 'object' ? { 'content-type': 'application/json' } : {}), ...headers },
    body: hasBody ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let parsed = text;
  try { parsed = JSON.parse(text); } catch { /* نص عادي */ }
  if (!res.ok && failOnError) {
    throw new Error(`http.request: ${res.status} ${res.statusText}: ${text.slice(0, 200)}`);
  }
  return { status: res.status, ok: res.ok, body: parsed };
}

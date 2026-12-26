import { dataUrl } from "./dataUrl.ts";

/**
 * JSON을 불러옵니다. `signal`이나 `timeout`(ms)이 지나면 중단합니다.
 * 응답이 OK가 아니면 이 요청의 사용자용 메시지인 `error`로 예외를 던집니다.
 */
export async function fetchJson<T>(
  url: string | URL,
  {
    signal,
    timeout,
    error,
    cache,
    gzip,
  }: {
    signal: AbortSignal;
    timeout?: number;
    error: string;
    cache?: RequestCache;
    gzip?: boolean;
  },
): Promise<T> {
  const resolvedUrl = typeof url === "string" ? dataUrl(url) : url;
  const response = await fetch(resolvedUrl, {
    cache,
    signal: timeout ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : signal,
  });
  if (!response.ok) throw new Error(error);
  if (!gzip) return response.json();

  const buffer = await response.arrayBuffer();
  const signature = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 2));
  // HTTP may already have decoded the file using Content-Encoding.
  const data = signature[0] === 0x1f && signature[1] === 0x8b
    ? new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"))
    : buffer;
  return new Response(data).json();
}

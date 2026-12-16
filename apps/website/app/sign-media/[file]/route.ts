// Next's image optimizer resolves local URLs inside Next, bypassing Express's public proxy.
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: {params: Promise<{file: string}>}) {
  const {file} = await context.params;
  if (!/^[a-f0-9]{64}(?:-[1-5])?\.jpg$/.test(file)) return new Response(null, {status: 404});
  const origin = process.env.API_INTERNAL_ORIGIN ?? "";
  if (!/^http:\/\/(?:127\.0\.0\.1|\[::1\]):\d+\/?$/.test(origin) && !/^https:\/\/[^/?#@]+\/?$/.test(origin)) {
    return new Response(null, {status: 503});
  }
  const upstream = await fetch(new URL(`/sign-media/${file}`, origin), {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  if (!upstream.ok) return new Response(null, {status: upstream.status});
  if (!upstream.headers.get("content-type")?.startsWith("image/jpeg")) return new Response(null, {status: 404});
  return new Response(upstream.body, {headers: {
    "Content-Type": "image/jpeg",
    "Cache-Control": upstream.headers.get("cache-control") ?? "public, max-age=86400, must-revalidate",
  }});
}

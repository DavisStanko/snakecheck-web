export default {
  async fetch(request, env) {
    const secret = request.headers.get("X-Proxy-Secret");
    if (!secret || secret !== env.PROXY_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }
    const target = request.headers.get("X-Target-URL");
    if (!target) {
      return new Response("Missing X-Target-URL header", { status: 400 });
    }
    let url;
    try {
      url = new URL(target);
    } catch {
      return new Response("X-Target-URL is not a valid URL", { status: 400 });
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return new Response("Only http and https targets are supported", { status: 400 });
    }
    const headers = new Headers(request.headers);
    headers.delete("X-Proxy-Secret");
    headers.delete("X-Target-URL");
    headers.delete("host");
    const init = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }
    const started = Date.now();
    let upstream;
    try {
      upstream = await fetch(url.toString(), init);
    } catch (error) {
      return new Response(`Upstream fetch failed: ${error.message}`, { status: 502 });
    }
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.set("X-Upstream-Ms", String(Date.now() - started));
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  },
};

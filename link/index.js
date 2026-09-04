const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range",
};

function decodePayload(value) {
  const decoded = atob(value);
  try {
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.url === "string") {
      return {
        targetUrl: parsed.url,
        sourceHeaders: parsed.headers && typeof parsed.headers === "object" ? parsed.headers : {},
      };
    }
  } catch {}
  return { targetUrl: decoded, sourceHeaders: {} };
}

function buildPayload(workerOrigin, targetUrl, sourceHeaders = {}) {
  const proxy = new URL(workerOrigin);
  proxy.searchParams.set("payload", btoa(JSON.stringify({ url: targetUrl, headers: sourceHeaders })));
  return proxy.toString();
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const workerOrigin = url.origin + url.pathname;

    const payload = url.searchParams.get("payload");
    if (!payload) {
      return new Response("Missing payload", { status: 400, headers: corsHeaders });
    }

    let targetUrl, sourceHeaders;
    try {
      ({ targetUrl, sourceHeaders } = decodePayload(payload));
      new URL(targetUrl);
    } catch {
      return new Response("Invalid payload", { status: 400, headers: corsHeaders });
    }

    try {
      const targetReqHeaders = new Headers();

      const srcUA = sourceHeaders["User-Agent"] || sourceHeaders["user-agent"];
      const srcRef = sourceHeaders["Referer"] || sourceHeaders["referer"];

      targetReqHeaders.set("User-Agent", srcUA || request.headers.get("User-Agent") || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36");
      if (srcRef) targetReqHeaders.set("Referer", srcRef);
      targetReqHeaders.set("Accept", "*/*");

      const range = request.headers.get("Range");
      if (range) targetReqHeaders.set("Range", range);

      let response = await fetch(targetUrl, { headers: targetReqHeaders, redirect: "follow" });

      if (response.status === 403) {
        await response.body?.cancel();
        targetReqHeaders.delete("Referer");
        response = await fetch(targetUrl, { headers: targetReqHeaders, redirect: "follow" });
      }

      if (response.status === 403) {
        await response.body?.cancel();
        const bare = new Headers({ "User-Agent": "Mozilla/5.0", "Accept": "*/*" });
        if (range) bare.set("Range", range);
        response = await fetch(targetUrl, { headers: bare, redirect: "follow" });
      }

      if (response.status === 403) {
        await response.body?.cancel();
        return new Response(null, {
          status: 302,
          headers: {
            "Location": targetUrl,
            ...corsHeaders,
          },
        });
      }

      if (!response.ok) {
        return new Response(JSON.stringify({
          error: "Upstream CDN error",
          status: response.status,
          targetUrl,
        }), {
          status: response.status,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const contentType = response.headers.get("Content-Type") || "";
      const finalUrl = response.url || targetUrl;

      if (finalUrl.includes(".m3u8") || contentType.includes("mpegurl") || contentType.includes("x-mpegURL")) {
        const text = await response.text();
        const makeProxy = (target) => buildPayload(workerOrigin, new URL(target, finalUrl).href, sourceHeaders);

        const rewritten = text.split("\n").map(line => {
          line = line.trim();
          if (!line) return line;

          if (line.startsWith("#")) {
            if (line.includes('URI="')) {
              return line.replace(/URI="(.*?)"/g, (match, uri) => {
                return `URI="${makeProxy(new URL(uri, finalUrl).href)}"`;
              });
            }
            return line;
          }

          return makeProxy(new URL(line, finalUrl).href);
        }).join("\n");

        return new Response(rewritten, {
          headers: {
            "Content-Type": "application/vnd.apple.mpegurl",
            "Cache-Control": "no-store",
            ...corsHeaders,
          },
        });
      }

      const responseHeaders = new Headers(corsHeaders);
      if (contentType) responseHeaders.set("Content-Type", contentType);
      responseHeaders.set("Cache-Control", "no-store");

      const cl = response.headers.get("Content-Length");
      if (cl) responseHeaders.set("Content-Length", cl);
      const cr = response.headers.get("Content-Range");
      if (cr) responseHeaders.set("Content-Range", cr);

      return new Response(response.body, {
        status: response.status,
        headers: responseHeaders,
      });

    } catch (err) {
      return new Response(JSON.stringify({ error: err.message, targetUrl }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
  },
};

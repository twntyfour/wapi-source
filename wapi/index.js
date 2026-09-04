const INTERNAL_SECRET = "super-secret-key-12345";
const SRCAPI_URL = "https://srcapi.twnty.top/fetch";
const LINK_URL = "https://link.twnty.top/stream";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);

    if (url.pathname !== "/stream") {
      return new Response("Not Found", { status: 404, headers: corsHeaders });
    }

    const WHITELISTED_DOMAINS = [
      "twnty.top",
      "waffle.top",
    ];

    const origin = request.headers.get("Origin") || request.headers.get("Referer") || "";

    if (!origin) {
      return new Response(JSON.stringify({ error: "Forbidden: no origin header" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    let hostname = "";
    try {
      hostname = new URL(origin).hostname;
    } catch {
      return new Response(JSON.stringify({ error: "Forbidden: invalid origin" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const isAllowed = WHITELISTED_DOMAINS.some(domain =>
      hostname === domain || hostname.endsWith(`.${domain}`)
    );

    if (!isAllowed) {
      return new Response(JSON.stringify({ error: "Forbidden: domain not whitelisted" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const tmdbId = url.searchParams.get("id");
    const type = url.searchParams.get("type") || "movie";
    const season = url.searchParams.get("season");
    const episode = url.searchParams.get("episode");

    if (!tmdbId) {
      return new Response(JSON.stringify({ error: "Missing required parameter: id" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (type !== "movie" && type !== "tv") {
      return new Response(JSON.stringify({ error: "type must be movie or tv" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (type === "tv" && (!season || !episode)) {
      return new Response(JSON.stringify({ error: "TV streams require season and episode" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    try {
      const srcapiPayload = { tmdbId, type, season, episode };

      const srcapiReq = await fetch(SRCAPI_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${INTERNAL_SECRET}`,
        },
        body: JSON.stringify(srcapiPayload),
      });

      if (!srcapiReq.ok) {
        const errorText = await srcapiReq.text();
        let detail = errorText;
        try { detail = JSON.parse(errorText).error || errorText; } catch {}
        return new Response(JSON.stringify({ error: "Upstream source error", detail }), {
          status: 502,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const srcapiData = await srcapiReq.json();
      const { streamUrl, headers: sourceHeaders = {} } = srcapiData;

      if (!streamUrl) {
        return new Response(JSON.stringify({ error: "No stream found", srcapiResponse: srcapiData }), {
          status: 404,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const encodedPayload = btoa(JSON.stringify({
        url: streamUrl,
        headers: sourceHeaders,
      }));

      const proxyAssetLink = new URL(LINK_URL);
      proxyAssetLink.searchParams.set("payload", encodedPayload);

      return new Response(JSON.stringify({ url: proxyAssetLink.toString() }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });

    } catch (err) {
      return new Response(JSON.stringify({ error: "Internal Server Error", msg: err.message }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
  },
};

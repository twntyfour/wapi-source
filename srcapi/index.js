import { extractMeowTV } from "./sources/meowtv.js";

const INTERNAL_SECRET = "super-secret-key-12345";

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const authHeader = request.headers.get("Authorization");
    if (!authHeader || authHeader !== `Bearer ${INTERNAL_SECRET}`) {
      return new Response("Unauthorized", { status: 401 });
    }

    try {
      const payload = await request.json();
      const { tmdbId, type, season, episode } = payload;

      if (!tmdbId) {
        return new Response(JSON.stringify({ error: "Missing tmdbId" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const result = await extractMeowTV(tmdbId, type || "movie", season, episode);

      if (!result || !result.url) {
        return new Response(JSON.stringify({ error: "No stream found from MeowTV" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({
        streamUrl: result.url,
        headers: result.headers || {},
      }), {
        headers: { "Content-Type": "application/json" },
      });

    } catch (err) {
      return new Response(JSON.stringify({
        error: err.message,
      }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
};

import { proxyFetch } from "../utils/proxy.js";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
  "Origin": "https://meowtv.ru",
  "Referer": "https://meowtv.ru/",
};

const STREAM_HEADERS = {
  "User-Agent": HEADERS["User-Agent"],
  "Referer": "https://meowtv.ru/",
};

const API = "https://enc-dec.app/api";

const movieServers = [
  { id: "ipcloud", label: "IPcloud" },
  { id: "dcloud", label: "Dcloud" },
  { id: "hindiv3", label: "Hindi v3" },
];

const tvServers = [
  { id: "dcloud", label: "Dcloud" },
  { id: "hindiv3", label: "Hindi v3" },
  { id: "ipcloud", label: "IPcloud" },
];

function findStreamUrl(result) {
  if (!result) return null;

  if (typeof result === "string" && result.startsWith("http")) {
    return { url: result, headers: { ...STREAM_HEADERS } };
  }

  if (typeof result === "object" && !Array.isArray(result)) {
    if (typeof result.url === "string" && result.url.startsWith("http")) {
      return {
        url: result.url,
        headers: {
          ...STREAM_HEADERS,
          ...(result.headers && typeof result.headers === "object" ? result.headers : {}),
        },
      };
    }

    for (const key of ["stream", "link", "src", "source", "file", "hls", "m3u8"]) {
      if (typeof result[key] === "string" && result[key].startsWith("http")) {
        return { url: result[key], headers: { ...STREAM_HEADERS } };
      }
    }
  }

  return null;
}

export async function extractMeowTV(tmdbId, type = "movie", season = "", episode = "") {
  const errors = [];
  const servers = type === "tv" ? tvServers : movieServers;

  for (const server of servers) {
    let url;
    if (type === "tv") {
      url = `https://api.meowtv.ru/streams/tv/${tmdbId}/${season}/${episode}?s=${server.id}`;
    } else {
      url = `https://api.meowtv.ru/streams/movie/${tmdbId}?s=${server.id}`;
    }

    try {
      const response = await proxyFetch(url, {
        method: "GET",
        headers: HEADERS,
      });

      if (!response.ok) {
        errors.push(`${server.label} returned HTTP ${response.status}`);
        continue;
      }

      const data = await response.json();
      if (!data) {
        errors.push(`${server.label} returned empty data`);
        continue;
      }

      const decResponse = await fetch(`${API}/dec-meowtv`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Origin": "https://enc-dec.app",
          "Referer": "https://enc-dec.app/",
        },
        body: JSON.stringify({ data }),
      });

      if (!decResponse.ok) {
        errors.push(`dec-meowtv returned HTTP ${decResponse.status} for ${server.label}`);
        continue;
      }

      const decData = await decResponse.json();

      if (decData.status !== 200) {
        errors.push(`dec-meowtv error for ${server.label}: ${decData.error || "unknown"}`);
        continue;
      }

      const source = findStreamUrl(decData.result);

      if (!source) {
        errors.push(`No stream URL in ${server.label} result: ${JSON.stringify(decData.result).slice(0, 200)}`);
        continue;
      }

      return source;

    } catch (err) {
      errors.push(`${server.label} threw: ${err.message}`);
    }
  }

  throw new Error(`All MeowTV servers failed for ${type}/${tmdbId}. Errors: ${errors.join(" | ")}`);
}

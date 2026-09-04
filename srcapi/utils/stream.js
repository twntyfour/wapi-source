// Shared helper to locate a playable stream URL inside arbitrary decrypted JSON.
//
// Source responses vary wildly in shape (arrays of { file, label } objects,
// nested { stream: { url: ... } }, plain strings, ...). This walks the whole
// structure and:
//   1. prefers any string that points at an HLS playlist (.m3u8), then
//   2. falls back to any other http(s) media URL.
// Subtitle (.vtt/.srt/...) and image files are never treated as the stream.

const SUBTITLE_RE = /\.(vtt|srt|ass|ssa|sub|dfxp)(\?|#|$)/i;
const IMAGE_RE = /\.(png|jpe?g|gif|webp|ico|bmp)(\?|#|$)/i;

function isMediaUrl(value) {
  if (typeof value !== "string") return false;
  if (!value.startsWith("http")) return false;
  if (SUBTITLE_RE.test(value) || IMAGE_RE.test(value)) return false;
  return true;
}

function isHlsUrl(value) {
  return isMediaUrl(value) && value.includes(".m3u8");
}

// Depth-first walk. Returns the first string that satisfies `test`, or null.
function walk(obj, test) {
  if (typeof obj === "string") {
    return test(obj) ? obj : null;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = walk(item, test);
      if (found) return found;
    }
    return null;
  }

  if (obj && typeof obj === "object") {
    for (const value of Object.values(obj)) {
      const found = walk(value, test);
      if (found) return found;
    }
  }

  return null;
}

export function findStreamUrl(obj) {
  // Prefer an explicit HLS playlist anywhere in the payload...
  const hls = walk(obj, isHlsUrl);
  if (hls) return hls;

  // ...otherwise fall back to whatever playable media URL exists.
  return walk(obj, isMediaUrl);
}

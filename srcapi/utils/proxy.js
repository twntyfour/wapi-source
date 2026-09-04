export async function proxyFetch(targetUrl, options = {}) {
  const randomIP = [
    Math.floor(Math.random() * 223) + 1,
    Math.floor(Math.random() * 254) + 1,
    Math.floor(Math.random() * 254) + 1,
    Math.floor(Math.random() * 254) + 1,
  ].join(".");

  const spoofHeaders = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "X-Forwarded-For": randomIP,
    "True-Client-IP": randomIP,
    "Client-IP": randomIP,
  };

  const finalHeaders = {
    ...spoofHeaders,
    ...(options.headers || {}),
  };

  const finalOptions = {
    ...options,
    headers: finalHeaders,
  };

  return fetch(targetUrl, finalOptions);
}

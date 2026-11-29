// Vercel adapter: shares the exact ESPN proxy logic used by the Cloudflare build (api/_espn-core.mjs).
module.exports = async (req, res) => {
  const core = await import('./_espn-core.mjs');
  const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const request = new Request(url.toString(), { method: req.method });
  const response = req.method === 'OPTIONS' ? await core.onRequestOptions() : await core.onRequestGet({ request });
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
};

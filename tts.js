/**
 * Netlify Serverless Function: TTS Proxy
 * Fetches Google TTS server-to-server (bypasses browser Referer/CORS restrictions).
 * Call: /.netlify/functions/tts?text=hello&lang=km
 */
const https = require('https');
const http  = require('http');

exports.handler = async (event) => {
  const qs   = event.queryStringParameters || {};
  const text = (qs.text || '').trim();
  const lang = qs.lang || 'km';

  if (!text) {
    return { statusCode: 400, body: 'Missing ?text= parameter' };
  }

  // Google TTS endpoint — spoofed Referer so the server doesn't block us
  const ttsUrl = `https://translate.google.com/translate_tts`
    + `?ie=UTF-8`
    + `&q=${encodeURIComponent(text)}`
    + `&tl=${encodeURIComponent(lang)}`
    + `&client=tw-ob`
    + `&ttsspeed=0.8`;

  return fetchAudio(ttsUrl);
};

function fetchAudio(url) {
  return new Promise((resolve) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, {
      headers: {
        'Referer'   : 'https://translate.google.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
                    + 'AppleWebKit/537.36 (KHTML, like Gecko) '
                    + 'Chrome/124.0.0.0 Safari/537.36',
        'Accept'    : 'audio/webm,audio/ogg,audio/wav,audio/*;q=0.9,*/*;q=0.5',
      },
    }, (upstream) => {
      // Follow redirects (Google sometimes 302s)
      if (upstream.statusCode === 301 || upstream.statusCode === 302) {
        return resolve(fetchAudio(upstream.headers.location));
      }
      if (upstream.statusCode !== 200) {
        return resolve({
          statusCode: upstream.statusCode,
          body: `Upstream returned HTTP ${upstream.statusCode}`,
        });
      }
      const chunks = [];
      upstream.on('data', (d) => chunks.push(d));
      upstream.on('end', () => {
        resolve({
          statusCode: 200,
          headers: {
            'Content-Type' : 'audio/mpeg',
            'Cache-Control': 'public, max-age=86400',
            'Access-Control-Allow-Origin': '*',
          },
          body: Buffer.concat(chunks).toString('base64'),
          isBase64Encoded: true,
        });
      });
      upstream.on('error', (e) =>
        resolve({ statusCode: 502, body: e.message })
      );
    });

    req.on('error', (e) =>
      resolve({ statusCode: 500, body: e.message })
    );
    req.setTimeout(10_000, () => {
      req.destroy();
      resolve({ statusCode: 504, body: 'Upstream timeout' });
    });
  });
}

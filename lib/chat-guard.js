const buckets = new Map();

function allowedOrigins() {
  const raw = process.env.CHAT_ALLOWED_ORIGINS || '';
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length) return list;
  return ['https://havelarenovation.com', 'https://www.havelarenovation.com'];
}

export function corsOriginForRequest(req) {
  const origin = req.headers.get('origin') || '';
  if (!origin) return null;
  try {
    const u = new URL(origin);
    const ok = allowedOrigins().some((a) => {
      try {
        const b = new URL(a);
        return b.origin === u.origin;
      } catch {
        return false;
      }
    });
    return ok ? origin : null;
  } catch {
    return null;
  }
}

function requestFromAllowedSite(req) {
  if (corsOriginForRequest(req)) return true;

  const host = (req.headers.get('host') || '').split(':')[0].toLowerCase();
  const vercelHost = (process.env.VERCEL_URL || '').split(':')[0].toLowerCase();
  if (vercelHost && host === vercelHost) return true;

  const referer = req.headers.get('referer') || '';
  if (referer) {
    try {
      const rh = new URL(referer).hostname.toLowerCase();
      if (vercelHost && rh === vercelHost) return true;
      return allowedOrigins().some((a) => {
        try {
          return new URL(a).hostname.toLowerCase() === rh;
        } catch {
          return false;
        }
      });
    } catch {
      /* ignore */
    }
  }

  return allowedOrigins().some((a) => {
    try {
      return new URL(a).hostname.toLowerCase() === host;
    } catch {
      return false;
    }
  });
}

export function assertChatAuthorized(req) {
  const isProd =
    process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  if (!isProd) return;

  if (requestFromAllowedSite(req)) return;

  const secret = process.env.CHAT_API_SECRET?.trim();
  if (secret && req.headers.get('x-chat-api-secret')?.trim() === secret) {
    return;
  }

  const err = new Error('Forbidden');
  err.status = 403;
  throw err;
}

export function checkChatRateLimit(req) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  const key = `chat:${ip}`;
  const windowMs = 60_000;
  const max = 12;
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.windowStart > windowMs) {
    buckets.set(key, { count: 1, windowStart: now });
    return;
  }
  if (b.count >= max) {
    const err = new Error('Too many requests');
    err.status = 429;
    throw err;
  }
  b.count += 1;
}
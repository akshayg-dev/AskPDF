const buckets = new Map();
let lastCleanup = 0;

// Process-local protection for credential endpoints; Redis-backed policy can replace this later.
export const rateLimit = ({ windowMs = 60_000, max = 20 } = {}) => (req, res, next) => {
  const key = `${req.ip}:${req.baseUrl}${req.path}`;
  const now = Date.now();
  if (now - lastCleanup > windowMs || buckets.size > 10000) {
    for (const [bucketKey, value] of buckets) if (value.resetAt <= now) buckets.delete(bucketKey);
    lastCleanup = now;
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', max - 1);
    res.setHeader('RateLimit-Reset', Math.ceil(resetAt / 1000));
    return next();
  }
  bucket.count += 1;
  res.setHeader('RateLimit-Limit', max);
  res.setHeader('RateLimit-Remaining', Math.max(0, max - bucket.count));
  res.setHeader('RateLimit-Reset', Math.ceil(bucket.resetAt / 1000));
  if (bucket.count > max) return res.status(429).json({ success: false, message: 'Too many requests' });
  return next();
};

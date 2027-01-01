// Request limits for endpoints that can be abused without logging in (password guessing,
// mass sign-ups, form spam, alert floods).
import crypto from "node:crypto";
import RateLimit from "./models/RateLimit.js";
import { connectDB } from "./db.js";
import { wrap } from "./auth.js";

// Netlify sets this header itself, so a caller can't fake it (unlike X-Forwarded-For)
export const clientIp = (req) => String(req.headers["x-nf-client-connection-ip"] || req.socket?.remoteAddress || "unknown");

// The stored key is a hash, so no IP addresses or emails are kept
const keyFor = (...parts) => crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex");

export async function hit(name, caller, { windowSec, now = Date.now(), model = RateLimit }) {
  const windowMs = windowSec * 1000;
  const slot = Math.floor(now / windowMs);
  const end = (slot + 1) * windowMs;
  const _id = keyFor(name, caller, slot);
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } };
  const run = () => model.findOneAndUpdate({ _id }, update, { upsert: true, new: true });
  let doc;
  try {
    doc = await run();
  } catch (err) {
    if (err.code !== 11000) throw err; // two first requests raced to create the counter
    doc = await run();
  }
  return { count: doc.count, retryAfter: Math.max(1, Math.ceil((end - now) / 1000)) };
}

/** Express middleware: at most `max` requests per `windowSec` for each caller (`by`, default the IP address). */
export const limit = (name, { max, windowSec, by = clientIp }) => wrap(async (req, res, next) => {
  await connectDB();
  const { count, retryAfter } = await hit(name, by(req), { windowSec });
  if (count <= max) return next();
  res.set("Retry-After", String(retryAfter));
  const wait = retryAfter < 90 ? "a minute" : `${Math.ceil(retryAfter / 60)} minutes`;
  res.status(429).json({ ok: false, error: `Too many attempts. Please try again in ${wait}.` });
});

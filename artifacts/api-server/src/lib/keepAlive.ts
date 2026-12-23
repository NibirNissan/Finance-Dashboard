import { logger } from "./logger";

// Render's free plan stops a web service after 15 minutes without inbound
// traffic, so request our own public URL more often than that.
const PING_INTERVAL_MS = 10 * 60 * 1000;
const PING_TIMEOUT_MS = 30 * 1000;

/**
 * Keeps the service awake on Render. RENDER_EXTERNAL_URL is set by Render
 * itself, so this does nothing locally or on other hosts. Set
 * KEEP_ALIVE=false to turn it off (e.g. after moving to a paid plan).
 */
export function startKeepAlive(intervalMs = PING_INTERVAL_MS): void {
  const baseUrl = process.env["RENDER_EXTERNAL_URL"];
  if (!baseUrl || process.env["KEEP_ALIVE"] === "false") return;

  // /api/healthz does not query the database, so the database can still idle.
  const url = new URL("/api/healthz", baseUrl);

  setInterval(async () => {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      });
      await res.arrayBuffer();
      if (!res.ok) {
        logger.warn({ status: res.status }, "Keep-alive ping failed");
      }
    } catch (err) {
      logger.warn({ err }, "Keep-alive ping failed");
    }
  }, intervalMs).unref();

  logger.info({ url: url.href, intervalMs }, "Keep-alive enabled");
}

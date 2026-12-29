import "server-only";

import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/*
 * Gets a website's own icon, straight from that website, so no logo service learns who you pay.
 * The address is one a person typed, so it may only reach the public internet: every address it
 * resolves to is checked at the moment of connecting, also after a redirect.
 */

const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

export const isPublicAddress = (address: string) => {
  const family = isIP(address);
  return family !== 0 && !blocked.check(address, family === 4 ? "ipv4" : "ipv6");
};

const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 4);
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) return callback(new Error("Not a public address"), "", 4);
    if (options.all) return (callback as unknown as (e: null, a: typeof addresses) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** Whether the server may ask this address: https on the usual port, by name. */
export function allowedUrl(url: URL) {
  return url.protocol === "https:" && !url.port && !url.username && !url.password && url.hostname.includes(".") && !isIP(url.hostname) && !url.hostname.startsWith("[");
}

type Fetched = { url: URL; body: Buffer };

function get(url: URL, limit: number, signal: AbortSignal, redirects = 3): Promise<Fetched> {
  return new Promise((resolve, reject) => {
    if (!allowedUrl(url)) return reject(new Error("Address not allowed"));
    const req = request(url, { lookup: publicLookup, signal, headers: { "user-agent": "Mozilla/5.0 (compatible; icon fetch)", "accept-encoding": "identity", accept: "*/*" } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location && redirects > 0) {
        res.destroy();
        return resolve(get(new URL(res.headers.location, url), limit, signal, redirects - 1));
      }
      if (status !== 200) {
        res.destroy();
        return reject(new Error(`Status ${status}`));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
        size += chunk.length;
        // The icon links are near the top of a page, so a long one can be cut off.
        if (size > limit) {
          res.destroy();
          resolve({ url, body: Buffer.concat(chunks) });
        }
      });
      res.on("end", () => resolve({ url, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

/** The picture type by its first bytes; null for anything else (SVG included). */
export function imageType(body: Buffer) {
  const start = body.subarray(0, 12).toString("latin1");
  if (start.startsWith("\x89PNG")) return "image/png";
  if (start.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (start.startsWith("\0\0\x01\0")) return "image/x-icon";
  if (start.startsWith("GIF8")) return "image/gif";
  if (start.startsWith("RIFF") && start.slice(8) === "WEBP") return "image/webp";
  return null;
}

/** The icons a page names, best first: the large home-screen ones, then by size. */
export function iconLinks(html: string, base: URL) {
  const found: { url: URL; score: number }[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((v) => v !== undefined);
    const rel = attribute("rel")?.toLowerCase() ?? "";
    const href = attribute("href")?.replaceAll("&amp;", "&");
    if (!href || !/(^|\s)(icon|apple-touch-icon|apple-touch-icon-precomposed)(\s|$)/.test(rel) || /\.svg(\?|$)/i.test(href)) continue;
    const size = Number(/(\d+)x\d+/i.exec(attribute("sizes") ?? "")?.[1] ?? 0);
    try {
      found.push({ url: new URL(href, base), score: (rel.includes("apple") ? 1000 : 0) + size });
    } catch {
      // A broken address names no icon.
    }
  }
  return found.sort((a, b) => b.score - a.score).map((icon) => icon.url);
}

/** The best icon of the site at `website`, or null when it has none that can be read. */
export async function siteLogo(website: string) {
  const signal = AbortSignal.timeout(10_000);
  const home = new URL(website);
  // A page that can't be read may still have the usual icon files.
  const page = await get(home, 500_000, signal).catch(() => null);
  const base = page?.url ?? home;
  const candidates = [
    ...(page ? iconLinks(page.body.toString("utf8"), base) : []).slice(0, 4),
    new URL("/apple-touch-icon.png", base),
    new URL("/favicon.ico", base),
  ];
  for (const url of candidates) {
    const file = await get(url, 1_000_000, signal).catch(() => null);
    if (!file || file.body.length > 1_000_000) continue;
    const type = imageType(file.body);
    if (type) return `data:${type};base64,${file.body.toString("base64")}`;
  }
  return null;
}

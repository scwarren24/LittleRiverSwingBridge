// Local development server: serves public/ and the api/ functions the
// same way Vercel does. Run with `npm run dev`, then open http://localhost:3000
// Not used on Vercel.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import * as camera from "./api/camera.js";
import * as check from "./api/check.js";
import * as status from "./api/status.js";
import * as subscribe from "./api/subscribe.js";

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = join(import.meta.dirname, "public");

const API = {
  "/api/camera": camera,
  "/api/check": check,
  "/api/status": status,
  "/api/subscribe": subscribe,
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
};

async function sendResponse(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://${req.headers.host}`);

  if (Object.hasOwn(API, pathname)) {
    const handler = API[pathname][req.method];
    if (!handler) return res.writeHead(405).end();
    const chunks = await req.toArray();
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    return sendResponse(res, await handler(new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers, body })));
  }

  const file = normalize(join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname));
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end();
    return;
  }

  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
  }
}).listen(PORT, () => {
  console.log(`Little River bridge cam: http://localhost:${PORT}`);
});

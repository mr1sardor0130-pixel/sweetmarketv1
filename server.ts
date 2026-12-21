import express from "express";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { createApiApp } from "./src/server/app.ts";
import {
  injectSeoMetadataIntoHtml,
  resolveOriginFromSeoRequest,
  resolveRouteSeoMetadata,
} from "./src/lib/serverSeo.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveListenPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--port" && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
    } else if (arg.startsWith("--port=")) {
      const parsed = Number(arg.slice("--port=".length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
    }
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) {
    return envPort;
  }
  return 3000;
}

function isHtmlPageNavigationRequest(req: express.Request): boolean {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const urlPath = (req.path || "/").toLowerCase();
  if (
    urlPath.startsWith("/api/") ||
    urlPath.startsWith("/@") ||
    urlPath.startsWith("/src/") ||
    urlPath.startsWith("/assets/") ||
    urlPath.startsWith("/node_modules/")
  ) {
    return false;
  }
  if (
    urlPath === "/robots.txt" ||
    urlPath === "/robot.txt" ||
    urlPath === "/sitemap.xml" ||
    urlPath === "/llms.txt" ||
    urlPath === "/llms-full.txt" ||
    urlPath === "/manifest.json" ||
    urlPath === "/google5053840b9156b3d0.html"
  ) {
    return false;
  }
  if (/\.[a-z0-9]{1,8}$/i.test(urlPath) && !urlPath.endsWith(".html")) {
    return false;
  }
  const accept = String(req.headers.accept || "");
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) {
    return false;
  }
  return true;
}

async function startServer() {
  const app = createApiApp();
  const PORT = resolveListenPort();

  if (process.env.NODE_ENV !== "production") {
    const vitePromise = createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    vitePromise.catch((err) => {
      console.error("Failed to initialize Vite dev server:", err);
      process.exit(1);
    });
    const indexHtmlPath = path.resolve(__dirname, "index.html");

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        if (isHtmlPageNavigationRequest(req)) {
          const rawTemplate = fs.readFileSync(indexHtmlPath, "utf-8");
          const origin = resolveOriginFromSeoRequest(req);
          const seo = await resolveRouteSeoMetadata(req, origin);
          const seoInjected = injectSeoMetadataIntoHtml(rawTemplate, seo);
          const transformed = await vite.transformIndexHtml(req.originalUrl, seoInjected);
          res
            .status(200)
            .set({
              "Content-Type": "text/html; charset=utf-8",
              "X-Robots-Tag": seo.robots,
            })
            .send(transformed);
          return;
        }
        return vite.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, "dist");
    const distIndexPath = path.resolve(distPath, "index.html");
    const cachedDistIndex = fs.existsSync(distIndexPath)
      ? fs.readFileSync(distIndexPath, "utf-8")
      : "";

    app.use(express.static(distPath, { index: false }));
    app.get("*", async (req, res) => {
      try {
        const template =
          cachedDistIndex || (fs.existsSync(distIndexPath) ? fs.readFileSync(distIndexPath, "utf-8") : "");
        if (!template) {
          return res.status(404).send("Not Found");
        }
        const origin = resolveOriginFromSeoRequest(req);
        const seo = await resolveRouteSeoMetadata(req, origin);
        const html = injectSeoMetadataIntoHtml(template, seo);
        return res
          .status(200)
          .set({
            "Content-Type": "text/html; charset=utf-8",
            "X-Robots-Tag": seo.robots,
          })
          .send(html);
      } catch (err) {
        console.error("Production SSR SEO render fallback:", err);
        return res.sendFile(distIndexPath);
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SweetMarket server is running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start SweetMarket server:", err);
  process.exit(1);
});

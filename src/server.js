import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./env.js";

loadEnv();

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const staticFiles = new Set([
  "index.html",
  "app.js",
  "styles.css",
  "assets/paul-ricard.png",
  "assets/rideapp-bike.png",
  "assets/rideapp-suit.png"
]);

function json(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store"
  });
  res.end(body);
}

async function bodyAsJson(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 12_000_000) throw new Error("Photo trop volumineuse.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function validateDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") throw new Error("Photo visiteur manquante.");
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("Format de photo invalide.");
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > 8_000_000) throw new Error("Photo trop volumineuse.");
  return dataUrl;
}

function fileAsDataUrl(filename) {
  const bytes = fs.readFileSync(path.join(publicDir, "assets", filename));
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

async function generatePortrait(visitorDataUrl, visitorFaceDataUrl) {
  if (!process.env.OPENROUTER_API_KEY) {
    const error = new Error("Ajoutez OPENROUTER_API_KEY dans le fichier .env puis redémarrez l’application.");
    error.status = 503;
    throw error;
  }
  const prompt = [
    "Use case: identity-preserve, photorealistic event portrait.",
    "Image 1 is a dedicated close-up identity reference. Match it with maximum fidelity: exact facial geometry, eyes, nose, mouth, jawline, skin tone, age, hairline, hairstyle, hair length, texture and color. Do not beautify, age, slim, widen or reinterpret this person.",
    "Image 2 is the full-body identity reference. Preserve the exact body type, apparent height, weight, shoulder width, torso proportions, waist, hips, limb proportions, posture and overall silhouette. Do not make the person more athletic, thinner, taller or more muscular.",
    "Images 1 and 2 depict the same person and are the highest-priority references. Change only their clothing, pose minimally as needed, and the environment.",
    "Image 3 is the RideApp racing suit reference. Dress the visitor naturally in this exact leather suit, preserving its colors, branding and protective panels.",
    "Image 4 is the motorcycle reference. Recreate this exact black RideApp Honda race motorcycle beside the visitor.",
    "Image 5 is the Paul Ricard circuit reference. Place them on the starting straight with the bridge and track markings recognizable.",
    "Create one coherent professional full-body motorsport photograph, 35mm lens, natural late-afternoon lighting, consistent shadows, reflections, perspective and depth of field.",
    "No collage, no panels, no inset image, no studio background, no pasted head, no duplicated person, no helmet, no extra limbs, no watermark, no caption or border."
  ].join("\n");
  const inputReferences = [
    validateDataUrl(visitorFaceDataUrl),
    validateDataUrl(visitorDataUrl),
    fileAsDataUrl("rideapp-suit.png"),
    fileAsDataUrl("rideapp-bike.png"),
    fileAsDataUrl("paul-ricard.png")
  ].map((url) => ({ type: "image_url", image_url: { url } }));
  const response = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://127.0.0.1:3100",
      "X-Title": "RideApp Photobooth"
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL || "bytedance-seed/seedream-4.5",
      prompt,
      input_references: inputReferences,
      resolution: "4K",
      aspect_ratio: "3:2",
      n: 1
    }),
    signal: AbortSignal.timeout(180_000)
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result?.error?.message || "OpenRouter a refusé la demande.");
    error.status = response.status;
    throw error;
  }
  const image = result?.data?.[0]?.b64_json;
  if (!image) throw new Error("OpenRouter n’a retourné aucune image.");
  return image;
}

function serveStatic(req, res) {
  const requested = req.url === "/" ? "index.html" : req.url.slice(1);
  if (!staticFiles.has(requested)) return false;
  const file = path.join(publicDir, requested);
  if (!fs.existsSync(file)) return false;
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png"
  };
  const body = fs.readFileSync(file);
  res.writeHead(200, {
    "Content-Type": types[path.extname(file)],
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' blob: data:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'"
  });
  res.end(body);
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && serveStatic(req, res)) return;
    if (req.method === "GET" && req.url === "/api/health") {
      return json(res, process.env.OPENROUTER_API_KEY ? 200 : 503, {
        ready: Boolean(process.env.OPENROUTER_API_KEY),
        provider: "openrouter",
        model: process.env.OPENROUTER_MODEL || "bytedance-seed/seedream-4.5"
      });
    }
    if (req.method === "POST" && req.url === "/api/generate-portrait") {
      const { visitor, visitorFace } = await bodyAsJson(req);
      return json(res, 200, { image: await generatePortrait(visitor, visitorFace) });
    }
    return json(res, 404, { error: "Ressource introuvable." });
  } catch (error) {
    console.error(`[${new Date().toISOString()}] Échec de génération (${error?.name || "Error"}).`);
    return json(res, error.status || 502, { error: error.message || "Échec du traitement." });
  }
});

const port = Number(process.env.PORT || 3100);
server.listen(port, "127.0.0.1", () => {
  console.log(`RideApp Photobooth disponible sur http://127.0.0.1:${port}`);
});

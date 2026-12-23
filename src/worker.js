// Recipe Box worker. The whole site sits behind one password, the
// SITE_PASSWORD secret. Signing in sets a cookie that lasts a year on that
// device; anyone signed in can browse and edit.
//   POST /login    form field "password" -> sets the cookie, redirects home
//   GET  /api/data -> { added: {id: recipe}, edits: {id: {fav, myNote, patch}} }
//   PUT  /api/item { coll: "added" | "edits", id, value }  (value null deletes)
//   GET  /api/import?url=... -> recipe fields read from a recipe page or video link
// Recipe changes live in Workers KV (binding KITCHEN), under one key "state".

import { importRecipe } from "./import.js";

const MAX_BYTES = 100_000;
const COOKIE = "rb_auth";
const YEAR = 60 * 60 * 24 * 365;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The cookie holds a hash of the password, so changing the password signs everyone out.
const token = (env) => sha256(`recipe-box:${env.SITE_PASSWORD}`);

function sameText(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
}

async function signedIn(request, env) {
  if (!env.SITE_PASSWORD) return false;
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)rb_auth=([a-f0-9]{64})/);
  return Boolean(m) && sameText(m[1], await token(env));
}

function loginPage(error = "", status = 200) {
  const msg = error ? `<p class="err">${error}</p>` : "";
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Recipe Box</title><meta property="og:title" content="Recipe Box"><meta property="og:image" content="/preview.jpg">
<style>
*{box-sizing:border-box;margin:0}
body{min-height:100vh;min-height:100dvh;display:grid;place-items:center;background:#000;color:#fff;font:16px/1.4 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}
form{width:100%;max-width:360px;display:grid;gap:14px}
h1{font-size:clamp(44px,12vw,64px);letter-spacing:-.04em;line-height:.98;margin-bottom:16px}h1 i{font-style:normal;color:#1a85c8}
input{height:54px;border:1px solid #333;border-radius:14px;background:#1c1d1f;color:#fff;font-size:17px;padding:0 16px;outline:none}
input:focus{border-color:#1a85c8}
button{height:54px;border:0;border-radius:14px;background:#1a85c8;color:#fff;font-weight:600;font-size:17px;cursor:pointer}
.err{color:#ff6b6b;font-size:15px}
</style></head><body>
<form method="post" action="/login">
<h1>Recipe<br><i>Box</i></h1>
<input name="password" type="password" placeholder="Password" aria-label="Password" autocomplete="current-password" autofocus required>
${msg}<button type="submit">Come on in</button>
</form></body></html>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function login(request, env) {
  if (!env.SITE_PASSWORD) return loginPage("The site password isn't set up yet.", 503);
  const form = await request.formData().catch(() => null);
  const given = String(form?.get("password") || "").trim();
  if (!sameText(given, env.SITE_PASSWORD)) return loginPage("That password didn't work.", 401);
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return new Response(null, {
    status: 303,
    headers: {
      location: "/",
      "set-cookie": `${COOKIE}=${await token(env)}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure}`,
    },
  });
}

const readState = async (env) =>
  (await env.KITCHEN.get("state", "json")) || { added: {}, edits: {} };

async function putItem(request, env) {
  const raw = await request.text();
  if (raw.length > MAX_BYTES) return json({ error: "too large" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "bad json" }, 400); }

  const { coll, id, value } = body || {};
  if (!["added", "edits"].includes(coll)) return json({ error: "bad collection" }, 400);
  if (typeof id !== "string" || !/^[a-z0-9-]{1,80}$/.test(id)) return json({ error: "bad id" }, 400);
  if (value !== null && (typeof value !== "object" || Array.isArray(value))) return json({ error: "bad value" }, 400);

  const state = await readState(env);
  state[coll] ||= {};
  if (value === null) delete state[coll][id];
  else state[coll][id] = value;
  await env.KITCHEN.put("state", JSON.stringify(state));
  return json(state);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    if (route === "POST /login") return login(request, env);
    // The share-link preview and home screen icon stay public so they show before sign-in.
    if (pathname === "/preview.jpg" || pathname === "/apple-touch-icon.png") return env.ASSETS.fetch(request);

    if (!(await signedIn(request, env))) {
      if (pathname.startsWith("/api/")) return json({ error: "sign in first" }, 401);
      return loginPage();
    }

    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (route === "GET /api/import") {
      try { return json(await importRecipe(new URL(request.url).searchParams.get("url"), { jinaKey: env.JINA_KEY })); }
      catch (e) { return json({ error: e.message || "Couldn't read that link" }, 400); }
    }
    if (!env.KITCHEN) return json({ error: "KV binding KITCHEN is not set up" }, 503);
    if (route === "GET /api/data") return json(await readState(env));
    if (route === "PUT /api/item") return putItem(request, env);
    return json({ error: "not found" }, 404);
  },
};

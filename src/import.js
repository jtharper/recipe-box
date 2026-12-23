// Turns a pasted link into a recipe: { title, cat, yield, time, ingredients, steps, note, kind }.
// Recipe sites: reads the schema.org Recipe data (JSON-LD) most of them publish.
// Videos: YouTube and TikTok give a title or caption through oEmbed; other
// pages fall back to their og:title and og:description.

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MAX_HTML = 3_000_000;
const VIDEO = /(^|\.)(facebook\.com|fb\.watch|tiktok\.com|youtube\.com|youtu\.be|instagram\.com|twitter\.com|x\.com)$/i;

// First match wins, so specific dishes come before general ones.
const CATS = [
  ["Crockpot", /crock ?pot|slow cooker/],
  ["Drinks", /cocktail|\bdrinks?\b|smoothie|lemonade|margarita|sangria|punch|mocktail|latte|martini/],
  ["Frozen Treats", /popsicle|ice cream|ice pop|frozen yogurt|sorbet/],
  ["Pickles", /pickle/],
  ["Soups", /\bsoup|chili\b|stew\b|chowder|bisque|broth bowl|gumbo/],
  ["Breakfast", /breakfast|pancake|waffle|french toast|omelet|frittata|egg bake|granola|overnight oats/],
  ["Desserts", /dessert|cookie|cake|brownie|\bpie\b|pudding|cheesecake|cobbler|fudge|cupcake|\bbars?\b|tart\b/],
  ["Breads", /bread|biscuit|\brolls?\b|focaccia|bagel|muffin|scone|pretzel/],
  ["Apps & Dips", /\bdip\b|appetizer|salsa|queso|guacamole|bites|wings|sliders|crostini|hummus|nachos/],
  ["Sauces", /sauce|dressing|marinade|gravy|aioli|pesto|seasoning|rub\b/],
  ["Seafood", /shrimp|salmon|fish|tuna|crab|scallop|halibut|\bcod\b|lobster|tilapia|seafood|sushi/],
  ["Pasta", /pasta|spaghetti|noodle|lasagna|mac and cheese|mac & cheese|penne|ziti|fettuccine|alfredo|ravioli|tortellini|gnocchi|orzo/],
  ["Chicken", /chicken|turkey/],
  ["Beef & Pork", /beef|pork|steak|sausage|\bham\b|bacon|meatball|burger|brisket|ribs?\b|carnitas|meatloaf/],
  ["Sides", /salad|potato|side dish|vegetable|veggies|beans|\bcorn\b|\brice\b|broccoli|asparagus|brussels/],
];
export const guessCat = (text) => (CATS.find(([, re]) => re.test(text.toLowerCase())) || [""])[0];

const decode = (s) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|quot|apos|#39|lt|gt|nbsp|rsquo|lsquo|ldquo|rdquo|frac12|frac14|frac34|deg);/g, (_, e) =>
      ({ amp: "&", quot: '"', apos: "'", "#39": "'", lt: "<", gt: ">", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", frac12: "½", frac14: "¼", frac34: "¾", deg: "°" })[e])
    .replace(/\s+/g, " ")
    .trim();

const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const typeIs = (o, t) => [].concat(o?.["@type"] || []).some((x) => String(x).toLowerCase() === t);

function findRecipe(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const n of node) { const r = findRecipe(n, depth + 1); if (r) return r; }
    return null;
  }
  if (typeIs(node, "recipe")) return node;
  return findRecipe(node["@graph"], depth + 1) || findRecipe(node.mainEntity, depth + 1);
}

function steps(ins) {
  const out = [];
  const walk = (x) => {
    if (!x) return;
    if (typeof x === "string") { decode(x).split(/\n+|(?<=\.)\s{2,}/).forEach((s) => s.trim() && out.push(s.trim())); return; }
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeIs(x, "howtosection")) return walk(x.itemListElement);
    if (x.text || x.name) out.push(decode(x.text || x.name));
    else if (x.itemListElement) walk(x.itemListElement);
  };
  walk(ins);
  return out.filter(Boolean).slice(0, 60);
}

// "PT1H10M" -> "1 hr 10 min"
function duration(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i.exec(String(iso || ""));
  if (!m) return "";
  const h = (+m[1] || 0) * 24 + (+m[2] || 0), min = +m[3] || 0;
  return [h && `${h} hr`, min && `${min} min`].filter(Boolean).join(" ");
}

function servings(y) {
  const v = [].concat(y || []).map(String).sort((a, b) => b.length - a.length)[0] || "";
  const s = decode(v);
  return /^\d+$/.test(s) ? `${s} servings` : cut(s, 60);
}

function meta(html, name) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  const m = tag?.match(/content=(?:"([^"]*)"|'([^']*)')/i);
  return m ? decode(m[1] ?? m[2]) : "";
}

function fromJsonLd(html) {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const r = findRecipe(data);
    if (!r) continue;
    return {
      title: cut(decode(r.name), 120),
      ingredients: [].concat(r.recipeIngredient || r.ingredients || []).map(decode).filter(Boolean).slice(0, 80),
      steps: steps(r.recipeInstructions),
      yield: servings(r.recipeYield),
      time: duration(r.totalTime) || duration(r.cookTime) || duration(r.prepTime),
      hint: [r.recipeCategory, r.recipeCuisine, r.keywords].flat().filter(Boolean).join(" "),
    };
  }
  return null;
}

async function get(url, accept = "text/html,application/xhtml+xml", extra = {}) {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept, "accept-language": "en-US,en;q=0.9", ...extra },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  const text = await res.text();
  // Bot-check pages load fine but hold no recipe.
  if (/<title>\s*(just a moment|attention required|access denied|are you a robot|security check)/i.test(text)) throw new Error(`${new URL(url).hostname} showed a bot check`);
  return { text: text.slice(0, MAX_HTML), finalUrl: res.url || url };
}

// Many recipe sites block requests that come from cloud servers. Try the site
// itself, then the Wayback Machine's copy, then a reader service, and use the
// first page that has recipe data (or else the first page that loaded at all).
// With a JINA_KEY secret the reader is tried second, since it loads pages in a
// real browser and its keyed limit is far higher than the shared free one.
async function loadPage(url, jinaKey) {
  const jina = () => get(`https://r.jina.ai/${url}`, "text/html", { "x-return-format": "html", ...(jinaKey ? { authorization: `Bearer ${jinaKey}` } : {}) });
  const archive = () => get(`https://web.archive.org/web/2id_/${url}`);
  const tries = jinaKey ? [() => get(url), jina, archive] : [() => get(url), archive, jina];
  const reasons = [];
  let fallback = null;
  for (const t of tries) {
    try {
      const page = await t();
      if (fromJsonLd(page.text)) return { ...page, reasons };
      fallback ||= page;
    } catch (e) { reasons.push(e.message); }
  }
  return fallback ? { ...fallback, finalUrl: url, reasons } : { text: "", finalUrl: url, reasons };
}

// Titles that only name the site or its login wall, not the video.
const GENERIC = /^(facebook|instagram|x|twitter|tiktok|youtube|log ?in|log into facebook|login|sign up|error|watch|reels?|video|page not found)\b.{0,25}$/i;
const useful = (t) => (t && !GENERIC.test(t.trim()) ? t.trim() : "");

async function oembed(url, host) {
  try {
    if (/youtu/.test(host)) return decode(JSON.parse((await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, "application/json")).text).title);
    if (/tiktok/.test(host)) return decode(JSON.parse((await get(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, "application/json")).text).title);
    if (/^(x|twitter)\.com$/.test(host)) {
      // The post's text is the <p> in the embed HTML.
      const j = JSON.parse((await get(`https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(url)}`, "application/json")).text);
      return decode((j.html || "").match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1]).replace(/\s*pic\.twitter\.com\/\S+/g, "").replace(/\s*https?:\/\/t\.co\/\S+/g, "");
    }
  } catch { /* fall through */ }
  return null;
}

// Facebook and Instagram hide posts from servers; Jina's browser sometimes still gets the caption.
async function readerCaption(url, jinaKey) {
  if (!jinaKey) return null;
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { accept: "text/plain", "x-return-format": "text", "x-retain-images": "none", authorization: `Bearer ${jinaKey}` } });
    if (!res.ok) return null;
    const text = (await res.text()).slice(0, 100_000);
    const title = decode((text.match(/^Title:\s*(.*)$/m) || [])[1]).replace(/\s*\|\s*(facebook|instagram).*$/i, "").replace(/^[^:]{0,40} on (instagram|facebook):\s*/i, "").replace(/^"|"$/g, "");
    return useful(title);
  } catch { return null; }
}

// A video caption is often the whole recipe; keep it as the note and use its first line as the title.
function captionTitle(caption) {
  const first = caption.split(/[.!?\n#|]| - /)[0].trim();
  return cut(first || caption, 80);
}

export async function importRecipe(raw, { jinaKey } = {}) {
  let url;
  try { url = new URL(String(raw || "").trim()); } catch { throw new Error("That doesn't look like a link"); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("That doesn't look like a link");
  const host = url.hostname.replace(/^www\.|^m\./, "");
  const isVideo = VIDEO.test(host);

  // Video sites rarely share their pages; oEmbed below covers YouTube and TikTok.
  const { text: html, finalUrl, reasons } = isVideo
    ? await get(url.href).catch((e) => ({ text: "", finalUrl: url.href, reasons: [e.message] }))
    : await loadPage(url.href, jinaKey);

  const ld = html ? fromJsonLd(html) : null;
  const ogTitle = meta(html, "og:title") || decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  const ogDesc = meta(html, "og:description") || meta(html, "description");
  const caption = isVideo
    ? useful(await oembed(finalUrl, host)) || useful(ogDesc) || useful(ogTitle) || (/facebook|fb\.watch|instagram/.test(host) ? await readerCaption(url.href, jinaKey) : "") || ""
    : "";

  const out = {
    url: url.href,
    kind: isVideo ? "video" : "web",
    title: ld?.title || (isVideo ? (caption ? captionTitle(caption) : "") : cut(ogTitle.replace(/\s+[|–—-]\s+[^|–—-]+$/, ""), 120)),
    ingredients: ld?.ingredients || [],
    steps: ld?.steps || [],
    yield: ld?.yield || "",
    time: ld?.time || "",
    note: !ld && caption ? cut(caption, 600) : "",
  };
  out.cat = guessCat(`${out.title} ${ld?.hint || ""} ${out.note}`);
  out.found = Boolean(ld) ? "recipe" : out.title ? "title" : "none";
  if (out.found === "none") out.reason = (reasons || []).join("; ");
  return out;
}


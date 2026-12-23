# Recipe Box

A password-protected recipe website with about 100 sample recipes: recipe cards, full website recipes, and saved cooking videos. Visitors can search, filter by category, check off ingredients and steps, mark favorites, keep notes, and add new recipes.

It's a static site (`public/`) plus a small Cloudflare Worker (`src/worker.js`) that serves `/api/*`. The API stores favorites, notes and newly added recipes in Cloudflare Workers KV.

## Project layout

| Path | What it is |
| --- | --- |
| `public/index.html` | The whole site: landing page, recipe browser, recipe view, add/edit form |
| `public/recipes.json` | The built-in recipes |
| `public/card-*.svg` | Illustrated recipe cards |
| `src/worker.js` | `GET /api/data`, `GET /api/auth`, `PUT /api/item` |
| `wrangler.jsonc` | Worker config: static assets, KV binding |
| `tools/` | Source list and script that rebuild `recipes.json` |

## Deploy on Cloudflare Workers

1. In Cloudflare, **Workers & Pages → Create → Import a repository**, pick this repo, create a KV namespace, put its ID in `wrangler.jsonc`, keep the default build settings, and deploy. The config serves `public/` behind the site password, runs the recipe API at `/api/*`, and binds the `recipe-box` KV namespace as `KITCHEN`.
2. In the worker's **Settings → Variables and Secrets**, add a **Secret** named `SITE_PASSWORD`. That's the password for the whole site.
3. Redeploy once so the secret is picked up.

Every page asks for the password first. Once someone signs in, that device stays signed in for a year and can browse, add and edit. Changing the password signs everyone out. If `SITE_PASSWORD` isn't set, nobody can get in. If KV is missing, the site still works and saves to the visitor's browser only.

## Adding a recipe from a link

In **+ Add**, paste a link. The worker (`src/import.js`) reads the page and fills in the form. Most recipe sites publish structured recipe data, so you get the title, ingredients, steps, servings, time and a guessed category. For YouTube and TikTok it uses the video's caption, and for other pages it uses the page title. Check the form, then save.

Some sites (Food Network, for one) block requests from Cloudflare. For those, the worker falls back to the [Jina reader](https://jina.ai/reader). Add a free Jina API key as a secret named `JINA_KEY` so those requests aren't rate limited.

## Updating the site

- **Small changes:** edit `public/index.html` or `public/recipes.json` and open a pull request. Cloudflare builds a preview for every PR, and merging to `main` deploys to the live site.
- **Rebuilding the recipe list:** edit `tools/list.txt` (`Title|Category|url1,url2`; a `>key` after a URL pulls ingredients and steps from `tools/fetched*.json`), then run `python3 tools/build.py`.
- **Recipes added on the site** are stored in KV, not in this repo, so code deploys never touch them.

## Local testing

```sh
echo 'SITE_PASSWORD=test' > .dev.vars
npx wrangler dev
```

## Themes

The site ships with five color themes: `blue` (default), `midnight`, `tomato`, `garden` and `slate`. To preview one, add `?theme=name` to any URL, like `/?theme=garden`. To change the default, edit `DEFAULT_THEME` in the `<script>` inside `<head>` of `public/index.html`. The theme colors are the `:root[data-skin=...]` blocks near the top of the stylesheet.

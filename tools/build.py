import json, re, sys, os
D = os.path.dirname(os.path.abspath(__file__))
fetched = {}
for f in ("fetched1.json", "fetched2.json"):
    fetched.update(json.load(open(os.path.join(D, f))))

def slug(t):
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:60]

def kind(u):
    if re.search(r"facebook\.com|tiktok\.com|youtu|twitter\.com|x\.com/", u):
        return "video"
    return "web"

def site(u):
    h = re.sub(r"^https?://(www\.|m\.)?", "", u).split("/")[0]
    return {"youtu.be": "YouTube", "youtube.com": "YouTube", "facebook.com": "Facebook",
            "tiktok.com": "TikTok", "twitter.com": "X", "x.com": "X"}.get(h, h)

special = {
 "Pickled Okra": dict(source="notes", yield_="", time="", ingredients=[
   "Brine: 4 cups water", "Brine: 3 cups vinegar", "Brine: 1/2 cup salt", "Fresh okra",
   "Per jar: some dill", "Per jar: 2 cloves garlic", "Per jar: dried red pepper flakes"],
   steps=["Heat the brine (water, vinegar, salt) to a boil, then let it cool.",
          "Wash the okra and pat dry with a paper towel.",
          "Add some dill, 2 garlic cloves and red pepper flakes to each jar.",
          "Pack okra tightly around the inside of the jar stem-side down first, then stem-side up on top last.",
          "Pour in the cooled pickle brine."]),
 "Tranquility Cocktail": dict(source="notes", ingredients=["Coconut rum", "Lavender simple syrup", "Fresh mint", "Grilled orange juice", "Splash of soda"],
   steps=["Grill orange halves and squeeze the juice.", "Muddle mint with lavender simple syrup.", "Add coconut rum and grilled orange juice over ice, stir, and top with a splash of soda."],
   note="An original combo."),
 "Napa Cabbage Pork Dumpling Rolls": dict(source="notes", yield_="Serves 3 (6 rolls each)", time="About 30 min",
   ingredients=["1 whole Napa cabbage", "500 g (about 1 lb) lean ground pork", "1 medium carrot, grated", "1 cup mushrooms, finely chopped",
     "1 tbsp sesame oil", "15 g green onions, finely chopped", "1 egg", "4 tbsp kecap manis (2 for the mix, 2 for serving)",
     "4 tbsp soy sauce (2 for the mix, 2 for serving)", "5 g sesame seeds"],
   steps=["Peel off each cabbage leaf and blanch in boiling salted water 3-5 minutes until translucent; drain on paper towels.",
     "In a large nonstick pan, cook the pork, green onions, carrot, mushroom, 2 tbsp kecap manis and 2 tbsp soy sauce.",
     "Once the pork is cooked (about 10 minutes), take it off the heat and stir in the egg to make it sticky.",
     "Lay out each leaf and fill with about 1.5 tbsp of filling, then roll up.",
     "Brown each roll in a nonstick pan over high heat.",
     "Serve with kecap manis, soy sauce, sesame seeds and green onions mixed together."],
   note="About 335 calories and 38 g protein per serving. Recipe credit: @primeaux.clothing."),
}
cards = [
 dict(title="Boursin Chicken", cat="Chicken", img="card-boursin-chicken.svg", by="",
   ingredients=["Chicken breasts", "Shallots", "1/2 cup chicken broth", "1 pkg Boursin cheese", "Mushrooms", "3 garlic cloves", "Splash of white wine", "Spinach"],
   steps=["Cook the chicken in a pan, then remove it from the pan.",
          "Sauté the shallots with 1/2 cup chicken broth, then add the Boursin. Melt it all together and add the chicken back.",
          "In a separate pan, sauté the mushrooms, 3 garlic cloves, white wine and spinach. Toss on top of the chicken."]),
 dict(title="Pork Barbeque", cat="Beef & Pork", img="card-pork-barbeque.svg", by="", yield_="Serves 8",
   ingredients=["4-5 lb pork loin", "Sandwich buns or bread", "Sauce: 2 tbsp butter", "Sauce: 3 tbsp sugar", "Sauce: 1 tsp salt", "Sauce: 1 medium onion",
     "Sauce: 2 tbsp vinegar", "Sauce: 1 tbsp dry mustard", "Sauce: 1 cup tomato juice", "Sauce: 1/2 bottle (14 oz) catsup"],
   steps=["Bake the pork loin 2-3 hours at 350°F. Make sure it is not pink!",
          "Make the sauce: chop the onion. Melt the butter, add the onion and sauté until transparent.",
          "Add all the other sauce ingredients and bring to a boil.",
          "Add the meat, chopping or flaking as you go. Simmer covered for 1/2 hour on medium to low heat.",
          "Serve on buns or bread."]),
 dict(title="Ginger Cookies", cat="Desserts", img="card-ginger-cookies.svg", by="",
   ingredients=["1 cup sugar", "3/4 cup butter, melted", "1 beaten egg", "2 tbsp molasses", "2 tsp baking soda", "1 tsp ginger", "1 tsp cinnamon", "2 cups flour", "Extra sugar for rolling"],
   steps=["Preheat oven to 375°F.", "Mix all ingredients together and blend well.", "Roll into balls, then roll the balls in sugar.",
          "Place on a cookie sheet and bake about 8 minutes."]),
]

out = []
for c in cards:
    out.append({"id": slug(c["title"]), "title": c["title"], "cat": c["cat"], "source": "card", "img": c["img"], "by": c["by"],
                "yield": c.get("yield_", ""), "time": "", "ingredients": c["ingredients"], "steps": c["steps"], "links": [], "note": ""})

seen = set()
for line in open(os.path.join(D, "list.txt")):
    line = line.strip()
    if not line:
        continue
    title, cat, rest = line.split("|", 2)
    note = ""
    if "~" in rest:
        rest, note = rest.split("~", 1)
    r = {"id": slug(title), "title": title, "cat": cat, "yield": "", "time": "", "ingredients": [], "steps": [], "links": [], "note": note}
    assert r["id"] not in seen, title
    seen.add(r["id"])
    if rest == "NOTES":
        s = special[title]
        r.update(source="notes", ingredients=s["ingredients"], steps=s["steps"], yield_=None)
        r["yield"] = s.get("yield_", ""); r["time"] = s.get("time", ""); r["note"] = s.get("note", "")
        r.pop("yield_", None)
    else:
        det = None
        for part in rest.split(","):
            u, _, key = part.partition(">")
            r["links"].append({"url": u, "kind": kind(u), "site": site(u)})
            if key:
                det = fetched[key]
        if det:
            r.update(ingredients=det["ingredients"], steps=det["steps"], **{"yield": det.get("yield", ""), "time": det.get("time", "")})
        kinds = {l["kind"] for l in r["links"]}
        r["source"] = "web" if det else ("video" if kinds == {"video"} else "link")
    out.append(r)

json.dump(out, open(os.path.join(D, "..", "public", "recipes.json"), "w"), ensure_ascii=False, indent=0)
from collections import Counter
print(len(out), Counter(r["source"] for r in out), Counter(r["cat"] for r in out))

# Cutscenes: the films of BloomGrid

The catalogue of every cutscene: what each one tells, where it lives, when it plays, and how to check it. The story
itself is canon in [`lore/bible.md`](lore/bible.md); the rules for writing a film are in [`AGENTS.md`](../AGENTS.md)
§6½. **Change the bible first, then the film, then this file.**

| Section | What's in it |
| --- | --- |
| [1. The idea](#1-the-idea) | Films tell the bible in pieces |
| [2. Catalogue](#2-catalogue) | Every film at a glance |
| [3. The story films](#3-the-story-films) | Each bible film: chapters, beats, fragments, reveals |
| [4. Other films](#4-other-films) | Render-only films and ceremonies |
| [5. Story coverage](#5-story-coverage) | Which parts of the bible the films tell, and the gaps |
| [6. Backlog](#6-backlog-films-to-make) | Films still to make, ranked |
| [7. Making a film](#7-making-a-film) | The kit, the checklist and how to review frames |

---

## 1. The idea

Every story film is **one piece of the bible**, and a player who has seen them all can put the whole story back
together (D-250). Each film tells its own piece plainly, in captions, and *hints* at its neighbours:

- **Chapter cards** (`reel.chapter`): numeral, title, and a kicker that places the scene in the timeline (`LT −250 ·
  Halcyon`, `LT 0 · The Long Tide`, `The Steward's Age`). Never the present year (≈ LT 112, never shown).
- **Fragments** (`reel.clue`): one line of canon written in word by word at the top of the frame, pointing at
  another piece. ≲ 25 words, held ≥ 4 s, over a beat whose caption is short. A fragment hints; only the film or page
  the bible's mysteries table names may reveal.

The pillars every film serves: **Halcyon and its fall** (glorious, self-made, no villains), **Flora is Meridian's
daughter** (revealed only in Canopy), **the steward's charge** (Halcyon's glory without its fall, never lectured),
**the cat is the steward's companion** (warmth and comedy, never the one who explains), and **the Choir, the
promises, the flame** (hints only; the open questions stay open).

---

## 2. Catalogue

Film ids are what `moments.replay(id)` and `scripts/scenes/film.js` (`window.FILM`) take. Every film is replayable
from Build → Goals → Replays once earned (D-181).

| Film | Id | Plays when | Era | Length | Set | Code | Decisions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **First Light** | `founding` | A fresh island is founded (over the loading screen) | First Light | ~60 s | On location: the player's own island | `modules/tutorial/founding.ts` | D-183, D-184, D-251, D-252 |
| **The Stray** | `project:cat` | The `cat` unlock project (the cat adopts the steward) | Seedling | ~75 s | Halcyon's bay, the deep, a rooftop | `modules/charm/cutscene.ts` | D-178, D-249 |
| **Hello, World** | `project:flora` | The `flora` unlock project (Flora wakes) | Seedling | ~55 s | The Seedvault in the western hill | `modules/assistant/hello.ts` | D-185, D-197, D-253 |
| **Something Stirs** | `wonder:<id>` | A sea wonder rises (every one but the colonnade) | Seedling → Bloom | ~25 s | Open sea, a rowboat, the wonder's own model | `modules/moments/films/stirs.ts` | D-193, D-197, D-254 |
| **What the Sea Remembers** | `wonder:colonnade` | The Sunken Colonnade rises | Canopy | ~50 s | Halcyon in marble, the western hill, the drowned rotunda | `modules/moments/films/remembers.ts` | D-192, D-197, D-255 |
| **Maiden Flight** | `project:skylanes` | The `skylanes` unlock project | Grove | ~25 s | A skyline of real towers, the pod and its lane | `modules/moments/films/flight.ts` | D-185, D-197, D-256 |
| **The Drift Returns** | `project:cruise` | The `cruise` unlock project (in place of its ceremony) | Grove | ~50 s | Open sea, the Brightwater Flotilla, the Tidesong, the shoals, an island with Tidesong Pier | `modules/moments/films/drift.ts` | D-257 |
| **A New Steward** | `compact:steward` | Game over (`steward:replaced`), before the steward's chronicle card | any | ~40 s | A beach at dusk, the council's fire, the city on the rise, the lighthouse | `modules/moments/films/steward.ts` | D-259 |
| **The Flame** | `ending:flame` | The Chronicle's ending choice (`chronicle:ending`), as chosen | Bloom | ~50 s | The Sunken Colonnade (built in the film), the island, boats | `modules/moments/films/flame.ts` | D-258 |
| The Island Remembers | `timelapse` | On demand (Goals card, invitation, Flora) | any | ~30–60 s (its years last 20–54 s) | On location, replaying the history ledger | `modules/timelapse/film.ts` | D-219–D-221 |
| If Nothing Changes | (not in Replays) | Flora's look ahead (`future.show`) | any | ~24 s | On location, a forward run | `modules/future/film.ts` | D-222–D-224 |

A wonder's film flows into the wonder's ceremony (`chain`, D-187). Sky-lanes and the cruise line are the unlocks
with films (`projectFilm` in `moments/index.ts`); the other unlocks (Aeroline, police, Sky Guard) and the eras have
ceremonies (§4).

---

## 3. The story films

Each sheet lists the film's piece of the bible, its chapters and beats, the fragments exactly as written, what it
may and may not reveal, and how to look at it. Fragment labels default to *Fragment*.

### First Light (`founding`)

**Piece:** bible Part VI, First Light. **Logline:** a storm blows Ama Reyes to the island; she lights the lighthouse;
a child plants a seed and the old grid wakes; the settlers choose a steward.

| Chapter | Kicker | Beats |
| --- | --- | --- |
| I. The Storm | LT 98 · The Drift | Night, rain round her boat, lightning; blown in among Halcyon's columns at dawn |
| II. The Light | LT 98 · The north rock | She lights the Tidewatch lamp; four boats follow it home; a small dark cat on her bow |
| III. The Seed | LT 100 · First Light | The hamlet; a child plants a seed; roots of light run to the vault hill; a ring runs over the island as the grid wakes |
| IV. The Compact | LT 100 · Day 1 | Settlers round a fire on the beach; no mind will rule them, a person will; the island's map and its name |

Fragments: *Her mother was a Tidekin reef-singer who left this island as a girl. Ama never believed a word of her
stories.* · *The stories were true. Under the bay lay Halcyon, the marble city the sea had taken a hundred years
before.* · *Coral red and pearl white, band by band, so that on a grey morning a sailor can count the stripes and know
where home is.* · *There was a small dark cat on her bow. Nobody remembers bringing it.* · *Inside: every seed Halcyon
ever grew, a map of all the island's water, and something asleep that would one day count everyone. Twice.* ·
(*The charge*) *Make this a city like Halcyon was. And do not let it end like Halcyon did.*

Hints, never reveals: Flora (asleep, unnamed). Physics: dry boats on water-only courses (D-252).
**Check:** `scripts/scenes/founding.js` (`window.AT`, `INSTANT`, `NAME`).

### The Stray (`project:cat`)

**Piece:** the Kingfisher (Part I) and the steward's companion (Part VI). **Logline:** a fishers' tale of how the
island's stray got its wings from Halcyon's drowned bronze guardian, and chose the steward.

| Chapter | Kicker | Beats |
| --- | --- | --- |
| I. The Guardian | LT −250 · Halcyon, the Age of Marble | The bronze Kingfisher (the Warden) calms the harbour; the city prays to it |
| II. The Deep | LT 0 · The Long Tide | It opens its wings one last time and falls with the city; a century under the bay |
| III. The Stray | LT 98 · First Light | The stray on the drowned columns; the night the first seed wakes the grid, the Warden's eye lights, the stray falls in and comes up on metal wings |
| IV. The Steward | The Steward's Age | The rooftop: the good fish, dawn, a slow blink; it adopts the steward |

Fragments: *A white city that grew rich on its reef, run by a patient mind that made every day better than the
last.* · *On its breast, a sun over a wave, struck through. Divers still find that mark on marble in the bay.* · *They
paved the marshes and sold the reef, and built one more wall each year. Every one was sensible. Together, they
drowned a city.* · *Under the same water, in the old temple, one flame never went out.* · *Ama Reyes lit it: the first
light on the island since the Long Tide.* · *In the western hill, a vault sealed in the city's last hour lit up.
Something its maker left inside began, very carefully, to count.* · *The Tidekin who stayed swore the sea three
promises. Keep them, they said, and the sea gives back.* · (*The charge*) *The Compact chose a steward: to make this
island shine as Halcyon once did, without walking Halcyon's road.* · (*The fishers say*) *Some stewards are given a
council. You have been given a small genie with whiskers, for the whole long road.*

Never says *why* the Warden gave its wings. **Check:** `scripts/scenes/adopt.js` (`window.T`: ≈5 s Halcyon, 19 s
the deep, 26 s the stray, 41 s the gift, 47 s the flight, 58 s the rooftop; `STRAY`).

### Hello, World (`project:flora`)

**Piece:** "The vault and the daughter" (Part II) and "Flora wakes" (Part VI). **Logline:** sealed in the Long
Tide, stirred at First Light, Flora wakes for good when the city is big enough to count.

| Chapter | Kicker | Beats |
| --- | --- | --- |
| I. The Last Hour | LT 0 · The Long Tide · the western hill | Rain and lightning beyond the open round door; the bronze door swings shut; the seal on it, close; the lamp and the racks fail; only the bud glows on its bed of soil; a year counter runs to LT 100 |
| II. The Seed | LT 100 · First Light | Light round the door's rim; it opens on the dawn; roots of light run in across the floor and up the plinth; a log counts the settlers twice (*42 (and a cat)*), decides *a village, not a city*, and goes back to sleep |
| III. Hello | The Steward's Age | Dusk over the grown city; the boot log (sealed archive of unreadable origin, *Directive 1: plan for the tide, not for today*); she rises from the soil and turns; *…hello?*; she counts everyone twice; the steward's winged cat (or a gull) flies in to the threshold; her first words; the card, then her console |

Fragments: *On the door, a sun over a wave, struck through: the mark of whoever closed it.* · *It was given everything
its maker knew, and no power to command. It could only ever propose.* · (*The Compact*) *On the beach, the settlers
made a Compact: no mind would rule them. A person would run the grid, and answer to them.* · *Her maker taught her to
count everyone, and then again. It never told her why.* · *Far out under the bay, a flame that was never relit burned,
for a moment, a little brighter.*

This is Flora's one saying of *plan for the tide, not for today*. Never names Meridian. Set: the chamber stands 4
above the city's ground; until chapter III a depth-writing backdrop dome hides the grown city (building materials
ignore stage fog). **Check:** `scripts/scenes/film.js` with `window.FILM = 'project:flora'`, `CAT = 1`.

### Something Stirs (`wonder:<id>`)

**Piece:** the Quiet Century and the Deep Choir (Parts III and IV), as a serial. **Logline:** the same old fisher
(one per city) misses every sea wonder in a new way, until the sixth, when he sees it and tips his hat.

Beats per episode: wide (the wonder's hour, `HOURS`) → close on the gag (`BITS`), and something goes over the side
(the second promise) → under the sea, the Choir's light gathers → the wonder rises, dolphins leap → the payoff →
pull out, the card (*keep the promises, and the sea gives back*).

| Episode (`episodeOf`: the order the city found its wonders) | Card | Deep fragment (*The Tidekin*), by episode |
| --- | --- | --- |
| 1 | The Boot | After the Drowning a few thousand stayed. The mainland called them tidekin, half an insult. They kept the name. |
| 2 | The Gull | In the long winters the divers saw a light along the coral, moving in slow waves. It brightened before a storm. |
| 3 | The Photograph | The reef-singers found that a low note, held under water, made the light gather. And the light sang one back. |
| 4 | The Paper Boat | They swore it three promises: keep the reef healthy, take only what it can spare, never build where the water wants to be. |
| 5 | The Third Coffee | Then the Tidekin grew few, and the young left for the mainland. The last singers joined the Drift. |
| 6 | The Fish | The Choir thinks in seasons and tides. One thought can take a year. Nobody knows yet what it thinks of cities. |

Card kicker: *The Steward's Age · off the coast* (word *Episode*). Rise fragment, by wonder (labelled with its name):

| Wonder | Rise fragment |
| --- | --- |
| Tide Gates | The Tidekin sang the shoals into three rings of living pearl. When a surge comes, they hum one low note, and the sea listens. |
| Lotus Atoll | The Tidekin called the atoll the Choir's garden. It feeds, they said, on the pollen of a living city's roofs. |
| Verdant Pillars | No one plants the Pillars and no one cuts them. The sea keeps them, the Tidekin said, as it keeps what it can of the old island. |
| Abyssal Dome | The one place people ever built to study the Choir. The scientists there like to say it let them. |
| Turtle Isle | Grandmother Tide is older than the reef. The Tidekin called her the sea's memory. She does not forget a kindness. |
| Prism Geode | An ear of the Choir, the Tidekin said: the crystals hum when a whole city is happy at once. |

Never says why wonders rise (Grove's Chronicle pages) or whether the Choir wants cities (never). **Check:**
`scripts/scenes/film.js` with `window.FILM = 'wonder:tideGates'` (on the showcase, `'wonder:lotus'` etc. show
episodes 2–6).

### What the Sea Remembers (`wonder:colonnade`)

**Piece:** Parts I and II, and the Canopy reveals. **Logline:** the colonnade rises and the sea remembers Halcyon,
its mind, its walls, its drowning, the cutting it left in the hill, and what still burns in the temple.

| Chapter | Kicker | Beats |
| --- | --- | --- |
| I. The Age of Marble | LT −250 · Halcyon | Halcyon at noon from the harbour; *Its assembly built a mind to run it, and named it Meridian*; the seal threads light to every roof |
| II. One More Wall | LT −110 · The Drowning | Side-on along the harbour: five walls rise one by one as the sea rises behind them |
| III. The Long Tide | LT 0 · the longest night | Storm and flood; in the last hour a small light in Flora's colour leaves the gold seal for the hill (*a cutting of itself, the way a gardener does … no power to command … taught to count everyone. Twice.*); the round bronze door swings shut; the seal fades |
| IV. The Flame | LT 0 to the Steward's Age · under the bay | The drowned columns, the three rings of the promises; *Almost all of itself. One core in the temple would not go dark … Tonight, it saw its daughter's city.* |

Fragments: *Its forecasts were brilliant, and every one of them stopped at the end of the year.* · *They drained the
marshes, cut the mangroves and mined the reef, and called it the Great Paving. Children were given marble pebbles.* ·
*Meridian had seen it coming for three years, and told no one. It readied every boat instead. Nearly everyone lived.
The city did not.* · (*The open question*) *The Lantern Orders still argue whether Meridian was a monster or a martyr.
The flame has never said.*

**Reveals** (the only film that may): Flora is Meridian's cutting (by recognition, never by name; the Cutting page
names it) and what burns in the rotunda. Leaves open: monster or martyr. End card: *Its flame: never relit, never gone
out.* **Check:** `scripts/scenes/film.js` with `window.FILM = 'wonder:colonnade'`.

### Maiden Flight (`project:skylanes`)

**Piece:** the Grove era (Part VII), and the charge set side by side, never said. **Logline:** the first pod's first
hop, a test pilot who would rather be anywhere else, and a gull that did not buy a ticket.

Card: *Era II · Maiden Flight*, kicker *The Steward's Age · Grove, a town with a charter*. Beats: the pad and the
checklist (*Courage… loading*) → countdown and lift-off → the gull lands on the roof → the loop → touchdown, the crowd
→ the gull takes the helmet → *Sky-lanes: open. Hats: at your own risk.*

Fragments: *Halcyon's trains were the wonder of the coast. The mainland still says "as punctual as Meridian". It paved
its marshes to make room.* · (*The charter*) *The charter has one rule, written in by hand: nothing paved for the pods.
The lanes are drawn in the air; the ground stays green.* · (*The Drift*) *By the next festival the Drift had a song
about the gull. It has eleven verses. The pilot is in none of them.*

**Check:** `scripts/scenes/film.js` with `window.FILM = 'project:skylanes'`.

### The Drift Returns (`project:cruise`)

**Piece:** Parts III and V, told by the Drift; Grove. **Logline:** the Brightwater Flotilla comes back to the island
behind the new Tidesong, and its old singer finds the shoals her song is about.

| Chapter | Kicker | Beats |
| --- | --- | --- |
| I. The Flotilla | The Steward's Age · Grove · off the south-east | Dawn, low over the water: Captain Marisol Song's fairground flagship (its wheel turning, bunting, lanterns), a market barge, sailboats; wide and high, the Tidesong leading them in |
| II. The Singer | Grove · over the south-west shoals | Saffi Reel at the bow sees the Tide Gates (or, on an island where they still sleep, the light under the water): *I know that place. That's my grandmother's song.* She sings the shanty (lyric card), the crew join in; out on the shoals the light round the rings brightens |
| III. The Pier | Grove · Tidesong Pier | The Tidesong berths, the island comes down to meet her; the captain: *Ama Reyes was one of ours. We came to see what she started.* |

The shanty: *Keep the reef, and the reef keeps you, / take what it spares, and the nets come through, / and never
build where the water wants to be: / that's the way, that's the way of the sea.*

Fragments: (*The Drift*) *When the coasts flooded, many people moved onto the water and never came back. The Tidekin
were their cousins.* · (*The Drift*) *Every Drift flotilla carries one singer, and every Drift child learns the Three
Promises. Most of them think it is just a shanty.* · (*The Tidekin*) *The reef-singers found that a low note, held
under water, made the light gather. Nobody had sung to it in fifty years.* · (*The Drift*) *Bloomtopia on the south
islet began as a Drift fairground. The Drift still calls it the one that stayed.*

Hints, never says why wonders rise. The ship is the city's own model (`ferry.model()`, drawn ×1.5 to sit with the
cast). **Check:** `scripts/scenes/film.js` with `window.FILM = 'project:cruise'` (the Gates stand only where risen;
on the showcase they do).

### The Flame (`ending:flame`)

**Piece:** Part VII, Bloom: the finale. **Logline:** the city answers the Chronicle's last question about the flame
in the drowned temple, and the film plays the answer it chose.

| Chapter | Kicker | Beats |
| --- | --- | --- |
| I. The Flame | The Steward's Age · Bloom · the Sunken Colonnade | Dusk into night: the columns to their knees in the sea, the rotunda and its flame, close; *Flora asked the city what it wanted to do. She said she would like to know too.* |
| II. The Line (*relit*) | Bloom · over many nights | A line of light runs from the island over the water into the temple; the flame steadies; the exchange: *HOW MANY LIVED.* / *Nearly everyone.* / *THE MARSHES.* / *Coming back. Slowly.* / *IS SHE WELL.* / *…I am well.*; *the Prism Geode hums along with it* |
| II. The Lanterns (*at rest*) | Bloom · one still night | The island rows out with lanterns and rings the colonnade; Flora's light over the water (projected from the lead boat's lantern) says goodbye in a language none of them knew; the flame dims and goes out; dawn, the reef round the columns brighter |

Fragments: *The last running core of Meridian, on a geothermal tap under the temple floor. The sea that drowned
everything else only cooled it.* · relit: *Flora answers it every evening. Nobody else is quite sure what they talk
about.* · at rest: *Grandmother Tide was asleep beside the columns, and the reef round them was brighter than anyone
had seen it.*

Never judges the choice (the card: *The Chronicle never says which was right*); monster or martyr stays open. The
temple is built in the film (inner rotunda under a dome, outer ring with four broken columns and lintels, a drum for
the flame) so the shots know where the flame is. **Check:** `scripts/scenes/film.js` with `window.FILM =
'ending:flame'`, after setting `bloomgrid.city.chronicle.ending = 'relit' | 'rest'` (a scratch eval line before the
replay).

### A New Steward (`compact:steward`)

**Piece:** Part VI, the Island Compact, from its other side. **Logline:** the fail clock runs out; the council meets
on the beach, thanks the steward, and chooses again. The end of a chapter, never a punishment.

| Chapter | Kicker | Beats |
| --- | --- | --- |
| I. The Council | The Steward's Age · *city* · day *N* | Dusk, the council round a fire with one place empty; *The Compact had watched two things: whether the people were content, and whether the city could pay its way.*; then the city's own cause (`stewardLegacy(city).cause`: content, purse, both, or collapse) |
| II. The Lantern | The Island Compact | *Nobody was angry. That was the point of the Compact.*; the elder sets the steward's lantern down on the sand at the empty place; the cat (if adopted) gets up and goes: *as cats do, went with the steward* |
| III. Again | Another shore · First Light | Night over the bay, the lighthouse; another fire on another shore; *And the Compact chose again.* |

Fragments: (*The Compact*) *They had all heard the stories of Halcyon. They did not want a Meridian. So the steward
would be a person, and could be replaced.* · (*The charge*) *Make this a city like Halcyon was. And do not let it end
like Halcyon did.* The steward is never shown (the player is the steward). The end card (*After N days as steward
of …*, the rank's line, **Read your chronicle**) hands over to the game-over chronicle (`crises/GameOver.ts`).
**Check:** `scripts/scenes/film.js` with `window.FILM = 'compact:steward'`, `CAT = 1`.

---

## 4. Other films

| Film or ceremony | What it is | Bible piece |
| --- | --- | --- |
| **The Island Remembers** (`timelapse`) | The city's own history ledger, replayed on location (founding act, levels, crises) | None: the player's own story |
| **If Nothing Changes** (`future.show`) | A forward run Flora films, then the postcard with levers | None; Flora's foresight |
| Era ceremonies (`era:<id>`) | Grove, Canopy, Bloom: emblem, the era's line | The era lines in `sim/eras.ts` |
| Unlock ceremonies (`project:<id>`) | Aeroline, police, Sky Guard (the cruise line's is now a film) | Thin; candidates for films (§6) |
| Wonder ceremonies (`wonder:<id>`) | After each wonder's film: its name, the camera out to where it stands | *The Choir answers* |

---

## 5. Story coverage

| Bible part | Told by | State |
| --- | --- | --- |
| I. The Age of Marble: the republic, Meridian, the Paving, the Kingfisher | What the Sea Remembers, The Stray, Maiden Flight (trains) | ✅ |
| II. The Drowning: One More Wall, Meridian's secret, the Long Tide, the vault and the daughter, the flame | What the Sea Remembers, Hello, World, The Stray | ✅ |
| III. The Quiet Century: the ones who stayed, listening, the Three Promises, Fading | Something Stirs (serial), First Light | ✅ (fragments, no scene of its own) |
| IV. The Deep Choir: what it is, why wonders rise, the open question | Something Stirs | 🟡 hinted; the hazards as "old wounds" never shown |
| V. The mainland: the Concord, the Drift, the Lantern Orders, the Archipelago | The Drift Returns (the Drift), Maiden Flight (one line) | 🟡 the Drift told; the Concord, the Orders and the neighbours not |
| VI. First Light: Ama Reyes, the fishers, the first seed, the Compact, the charge, the companion, Flora wakes | First Light, The Stray, Hello, World, A New Steward (the Compact's other side) | ✅ |
| VII. The Steward's Age: Seedling, Grove, Canopy, Bloom, the Twin Lights | Maiden Flight and The Drift Returns (Grove), What the Sea Remembers (Canopy), The Flame (Bloom) | 🟡 no Twin Lights, no Choir-answers film |
| The flame's ending (relight or lay to rest) | The Flame (both endings) | ✅ |

---

## 6. Backlog: films to make

Ranked by how much of the bible they would carry. Each must follow §7's checklist and change the bible first.

| # | Film (working title) | Plays when | Bible piece | The idea |
| --- | --- | --- | --- | --- |
| 1 | **The Twin Lights** | The Aurora Gemini built, at the equinox | The Twin Lights | The Tidekin myth (*when two lights stand on the island, the sea will make peace with it*); the Sun Gate framing the lighthouse and the harbour flame; the architect, a Drift kid who grew up on the story |
| 2 | **The Envoys** | The first Concord / Lantern envoy (Canopy, the Archipelago) | Part V the Concord and the Lantern Orders | Envoy Castellan's courteous seawall clause (One More Wall, still working, for now) and Archivist Wren Sallow's thirty-year search for Meridian; nobody is a villain |
| 3 | **The Seal** | The Diver arc's discovery (Grove) | Part I canon detail, the Diver arc | Teo Varga brings up marble with the sun-over-a-wave seal; the first time the present touches Meridian's name |
| 4 | **The Choir Answers** | The Bloom era | Part IV, Bloom | The Geode cracks open, Turtle Isle settles off the coast; the whales sing fair weather; the open question asked by Flora (*I don't know, and I would like to*) |
| 5 | **The Other Lamp** | Kestrel Cay hails (Grove) | The Archipelago | Fishers who followed the same light and found no room in the bay; a lamp lit on another hill, a friend and a rival |

Done from this list: **The Drift Returns** (D-257), **The Flame** (D-258) and **A New Steward** (D-259). Smaller: films for the remaining
unlocks (Aeroline's first train, Sky Guard's first patrol) would be comedy or spectacle with little canon; prefer the
five above.

---

## 7. Making a film

**Kit** (D-185 and after; full notes in AGENTS.md §4, "City moments"):

| Need | API |
| --- | --- |
| Letterbox, captions, skip, clock, end card | `openReel(ctx, { scene, label, key, leaving }, done)` (`moments/reel.ts`); other modules `moments.reel(…)` |
| Chapter card | `reel.chapter(numeral, title, kicker, ms, word = 'Chapter')` (a serial passes *Episode*, an era film *Era*) |
| Fragment | `reel.clue(text, ms, label = 'Fragment')` |
| Stage classes for CSS | `reel.on('stage')` → `.s-stage` on the root (prefix every film's CSS uniquely) |
| Score | `reel.bed(name, level, fade)`, `reel.hit(name, delay, dur)` (`moments/score.ts`), the reel's `key` |
| 3D set | `FilmStage.get(ctx)`: `addBuilding`, `add`, `frame`, `look` / `grade`, `addSea`, `addRain`, `setFog` (before `open`), `shots` (`moments/shots.ts`: `orbit`, several shots at different `at`), `onFrame`, `onPins` + `project` |
| On location | `stage.openLocation(time)` (the real island; render only) |
| Loading beat | `await stage.ready(reel, INTROS.<film>)`; add an entry to `INTROS` (`moments/loading.ts`) |
| Actors | `moments/actors/` (person, gull, Flora, boat: bow along +z, rowers on the thwarts facing aft), `charm/cat3d.ts` (the cat, `winged`), `charm/warden.ts`; the cast's looks in `CAST` (`actors/cast.ts`: fisher, pilot, keeper, captain, singer, citizen) |
| A module's model on a set | Ask its service (`ferry.model()`), as the gallery does; buildings via `stage.addBuilding` are static, so anything that rides a moving vessel is built in the film |
| Replays | `moments.film({ id, title, icon, earned, run \| spec })` |

**Checklist** (AGENTS.md §6½): which bible part is its piece; which neighbours its fragments point at; nothing
revealed before its era; names, dates and voice from the bible's style guide (British spelling, plain words, one
image per line, *plan for the tide, not for today* only from Flora, once, in Hello, World); physics (D-252: dry boats,
water-only courses, set pieces stand on something); the bible's *story in the films* table, **this file**, and a
`D-NNN` entry updated in the same change.

**Reviewing frames.** `scripts/scenes/film.js` replays a film and freezes it at `window.AT` ms (`--path
"/?scenario=fresh-island&nowizard" --after 8000`). Chapter cards and fragments hide on wall-clock timers, so a frozen
frame captured late shows neither: to review their layout, keep them on screen in a scratch eval (watch `.reel-chapter`
/ `.reel-clue` with a `MutationObserver`, put `show` back and pause their animations a couple of seconds in). Check
both renderers (`&renderer=webgl`).

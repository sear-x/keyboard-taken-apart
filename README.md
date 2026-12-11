# The keyboard, taken apart

**Where the site comes from.** It began as the last version the owner tested live and approved (old project commit 5f34ed6). Only the site was brought over; it is improved here one change at a time.

**Where it is live.** https://sear-x.github.io/keyboard-taken-apart/ — rebuilt and republished from `main` on every push (`.github/workflows/pages.yml`), so anything reverted on `main` is not on it. Locally the site is still built for the root; only that publish build sets `SITE_BASE` to the repository's folder.

**What is on the page now:**
- the opening drawing that fills into the board;
- the first screen, with typing and the colourway picker;
- the scroll section where the board comes apart into its eight layers;
- the board whole again, where any key's cap and switch can be pulled out and put back;
- "Inside one key": scrolling on, one switch rises off the board, comes apart into six named parts, turns to glass and is pressed, then goes back;
- the closing screen: the board as the page began, with the colour choices again.

**The look (current choices):**
- A room with one pool of light under the board, and a fine grain over it.
- Four colourways, all built the same quiet way (two close key tones, one strong colour on Esc alone), each with its own paper room: Chalk and cobalt (the default), Stone and periwinkle (the owner's own grey board, on cool grey paper), Sage and cream (pale green paper), Rose and oxblood (blush paper). No room is dark: going between a pale room and a dark one was a jolt.
- Picking a colourway changes the page and the board as one thing: the new room spreads from the chosen chip at the same speed and in the same direction as the wave crossing the keys, and each block of text changes as that front reaches it.
- The switches are in the owner's Periwinkle colours: pale blue top, mint bottom, periwinkle stem, gold legs.
- Under a seated keycap a switch is drawn dark, so its colours do not show in the gaps between keys; it comes up to its own colour as its cap lifts or it is pulled.
- The last screen's button and hint are there as soon as that screen is reached; a switch asked for while the board is still closing comes out the moment it is whole.
- Key legends start on one shared left margin.
- In the pull-apart, each caption has a thin line that runs to its own layer and ends in a dot on it.
- Three typefaces: Instrument Serif for the big lines (its italic, in the accent colour, for the turn of each phrase), Geist for sentences and keycap legends, Geist Mono for small spaced labels and controls.
- Words are for ordinary visitors: no figures, units or part codes.
- The small print is in a "Credits" panel with its own surface, opened by a button on the closing screen, so it never lies on the board.

**Choices that hold everywhere:**
- Space never scrolls the page: the keyboard is always on screen, so Space is always its space bar.
- Scrolling up from the last screen puts every pulled switch back before the board starts to come apart.
- The last screen's words are fixed at the top left and fade in as that screen arrives, so they never pass over the board and do not depend on the page being at its very end.
- No text rests on the board at any window size.

**Tuning the framing.** Where the board sits on the first and last screens is one set of numbers (`FRAMING` in `src/scene/view.ts`). `npm run dev` shows a folded "Framing" slider panel in the corner to change them while watching; the real site never loads it.

**Inside one key (current choices):**
- It follows the key pulled last on the screen above; if none was pulled, it takes G. Every other pulled switch goes home first.
- It is the board's own 3D switch, not a drawing: the first attempt (a cut-away drawing on a dark card) read as a diagram and was removed.
- The switch is modelled on the owner's Kailh Periwinkle, a smooth (linear) switch: a cup with a centre post, a sloped lid, a stem with a cross and two legs, a coil spring, and two gold strips, one fixed and one springy. The legs hold the springy strip back; pressing lets it lean in and touch.
- Apart, the six parts sit evenly spaced, each name level with its part on one shared line to the left. On a phone only the names show.
- For the press the two housings turn to glass. A light shows where the strips touch, and the key's own letter is typed on the page each time they meet. Scrolling presses it; holding any key presses it too.
- No numbers anywhere. A screen reader is told in words when the contacts meet and part.
- All the timing and both camera positions are the `INSIDE` block at the top of `src/inside/section.ts`; how far each part moves apart is `APART_OFFSETS` in `src/inside/hero-switch.ts`. These numbers were set from stills and are not yet on the slider panel.
- In the pull-apart the layers now leave one after another (top first) and arrive together, and a caption waits until its layer has room, so the start of the opening is not a jumble. All captions share one line and one level angle.
**How to see it:** double-click `preview.bat`.

**Old notes in comments.** Some code comments still mention the old project's notes (`DECISIONS.md`, "M2 review" and so on). Those files are not here; ignore the references.

## References

Sites the owner chose to learn from. Watch them live, don't work from descriptions.

- https://oryzo.ai/
- https://www.igloo.inc/
- https://lusion.co/
- https://en.manayerbamate.com/en
- https://ciechanow.ski/internal-combustion-engine/
- https://marinabudarina.github.io/chimes/
- https://www.metalab.com/
- https://landonorris.com/
- https://activetheory.net/
- https://santionispirits.com/
- https://synchronized.studio/
- https://joshpuckett.me/
- https://outpacestudios.com/
- https://www.shopify.com/editions/fall2026
- https://budarina.design/
- https://gather.be-of-dao.com/
- https://geometric-art.com/
- https://skills.wheresryan.sh/anatomy
- https://bruno-simon.com/
- https://unseen.co/
- https://aristidebenoist.com/

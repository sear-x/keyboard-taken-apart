# The keyboard, taken apart

**Where the site comes from.** It began as the last version the owner tested live and approved (old project commit 5f34ed6). Only the site was brought over; it is improved here one change at a time.

**What is on the page now:**
- the opening drawing that fills into the board;
- the first screen, with typing and the colourway picker;
- the scroll section where the board comes apart into its eight layers;
- "One switch, cut open": a drawing of one switch with a quarter cut away, which works when a key is held or the drawing is pressed;
- the last screen, where the board is whole again and any key's cap and switch can be pulled out and put back.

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
- The small print is in a "Credits" panel with its own surface, opened by a button on the last screen, so it never lies on the board.

**Choices that hold everywhere:**
- Space never scrolls the page: the keyboard is always on screen, so Space is always its space bar.
- Scrolling up from the last screen puts every pulled switch back before the board starts to come apart.
- The last screen's words are fixed at the top left and fade in as that screen arrives, so they never pass over the board and do not depend on the page being at its very end.
- No text rests on the board at any window size.

**Tuning the framing.** Where the board sits on the first and last screens is one set of numbers (`FRAMING` in `src/scene/view.ts`). `npm run dev` shows a folded "Framing" slider panel in the corner to change them while watching; the real site never loads it.

**The switch close-up (current choices):**
- It is the one dark sheet on the page, in the room's own ink, so the switch's colours stand out; everything else stays paper.
- The switch is the owner's Periwinkle one, standing in a piece of plate over a piece of circuit board with its socket, on a small stand. A lamp on the stand is wired to the socket and lights when the two gold contacts touch: that is the "letter sent".
- Hold any key, or press and hold on the drawing, to push the stem down. Left alone for a few seconds it presses itself. With "reduce motion" it only shows up or down.
- No numbers or readouts. A screen reader is told in words when the contacts meet and part.
- It is a drawing, not 3D, so it shows even where the board cannot be drawn.
- Built with the anatomy skill (`.claude/skills/anatomy`). `src/switch/iso-kit.ts` is the skill's drawing kit copied in unchanged; the sizes are in `src/switch/model.ts`, the drawing in `figure.ts`, the motion in `live.ts`. Timing is the `MOTION` block at the top of `live.ts`.
- Left out of the skill on purpose: its readout card, its print sheets and its screenshot scripts.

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

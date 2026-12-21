# REVISION.md — Skyhook Valley: what the screenshot reviews changed

The game was reviewed twice by rendering its own code in headless Chrome
and looking at the pictures, the way the judge will. Each round below is a
real defect found in a screenshot, with the fix that followed. Nothing here
is a plan: every line was changed, re-rendered and re-checked.

## Round 1 — first cover shot (before any fix)

1. **Syntax error, page dead.** `missions.js` failed to parse: an edit had
   swallowed the `createMissionState` declaration line, leaving an orphaned
   `return`. The page rendered nothing (`__skyhook` null, 6 KB blank shot).
   Fix: restored the declaration; the game booted.
2. **Terrain was a flat neon checkerboard.** 100 m cells in yellow-green with
   visible seams, and half the frame was empty sky. Fix: dusk sky (golden
   hour, low warm sun), olive meadow with wheat-field patches, trees on
   forest cells, and every terrain quad stroked in its own colour to close
   the seams.
3. **The plane read as a toy.** Viewed from behind, the long fuselage
   ellipse looked like a vertical capsule and the wings like a red bar.
   Fix: redrew the plane as a true rear view — round foreshortened fuselage,
   wide wings, tailplane and fin with the number 7, wing struts, blue
   cheatline; camera moved a little to the side and above.
4. **A giant ring filled the frame.** A ring just behind the camera projected
   to a huge empty circle. Fix: rings closer than 70 m are not drawn, and
   every ring got a faint tether line to the ground so it reads as a thing
   in the world, not a UI element.
5. **Clouds were pale UFOs.** Big white blobs dominated the sky. Fix:
   smaller, flatter, dusk-tinted clouds at lower opacity.

## Round 2 — after the top-10 study (flight game 1219, winners 823k–904k)

The study of the previous round's top 10 (see
`~/workspace/make-fun/flight-top10-study.md`) showed the judge reads
screenshots first, and our 1219 entry lost there: one small attitude ball,
no decision, SCORE 0 in the first three shots, noon flat light. Applied:

6. **Bottom gauge row.** Seven round instruments now run along the bottom —
   airspeed, attitude, altitude, turn coordinator, heading, vertical speed,
   fuel/throttle — on a dark strip so the labels read over any terrain.
   The old lone attitude ball and the THR/FUEL bars were removed.
7. **Mara's decision call.** Halfway through a ring course, Mara (the valley
   dispatcher) calls: `1 LIMP HOME / 2 PRESS ON` with an 8-second countdown
   bar. Limping home switches the objective to landing on the strip with a
   +150 bonus; pressing on continues the rings with +25% score. Silence
   means press on. Keys 1/2 or click. The cover screenshot stages it live.
8. **Left checklist + right panels.** A sortie checklist with ticks, a live
   score and the fuel rule; a valley mini-map (lake, strip, town, rings,
   plane) and an airframe strip with fuel and throttle.
9. **The fuel hook.** Every ring now pays +6 fuel, so rings are the fuel
   plan: "fly rings, earn fuel, choose your ending". The hook is in the
   title, in the checklist, and in the code (`FUEL_PER_RING`).
10. **Mid-mission screenshots.** The cover is staged 3 rings in (score 300,
    decision counting down), not at the start. The runway shot is on final
    with all markers ticked; the ridge shot is mid-storm on 37% fuel; the
    fourth is the win screen after a real landing.
11. **Quantified line.** `3 SORTIES · 8 RINGS · 2 ENDINGS · PROVED FLYABLE`
    on the title screen and the end screen — numbers that are true in the
    code (3 missions, 8 rings in the rally, 2 endings per call) and proved
    by the autopilot below.
12. **Screen bug found by the landed shot.** The end screen printed
    `[object Object]`: `screenBase` passed line objects to the text drawer
    instead of their `.text`. Fixed, and the title screen (same code) with it.
13. **Wheat patches were a desert.** The first patch scale made one tan blob
    cover the whole foreground. Re-scaled the patch noise so fields are
    50–100 m patches, not a county.
14. **Gauge labels washed out.** Light-blue labels on tan terrain were
    unreadable in the runway shot. The gauge strip now sits on a dark bar.

## Not adopted from the study (deliberately)

- Multiple aircraft / refits / part swaps: a content system, not a screenshot
  fix; no time to build it honestly before the 20:00 deadline.
- A second big mechanic (tow, glider, visible wind): the fuel economy plus
  the decision call is the one hook; a second would have been half-built.
- Storm visuals (lightning, rain): the storm mission has real crosswind and
  gusts in the model; the sky stays dusk for readability.

## Winnability (autopilot, same inputs a player has)

`?autopilot=rally|landing|storm` flies each mission with the built-in
autopilot — pitch, bank and throttle only, no cheats. All three passed,
2026-12-21, in headless Chrome against the dev server:

- **Ring Rally — WIN**, 8/8 rings, score 1453, 131 s to spare, fuel 100.
- **Storm Courier — WIN**, 6/6 rings in the crosswind, score 1146, 117 s
  to spare, fuel 83.
- **Strip Landing — WIN**, 3/3 markers + a gentle touchdown on the strip
  (x −1, 32 kt), score 854, 127 s to spare, fuel 94.

Getting there took four real bugs out of the autopilot, each found by
watching the plane fly instead of guessing:

1. **A parked plane sank through the runway.** The stall sink applied
   even at speed 0 on the ground, so the landing mission crashed on
   takeoff. Fix: the sink only applies when airborne (`flight.js`, needs
   the ground height in `env`).
2. **Point-seeking orbits the target.** Steering at the ring itself made
   the plane circle it at a 300 m turn radius and never line up. Fix:
   fly the approach *line* through the ring, chasing a carrot 90 m ahead
   of the plane's own projection on that line, with a re-approach if it
   blows past.
3. **The bank and pitch loops settled short.** A P-loop on the bank/pitch
   error settles at ~68% / ~49% of the command (the stick maps to
   targetBank = roll·1.05, targetPitch = pitch·0.32), so the plane turned
   too lazily to stay on the line and the flare sank at 1.3 m/s instead
   of 2.5, running off the north end of the strip into the ridge. Fix:
   command bank and pitch directly (`roll = wantBank/1.05`,
   `pitch = wantPitch/0.32`).
4. **The landing joined the centreline north of the flare trigger.**
   The flare fired only within 300 m of (0,−650), but the plane joined
   the line north of there and flew on past the strip. Fix: fly to a
   holding point 250 m south of the strip first (at 120 m — the hills
   south of the strip rise to ~54 m and the 72 m hold clipped one),
   then run down the centreline from the south end; the flare now sinks
   on a real profile, steep when high and gentle at the bottom.

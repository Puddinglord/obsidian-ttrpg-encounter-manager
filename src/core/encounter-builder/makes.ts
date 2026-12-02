// What adding a monster makes of the encounter being built: "Makes it Hard", or "Stays Medium". Said in words, so it
// doesn't read as the monster's own rating (core/difficulty.ts foeRating).

import { ratingCls } from '../difficulty';
import type { EncounterRating } from './model';

export interface Makes { text: string; cls: string; title: string }

/** `now`: the encounter's difficulty before, undefined with nobody in it. */
export function makes(then: EncounterRating, now: string | undefined, what: string): Makes {
	return { text: then.label === now ? `Stays ${then.label}` : `Makes it ${then.label}`, cls: ratingCls(then), title: `The encounter with ${what} added: ${then.total}` };
}

/** Draw it in `el`, again whenever the encounter changes; nothing when adding it isn't rated. */
export function drawMakes(el: HTMLElement, m: Makes | undefined): void {
	el.empty(); // an empty one is hidden (src/styles/74-core-compendium.css)
	el.className = `ev-rate xb-makes ${m?.cls ?? ''}`.trim();
	if (!m) return;
	el.setAttr('title', m.title);
	el.createSpan({ text: m.text });
}

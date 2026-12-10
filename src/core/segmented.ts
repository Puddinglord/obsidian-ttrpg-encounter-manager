// A sliding highlight behind a row of equal-width segment buttons, the way
// iOS segmented controls move to the picked segment instead of jumping.

/**
 * Put (or move) the thumb behind segment `index` of `count`. Pass `from` when
 * the control was just re-rendered, so the thumb slides from where it was.
 */
export function slideThumb(container: HTMLElement, index: number, count: number, from?: number): void {
	container.addClass('has-thumb');
	let thumb = container.querySelector<HTMLElement>(':scope > .seg-thumb');
	if (!thumb) thumb = container.createDiv({ cls: 'seg-thumb', attr: { 'aria-hidden': 'true' }, prepend: true });
	container.setCssProps({ '--seg-n': String(count) });
	if (from !== undefined && from !== index && from >= 0) {
		thumb.addClass('no-slide');
		container.setCssProps({ '--seg-i': String(from) });
		void thumb.offsetWidth; // apply the start position before sliding
		thumb.removeClass('no-slide');
	}
	container.setCssProps({ '--seg-i': String(index) });
}

// ---- Gliding: for segmented controls whose segments aren't the same width

const GLIDE_SEL = '.is-active, .is-on';
/** A highlight's last move: drawn afresh mid-glide (a view redrawn twice in a row), it picks up from where it is on screen. */
type Move = { from: Rect; to: Rect; start: number };
/** Each named control's last move, so a control drawn afresh glides from there. */
const lastAt = new Map<string, Move>();
const GLIDE_MS = 280;

/** Where a move has the highlight now: its glide eases out over GLIDE_MS. */
function nowAt(m: Move): Rect {
	const t = Math.min(1, (performance.now() - m.start) / GLIDE_MS);
	const k = 1 - Math.pow(1 - t, 3);
	const mix = (a: number, b: number) => Math.round(a + (b - a) * k);
	return { x: mix(m.from.x, m.to.x), y: mix(m.from.y, m.to.y), w: mix(m.from.w, m.to.w), h: mix(m.from.h, m.to.h) };
}
type Rect = { x: number; y: number; w: number; h: number };
interface Glide { sel: string; key?: string; btn: HTMLElement | null; last?: Move; size?: string }
const glides = new WeakMap<HTMLElement, Glide>();
const watched = new Set<HTMLElement>();
let sizes: ResizeObserver | null = null;

/**
 * A highlight that glides to a segmented control's picked segment instead of the pick jumping. It's measured
 * from the buttons, so segments of any width work, and it takes the picked button's own look (its fill,
 * shadow and corners) while the button goes clear: a control's CSS needs nothing new. It follows the pick
 * by itself, whether the control toggles its buttons' classes or redraws them. `key` names a control that
 * is drawn afresh (a whole view redrawn), so the new one glides from where the old one's highlight was.
 */
export function glideSegment(container: HTMLElement, o: { active?: string; key?: string } = {}): void {
	glides.set(container, { sel: o.active ?? GLIDE_SEL, key: o.key, btn: null });
	container.addClass('has-glide');
	new MutationObserver(() => moveGlide(container, true)).observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-checked', 'aria-pressed'] });
	// Let go of controls that have left the page; watch this one's size (a sidebar dragged wider).
	for (const el of watched) if (!el.isConnected && el !== container) { sizes?.unobserve(el); watched.delete(el); }
	// A size change keeps the pick still; a control that first gets its size here (drawn before it was shown) glides in from where it was.
	sizes ??= new ResizeObserver((entries) => {
		for (const e of entries) {
			const t = e.target as HTMLElement, g = glides.get(t);
			// Its first report (on watching) isn't a change: a glide under way carries on.
			if (g?.last && g.size === sizeOf(t)) continue;
			moveGlide(t, !g?.last);
		}
	});
	sizes.observe(container);
	watched.add(container);
	moveGlide(container, true);
}

function sizeOf(el: HTMLElement): string { return `${el.offsetWidth}x${el.offsetHeight}`; }

function moveGlide(container: HTMLElement, animate: boolean): void {
	const g = glides.get(container);
	if (!g || !container.isConnected || !container.offsetWidth) return;
	const btn = Array.from(container.children).find((c): c is HTMLElement => c.instanceOf(HTMLElement) && c.matches(g.sel)) ?? null;
	let glide = container.querySelector<HTMLElement>(':scope > .ev-glide');
	// A control that empties itself to redraw its buttons takes the highlight with it: a new one starts where it was.
	const fresh = !glide;
	if (!glide) glide = container.createDiv({ cls: 'ev-glide is-still', attr: { 'aria-hidden': 'true' }, prepend: true });
	// Our own class changes, with the same pick: nothing to do.
	if (btn === g.btn && !fresh && animate) return;
	if (g.btn && g.btn !== btn) g.btn.removeClass('is-glided');
	g.btn = btn;
	if (!btn) { glide.addClass('is-gone'); return; }
	glide.removeClass('is-gone');
	// The picked button's look, read before it goes clear (its own fade held, or we'd read the clear it fades from).
	btn.addClass('is-glide-reading');
	btn.removeClass('is-glided');
	const cs = getComputedStyle(btn);
	glide.setCssProps({ '--g-bg': cs.backgroundColor, '--g-img': cs.backgroundImage, '--g-shadow': cs.boxShadow, '--g-r': cs.borderRadius });
	btn.addClass('is-glided');
	void btn.offsetWidth;
	btn.removeClass('is-glide-reading');
	const to = { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight };
	const put = (r: typeof to) => glide.setCssProps({ '--g-x': `${r.x}px`, '--g-y': `${r.y}px`, '--g-w': `${r.w}px`, '--g-h': `${r.h}px` });
	const mem = fresh ? g.last ?? (g.key ? lastAt.get(g.key) : undefined) : undefined;
	const from = mem ? nowAt(mem) : undefined;
	if (!animate || (fresh && !from)) {
		glide.addClass('is-still');
		put(to);
	} else {
		if (from) { glide.addClass('is-still'); put(from); }
		void glide.offsetWidth; // the start, before it moves
		glide.removeClass('is-still');
		put(to);
	}
	// A move that starts where the last one was, or stands still: what a redraw mid-glide picks up from.
	const prev = g.last ? nowAt(g.last) : undefined;
	const move: Move = animate ? { from: from ?? prev ?? to, to, start: performance.now() } : { from: to, to, start: 0 };
	g.last = move;
	g.size = sizeOf(container);
	if (g.key) lastAt.set(g.key, move);
}

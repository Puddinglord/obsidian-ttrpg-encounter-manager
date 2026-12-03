// How hard a fight is, as every game shows it: the tag ("Hard") and the line in a dialog that adds monsters,
// rating the fight as it stands and with the selected monster in it. The rules are each game's own
// (nimble/rules.ts, dnd5e/rules.ts); this only asks them, against the party, and draws what they say.

import { setIcon } from 'obsidian';
import type EmberVaultPlugin from '../../main';
import { evIcon } from './icons';
import { partyEntered, partyLevels, partyLine } from './party-levels';

/**
 * A fight's difficulty in its game's own word ("Hard", "Moderate"), and the numbers behind it in the game's own
 * measure, for the tooltip. Never a percentage: 100% is Hard in Nimble and Deadly in 5e.
 */
export interface FightRating { label: string; total: string }

/** The rating's class, for its colour: "diff-very-deadly". */
export const ratingCls = (r: Pick<FightRating, 'label'>): string => `diff-${r.label.toLowerCase().replace(/\s+/g, '-')}`;

/** The rating as a slash command's badge. */
export const ratingBadge = (r: FightRating): { text: string; cls: string; inline: boolean; title: string } => ({ text: r.label, cls: ratingCls(r), inline: true, title: r.total });

/** After "Added 2 Goblin" in a notice: " · The fight is now Hard". */
export const ratingNote = (r: FightRating | null): string => (r ? ` · The fight is now ${r.label}` : '');

/** The rating as a tag in a dialog: dark, white text, its colour as a dot. */
export function difficultyTag(parent: HTMLElement, r: FightRating): HTMLElement {
	return parent.createSpan({ cls: `ev-difficulty ev-rating ${ratingCls(r)}`, text: r.label, attr: { title: r.total } });
}

/**
 * How hard something is on its own, in a list of them: quiet words after a coloured dot, where the dark tag is the
 * fight's. `what` says what's rated ("2 × Goblin for 4 heroes, level 2").
 */
export function foeRating(parent: HTMLElement, r: FightRating, what: string): HTMLElement {
	const el = parent.createSpan({ cls: `ev-rate ${ratingCls(r)}`, attr: { title: `${what} · ${r.total}` } });
	el.createSpan({ text: r.label });
	return el;
}

/** A compendium row's: first on its line of tags and facts. */
export function rateRow(row: HTMLElement, r: FightRating | null, what: string): void {
	const line = row.querySelector<HTMLElement>('.ev-cmpx-row-pills');
	if (!line || !r) return;
	line.addClass('is-rated');
	line.prepend(foeRating(line, r, what));
}

/** Why a monster adds nothing to the rating, in the game's measure: "no level, not counted", "no CR, not counted". */
export const notCounted = (measure: string): string => `no ${measure}, not counted`;

export interface FightStatus {
	/** Monsters in the fight and still up. */
	count: number;
	now: FightRating;
	/** The fight with what's selected in it. */
	then?: { count: number; name: string; rating: FightRating; /** Why the rules can't count it ("no level, not counted"). */ note?: string };
	/** Who it's rated against: "4 heroes, level 2". */
	party: string;
	openParty: () => void;
}

/** The fight as it stands against the party, then with the selected monster: one line where it fits, else two. */
export function renderFightStatus(el: HTMLElement, s: FightStatus): void {
	el.empty();
	const now = el.createDiv({ cls: 'ev-fight-status-row is-now' });
	if (s.count) difficultyTag(now, s.now);
	const text = now.createSpan({ cls: 'ev-fight-status-text' });
	text.appendText(s.count ? `${s.count} monster${s.count === 1 ? '' : 's'} · ` : 'No monsters yet · ');
	const party = text.createEl('a', { cls: 'ev-fight-status-party', text: s.party, href: '#' });
	// Keeps the search box's focus, so typing carries on.
	party.addEventListener('mousedown', (e) => e.preventDefault());
	party.addEventListener('click', (e) => { e.preventDefault(); s.openParty(); });
	if (!s.then) return;
	const then = el.createDiv({ cls: 'ev-fight-status-row is-then' });
	setIcon(then.createSpan({ cls: 'ev-fight-status-arrow', attr: { 'aria-hidden': 'true' } }), evIcon('arrow-right'));
	difficultyTag(then, s.then.rating);
	const what = `with ${s.then.count} × ${s.then.name}${s.then.note ? `: ${s.then.note}` : ''}`;
	then.createSpan({ cls: 'ev-fight-status-text', text: what, attr: { title: what } });
}

/** Some of one monster, as a game's rating rule takes them. */
export interface FoeGroup<M> { monster: M; count: number }

/** What a game gives for its fights to be rated everywhere: the tracker's fight, its rule, and what the rule can count. */
export interface FightRules<M extends { name: string }, R extends FightRating> {
	plugin: EmberVaultPlugin;
	/** The monsters in the tracker's fight still up. */
	fight(): FoeGroup<M>[];
	/** The game's rule: how hard these monsters are for heroes of these levels. */
	rate(groups: FoeGroup<M>[], levels: number[]): R;
	/** Whether the rule can count the monster at all (it has a level, a CR…). */
	counts(monster: M): boolean;
	/** What the rule counts by, for "no level, not counted". */
	measure: string;
}

export interface FightRatings<M, R> {
	/** The current fight, with `extra` in it, against the party; null when there's nothing to rate. */
	fightRating(extra?: FoeGroup<M>[]): R | null;
	/** How hard `count` of a monster is on its own; null when the rule can't count it. `what` says what's rated. */
	foeAlone(monster: M, count?: number): { rating: R; what: string } | null;
	/** Who fights are rated against: "4 heroes, level 2" (partyLine). */
	partyText(): string;
	/** The Add dialog's line: the fight, and the fight with the selected monster. `close` puts the dialog away
	 * before the party opens (a campaign's is a panel behind it). */
	fightStatus(close: () => void, add?: { name: string } & FoeGroup<M>): FightStatus;
}

/** Everything that shows how hard a fight is, from a game's rule: each game's fight-rating.ts is its rules and this. */
export function fightRatings<M extends { name: string }, R extends FightRating>(rules: FightRules<M, R>): FightRatings<M, R> {
	const { plugin } = rules;
	const partyText = () => partyLine(partyLevels(plugin), partyEntered(plugin));
	return {
		fightRating: (extra = []) => {
			const groups = [...rules.fight(), ...extra];
			return groups.length ? rules.rate(groups, partyLevels(plugin)) : null;
		},
		foeAlone: (monster, count = 1) => rules.counts(monster)
			? { rating: rules.rate([{ monster, count }], partyLevels(plugin)), what: `${count} × ${monster.name} for ${partyText()}` }
			: null,
		partyText,
		fightStatus: (close, add) => {
			const groups = rules.fight();
			const levels = partyLevels(plugin);
			return {
				count: groups.reduce((n, g) => n + g.count, 0),
				now: rules.rate(groups, levels),
				then: add ? { count: add.count, name: add.name, rating: rules.rate([...groups, add], levels), note: rules.counts(add.monster) ? undefined : notCounted(rules.measure) } : undefined,
				party: partyText(),
				openParty: () => { close(); plugin.openParty(); },
			};
		},
	};
}

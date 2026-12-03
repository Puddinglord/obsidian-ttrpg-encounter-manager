// Battle notes in a Nimble campaign you play in: core draws the card (core/encounter-block.ts
// renderBattleCard) in Nimble's look, with Nimble's lore references for the foes. Here: the
// battle notes dialog's Nimble part.

import type { BattleEditOptions } from '../../core/battle-notes';
import { searchMonsters } from './suggest';
import { nimble } from './runtime';

/** The battle notes dialog in Nimble's look, the names of the monsters the note can see suggested as you type a foe. */
export const nimbleBattleEdit = (path?: string): BattleEditOptions => ({ system: 'nimble', suggest: (q) => searchMonsters(nimble().index.all(path), q, 20).map(e => e.name) });

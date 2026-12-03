// Writing a 5e character note (a party member typed in by hand becomes one).
// New characters are made in the wizard (character-wizard.ts).

import { normalizePath, stringifyYaml, TFile } from 'obsidian';
import { joinPath, safeName, titleFor } from '../../core/campaign-model';
import type { Dnd5eRuntime } from './runtime';
import { SHEET_LANG } from './sheet';

/** Write a 5e character note. */
export async function createCharacterNote5e(rt: Dnd5eRuntime, fm: Record<string, unknown>, name: string, folder?: string): Promise<TFile> {
	const app = rt.plugin.app;
	const dir = folder ? normalizePath(folder) : '';
	await rt.plugin.campaigns.ensureFolder(dir);
	const path = rt.plugin.campaigns.available(normalizePath(`${joinPath(dir, safeName(name, 'New hero'))}.md`));
	// The sheet shows the name as typed when the file can't be called that.
	const title = fm.title === undefined ? titleFor(name, path) : undefined;
	const props = title ? { title, ...fm } : fm;
	return app.vault.create(path, `---\n${stringifyYaml(props)}---\n\n\`\`\`${SHEET_LANG}\n\`\`\`\n\n## Notes\n`);
}

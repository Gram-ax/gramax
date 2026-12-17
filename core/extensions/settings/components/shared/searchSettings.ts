import type { TranslationKey } from "@ext/localization/locale/translate";

export type SettingDefinition<Location extends string = string> = {
	location: Location;
	title: TranslationKey;
	description?: TranslationKey;
	keywords?: readonly string[];
};

export type SearchableSetting<Location extends string = string> = {
	id: string;
	location: Location;
	title: string;
	description?: string;
	keywords?: readonly string[];
};

export type TextSegment = { text: string; match: boolean };

const lowerKeepingLength = (char: string) => {
	const lower = char.toLowerCase();
	return lower.length === char.length ? lower : char;
};

// Must keep the string length: match offsets found in the normalized text index the original one.
const normalize = (text: string) => text.replace(/[\s\S]/gu, lowerKeepingLength).replaceAll("ё", "е");

const toWords = (query: string) => normalize(query).split(/\s+/).filter(Boolean);

export const searchSettings = <Location extends string>(
	settings: SearchableSetting<Location>[],
	query: string,
): SearchableSetting<Location>[] => {
	const words = toWords(query);
	if (!words.length) return [];

	const found = settings.flatMap((setting) => {
		const title = normalize(setting.title);
		const rest = normalize([setting.description ?? "", ...(setting.keywords ?? [])].join(" "));
		if (!words.every((word) => title.includes(word) || rest.includes(word))) return [];
		return [{ setting, inTitle: words.some((word) => title.includes(word)) }];
	});

	return [...found.filter((f) => f.inTitle), ...found.filter((f) => !f.inTitle)].map((f) => f.setting);
};

export const translateSettings = <Location extends string>(
	definitions: Record<string, SettingDefinition<Location>>,
	translate: (key: TranslationKey) => string,
): SearchableSetting<Location>[] =>
	Object.entries(definitions).map(([id, definition]) => ({
		id,
		location: definition.location,
		title: translate(definition.title),
		description: definition.description && translate(definition.description),
		keywords: definition.keywords,
	}));

export const splitByQuery = (text: string, query: string): TextSegment[] => {
	const normalized = normalize(text);
	const ranges = toWords(query)
		.flatMap((word) => {
			const found: [number, number][] = [];
			for (let at = normalized.indexOf(word); at !== -1; at = normalized.indexOf(word, at + word.length))
				found.push([at, at + word.length]);
			return found;
		})
		.sort((a, b) => a[0] - b[0]);

	const segments: TextSegment[] = [];
	let cursor = 0;
	for (const [start, end] of ranges) {
		if (end <= cursor) continue;
		const from = Math.max(start, cursor);
		if (from > cursor) segments.push({ text: text.slice(cursor, from), match: false });
		segments.push({ text: text.slice(from, end), match: true });
		cursor = end;
	}
	if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });

	return segments;
};

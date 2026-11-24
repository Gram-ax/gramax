import { InlineCode } from "@ui-kit/InlineCode";
import type { ReactNode } from "react";
import t, { placeholderPattern, type TranslationKey } from "./translate";

/** `t` for placeholders that hold elements. Kept apart from `translate.ts`, which the server imports. */
export const translateTemplate = (key: TranslationKey, values: Record<string, ReactNode>): ReactNode[] =>
	String(t(key))
		.split(placeholderPattern)
		.map((part, index) => {
			if (index % 2 === 0) return part;
			// biome-ignore lint/suspicious/noArrayIndexKey: a placeholder can repeat, and the pieces never reorder
			return <span key={`${part}-${index}`}>{values[part] ?? `{{${part}}}`}</span>;
		});

/** `translateTemplate`, with every substituted value set apart as inline code. */
export const tCode = (key: TranslationKey, values: Record<string, ReactNode>): ReactNode[] =>
	translateTemplate(
		key,
		// Only for the linter: each value already sits in its own keyed span.
		Object.fromEntries(
			Object.entries(values).map(([name, value]) => [name, <InlineCode key={name}>{value}</InlineCode>]),
		),
	);

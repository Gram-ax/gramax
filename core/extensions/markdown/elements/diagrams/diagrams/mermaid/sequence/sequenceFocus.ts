// What a part of the drawing belongs to, as its `data-seq-*` attributes say.
export interface FocusPart {
	actor?: string;
	card?: boolean;
	from?: string;
	to?: string;
	actors?: string[];
	/** A message's index among the messages. */
	step?: number;
	/** The messages a frame or an area holds. */
	steps?: number[];
}

/** A participant under the pointer or chosen by a click, or the message under the pointer, by its index among the parts. */
export type FocusTarget = { actor: string } | { message: number };

const talksWith = (parts: readonly FocusPart[], actor: string) => {
	const partners = new Set([actor]);
	for (const { from, to } of parts) if (from === actor || to === actor) partners.add(from).add(to);
	return partners;
};

// An actor keeps its own lifeline, activations, notes and messages, the cards of those it talks with and the frames
// round any of it. A message keeps itself, both its ends and the frames round it.
export const litParts = (parts: readonly FocusPart[], target: FocusTarget): boolean[] => {
	if ("actor" in target) {
		const { actor } = target;
		const partners = talksWith(parts, actor);
		return parts.map(
			(part) =>
				part.actor === actor ||
				part.from === actor ||
				part.to === actor ||
				!!part.actors?.includes(actor) ||
				(!!part.card && partners.has(part.actor)),
		);
	}
	const message = parts[target.message];
	const ends = new Set([message.from, message.to]);
	return parts.map(
		(part, index) =>
			index === target.message || (!!part.actor && ends.has(part.actor)) || !!part.steps?.includes(message.step),
	);
};

/** A step id is the step title written the way heading ids are, minus what would break an anchor in a URL. */
export const stepIdFromTitle = (title: string): string => {
	const id = (title ?? "")
		.toLowerCase()
		.normalize("NFC")
		.replace(/[^\p{L}\p{N}_-]+/gu, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
	return id || "step";
};

/** The id a new step gets: made once from its title and kept when the step is renamed, so choices never lose it. */
export const uniqueStepId = (title: string, taken: Iterable<string>): string => {
	const used = new Set(taken);
	const base = stepIdFromTitle(title);
	let id = base;
	for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
	return id;
};

/**
 * The ids of a scenario's steps, with one made from the title for a step that markdown left without it: a step
 * without an id cannot be led to or opened. The editor and the portal fill them the same way.
 */
export const fillStepIds = (steps: { id?: unknown; title?: unknown }[]): string[] => {
	const ownId = (step: { id?: unknown }) => (typeof step.id === "string" ? step.id : "");
	const taken = new Set(steps.map(ownId).filter(Boolean));
	return steps.map((step) => {
		if (ownId(step)) return ownId(step);
		const id = uniqueStepId(typeof step.title === "string" ? step.title : "", taken);
		taken.add(id);
		return id;
	});
};

export const sameTitle = (a: string, b: string): boolean =>
	(a ?? "").trim().toLocaleLowerCase() === (b ?? "").trim().toLocaleLowerCase();

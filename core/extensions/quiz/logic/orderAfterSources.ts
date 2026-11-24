interface ConditionalQuestion {
	id: string;
	showIf?: string[] | null;
	answers: Record<string, { showIf?: string[] | null }>;
}

export const orderAfterSources = (order: readonly string[], questions: Record<string, ConditionalQuestion>) => {
	const owner = new Map<string, string>();
	for (const question of Object.values(questions))
		for (const answerId of Object.keys(question.answers)) owner.set(answerId, question.id);
	const sourcesOf = (id: string) => {
		const question = questions[id];
		const showIf = [
			...(question?.showIf ?? []),
			...Object.values(question?.answers ?? {}).flatMap((answer) => answer.showIf ?? []),
		];
		return new Set(showIf.map((answerId) => owner.get(answerId)).filter((source) => source && source !== id));
	};

	const placed = new Set<string>();
	const result: string[] = [];
	let pending: string[] = [];
	const isReady = (id: string) => [...sourcesOf(id)].every((source) => placed.has(source));
	const place = (id: string) => {
		result.push(id);
		placed.add(id);
	};
	const flushPending = () => {
		for (let next = pending.find(isReady); next; next = pending.find(isReady)) {
			pending = pending.filter((id) => id !== next);
			place(next);
		}
	};

	for (const id of order) {
		if (!isReady(id)) {
			pending.push(id);
			continue;
		}
		place(id);
		flushPending();
	}
	return [...result, ...pending];
};

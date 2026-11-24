export type OrderedListStart = { start: number; level: number };

/** Пары (старт, уровень) списков одного экспорта: по ним документ объявляет нумерацию на каждый старт. */
export class OrderedListStarts {
	private readonly _starts = new Map<string, OrderedListStart>();

	add(start: number, level: number) {
		if (start === 1) return;
		this._starts.set(`${start}-${level}`, { start, level });
	}

	entries(): OrderedListStart[] {
		return [...this._starts.values()];
	}
}

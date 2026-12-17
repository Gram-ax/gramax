type Stamped = { hash: string; firstAnswerAt: Date | string; latestAt: Date | string };

const time = (value: Date | string) => new Date(value).getTime();

export const orderVersions = <T extends Stamped>(versions: readonly T[]): T[] =>
	[...versions].sort(
		(a, b) =>
			time(a.latestAt) - time(b.latestAt) ||
			time(a.firstAnswerAt) - time(b.firstAnswerAt) ||
			a.hash.localeCompare(b.hash),
	);

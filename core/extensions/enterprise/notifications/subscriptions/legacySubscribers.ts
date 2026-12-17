export const legacySubscribers = (value: unknown) => {
	if (!value || typeof value !== "object") return;
	const { state, users, groups } = value as { state?: string; users?: unknown; groups?: unknown };
	if (state !== "on-change" && state !== "on-both") return;
	const names = (list: unknown): string[] =>
		Array.isArray(list) ? list.filter((name): name is string => typeof name === "string") : [];
	return [
		...names(users).map((name) => ({ kind: "user" as const, value: name.toLowerCase(), name })),
		...names(groups).map((name) => ({ kind: "group" as const, value: name, name })),
	];
};

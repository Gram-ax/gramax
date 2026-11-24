import type { ConditionGroup, ConditionSource, ConditionValue, ResolvedCondition } from "@ext/conditions/logic/types";

export const findConditionSource = (sources: ConditionSource[], value: ConditionValue) =>
	sources.find((source) => source.options.some((option) => value?.includes(option.id)));

export const resolveCondition = (sources: ConditionSource[], value: readonly string[]): ResolvedCondition => {
	const groups = new Map<string, ConditionGroup>();
	for (const optionId of value) {
		const source = sources.find((candidate) => candidate.options.some((option) => option.id === optionId));
		const option = source?.options.find((candidate) => candidate.id === optionId);
		if (!source || !option) return { broken: true };
		const group = groups.get(source.id) ?? { source, options: [] };
		group.options.push(option);
		groups.set(source.id, group);
	}
	return { broken: false, groups: [...groups.values()] };
};

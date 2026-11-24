import type { IconCode } from "@ui-kit/Icon";

export interface ConditionOption {
	id: string;
	title: string;
}

export interface ConditionSource {
	id: string;
	title: string;
	ordinal?: number;
	options: ConditionOption[];
}

export type ConditionValue = readonly string[] | null;

export interface ConditionAction {
	icon: IconCode;
	label: string;
}

export interface ConditionGroup {
	source: ConditionSource;
	options: ConditionOption[];
}

export type ResolvedCondition = { broken: true } | { broken: false; groups: ConditionGroup[] };

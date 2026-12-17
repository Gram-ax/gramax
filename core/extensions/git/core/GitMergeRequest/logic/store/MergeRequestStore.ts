import type { ScheduleDto, SchedulePlanDto } from "@ext/enterprise/EnterpriseApi";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import { createStore } from "zustand";
import { shallow } from "zustand/shallow";
import { useStoreWithEqualityFn } from "zustand/traditional";

/** Another branch's plan into the main branch and the files the request's branch conflicts with it in. */
export interface PlanConflict {
	plan: SchedulePlanDto;
	paths: string[];
}

export type ScheduleContext = Pick<
	MergeRequestStore,
	"mainBranch" | "serverTimeZone" | "mainConflicts" | "planConflict"
>;

const NO_SCHEDULING: ScheduleContext = {
	mainBranch: null,
	serverTimeZone: null,
	mainConflicts: [],
	planConflict: null,
};

interface MergeRequestStore {
	isDraft: boolean;
	mergeRequest: MergeRequest | null;
	/** Publication schedule of the request's branch on the enterprise server. */
	schedule: ScheduleDto | null;
	/** The catalog's protected main branch, the only one plans go into; `null` without one or without scheduling. */
	mainBranch: string | null;
	/** The server's IANA zone: the date and time of a schedule are entered and shown in it. */
	serverTimeZone: string | null;
	/** The files where the request's branch cannot be merged cleanly into the main branch. */
	mainConflicts: string[];
	planConflict: PlanConflict | null;
	/** The server published the request, but the local branch keeps changes, so it was not left. */
	publishedWithLocalChanges: boolean;
	setMergeRequest: (mergeRequest: MergeRequest | null) => void;
	setIsDraft: (isDraft: boolean) => void;
	setSchedule: (schedule: ScheduleDto | null, context?: ScheduleContext) => void;
	setPublishedWithLocalChanges: (value: boolean) => void;
	/** Reads the schedule again, as a branch update does: set by the panel, which knows the branch. */
	refresh: () => Promise<void>;
	/** Forgets the schedule: another catalog, another request, or no scheduling here. */
	reset: () => void;
}

export const mergeRequestStore = createStore<MergeRequestStore>((set) => ({
	isDraft: false,
	mergeRequest: null,
	schedule: null,
	...NO_SCHEDULING,
	publishedWithLocalChanges: false,
	refresh: async () => {},
	setMergeRequest: (mergeRequest: MergeRequest | null) => {
		set({ mergeRequest });
	},
	setIsDraft: (isDraft: boolean) => {
		set({ isDraft });
	},
	setSchedule: (schedule, context) => {
		set({ schedule, ...context });
	},
	setPublishedWithLocalChanges: (publishedWithLocalChanges) => {
		set({ publishedWithLocalChanges });
	},
	reset: () => {
		set({ schedule: null, ...NO_SCHEDULING, publishedWithLocalChanges: false });
	},
}));

export const useMergeRequestStore = <T>(selector: (store: MergeRequestStore) => T): T => {
	return useStoreWithEqualityFn(mergeRequestStore, selector, shallow);
};

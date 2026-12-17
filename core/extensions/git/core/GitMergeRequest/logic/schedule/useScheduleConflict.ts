import type { SchedulePlanDto } from "@ext/enterprise/EnterpriseApi";
import { useMergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";

/** What stops the request: another branch's plan first, then the main branch itself (`plan` is `null`). */
export const useScheduleConflict = (): { plan: SchedulePlanDto | null; paths: string[] } | null => {
	const { mainConflicts, planConflict } = useMergeRequestStore((state) => ({
		mainConflicts: state.mainConflicts,
		planConflict: state.planConflict,
	}));
	if (planConflict) return planConflict;
	return mainConflicts.length > 0 ? { plan: null, paths: mainConflicts } : null;
};

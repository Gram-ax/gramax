import { isAbortError } from "@core/utils/isAbortError";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type {
	GitGroup,
	SavedGitGroup,
} from "@ext/enterprise/components/admin/settings/workspace/types/WorkspaceComponent";
import { GesError, type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorTitle } from "@ext/enterprise/errors/getGesErrorText";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import type { LoadOptionsParams, LoadOptionsResult } from "@ui-kit/AsyncSearchSelect";
import type { SearchSelectOption } from "@ui-kit/SearchSelect";
import { useCallback, useEffect, useMemo, useState } from "react";

const toOption = (group: SavedGitGroup): SearchSelectOption => ({
	value: group.id,
	label: group.fullPath ?? `#${group.id}`,
});

const reportGroupError = (error: unknown): GesErrorCode => {
	if (!(error instanceof GesError)) {
		const cause = error instanceof Error ? error : new Error(String(error));
		ErrorConfirmService.notify(new DefaultError(null, cause, { errorCode: ErrorCode.CommandFailed }));
	}
	return toGesErrorCode(error);
};

interface GroupLookup {
	id: number;
	group: GitGroup | null;
	error: GesErrorCode | null;
	loading: boolean;
}

export const useDefaultGroupField = (value: SavedGitGroup | null, onChange: (group: GitGroup | null) => void) => {
	const { searchGitGroups, getGitGroup } = useSettings();
	const [lookup, setLookup] = useState<GroupLookup | null>(null);
	const [retryKey, setRetryKey] = useState(0);
	const id = value?.id;
	const fullPath = value?.fullPath;

	// biome-ignore lint/correctness/useExhaustiveDependencies: retryKey reloads only the group, preserving unsaved workspace fields
	useEffect(() => {
		if (id === undefined || fullPath) return;
		const controller = new AbortController();
		setLookup({ id, group: null, error: null, loading: true });
		const load = async () => {
			try {
				const group = await getGitGroup(id, controller.signal);
				if (!controller.signal.aborted) setLookup({ id, group, error: null, loading: false });
			} catch (error) {
				if (controller.signal.aborted || isAbortError(error)) return;
				setLookup({ id, group: null, error: reportGroupError(error), loading: false });
			}
		};
		void load();
		return () => controller.abort();
	}, [id, fullPath, getGitGroup, retryKey]);

	const currentLookup = !fullPath && lookup?.id === id ? lookup : null;
	const group = currentLookup?.group ?? value;

	// ics-ui-kit keeps its own last pick while `value` is undefined, so a cleared field passes null
	const selected = useMemo(() => (group ? toOption(group) : null), [group]);

	const loadOptions = useCallback(
		async (params: LoadOptionsParams): Promise<LoadOptionsResult<SearchSelectOption>> => {
			try {
				return { options: (await searchGitGroups(params)).map(toOption) };
			} catch (error) {
				if (isAbortError(error)) throw error;
				// ics-ui-kit shows the thrown error's message in the dropdown
				throw new Error(getGesErrorTitle(reportGroupError(error)));
			}
		},
		[searchGitGroups],
	);

	const selectGroup = useCallback(
		(option: SearchSelectOption | null) =>
			onChange(option ? { id: Number(option.value), fullPath: option.label } : null),
		[onChange],
	);

	const clearGroup = useCallback(() => onChange(null), [onChange]);
	const retry = useCallback(() => setRetryKey((key) => key + 1), []);

	return {
		selected,
		loadOptions,
		selectGroup,
		clearGroup,
		retry,
		error: currentLookup?.error,
		missing: Boolean(currentLookup && !currentLookup.loading && !currentLookup.error && !currentLookup.group),
	};
};

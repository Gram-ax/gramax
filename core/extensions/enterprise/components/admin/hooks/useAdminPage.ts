import { type PageParams, useAdminNavigation } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { useGuard } from "@ext/enterprise/components/admin/contexts/GuardProvider";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { adminPageDescriptors } from "@ext/enterprise/model/AdminPageModel";
import type { Page } from "@ext/enterprise/types/Page";
import { useCallback, useRef } from "react";

export type AdminNavigateFunction = <P extends Page>(
	nextPage: P,
	params?: PageParams[P],
	onNavigated?: () => void,
) => Promise<void>;

export const useAdminPage = () => {
	const { settings, globalError, reloadGlobal, ensureLoaded } = useSettings();

	const { page, pageParams, navigate } = useAdminNavigation();
	const { getGuard, showUnsavedChangesModal } = useGuard();
	const scrollContainerRef = useRef<HTMLDivElement>(null);

	const tryNavigate = useCallback<AdminNavigateFunction>(
		async <P extends Page>(nextPage: P, params?: PageParams[P], onNavigated?: () => void) => {
			if (nextPage === page) {
				onNavigated?.();
				return;
			}
			const go = () => {
				void adminPageDescriptors[nextPage]?.loader({ ensureLoaded });
				navigate(nextPage, params);
				onNavigated?.();
			};
			const currentGuard = getGuard(page);
			if (currentGuard?.hasChanges()) {
				showUnsavedChangesModal(currentGuard, go, "leave");
				return;
			}
			go();
		},
		[page, getGuard, navigate, showUnsavedChangesModal, ensureLoaded],
	);

	const retry = useCallback(async () => {
		await Promise.all([
			reloadGlobal(),
			adminPageDescriptors[page]?.loader({ ensureLoaded: (tab) => ensureLoaded(tab, true) }),
		]);
	}, [page, reloadGlobal, ensureLoaded]);

	return {
		settings,
		globalError,
		retry,
		tryNavigate,
		scrollContainerRef,
		pageParams,
		page,
	};
};

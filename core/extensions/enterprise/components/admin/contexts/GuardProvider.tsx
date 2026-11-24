import { CloseConfirmationDialog } from "@ext/enterprise/components/admin/ui-kit/CloseConfirmationDialog";
import type { Page } from "@ext/enterprise/types/Page";
import t from "@ext/localization/locale/translate";
import { createContext, type ReactNode, useCallback, useContext, useState } from "react";

export type TabGuard = {
	hasChanges: () => boolean;
	onSave: () => void | Promise<void>;
	onDiscard?: () => void | Promise<void>;
};

export type UnsavedChangesAction = "close" | "leave";

interface PendingClose {
	onDiscard: () => void | Promise<void>;
}

const leaveTexts = () => ({
	title: t("confirmation.unsaved2.leave-title"),
	description: t("confirmation.unsaved2.leave-body"),
	discardText: t("confirmation.unsaved2.leave-discard"),
});

interface GuardContextValue {
	register: (page: Page, guard: TabGuard) => void;
	unregister: (page: Page) => void;
	getGuard: (page: Page) => TabGuard | undefined;
	hasChanges: (page: Page) => boolean;
	clear: () => void;
	showUnsavedChangesModal: (
		guard: TabGuard | undefined,
		onDiscardCallback: () => void | Promise<void>,
		action?: UnsavedChangesAction,
	) => void;
}

const GuardContext = createContext<GuardContextValue | undefined>(undefined);

export function GuardProvider({ children }: { children: ReactNode }) {
	const [guards, setGuards] = useState<Map<Page, TabGuard>>(new Map());
	const [pendingClose, setPendingClose] = useState<PendingClose | null>(null);
	// Not cleared with pendingClose: the dialog keeps its texts while it fades out.
	const [action, setAction] = useState<UnsavedChangesAction>("close");

	const register = useCallback((page: Page, guard: TabGuard) => {
		setGuards((prev) => {
			const next = new Map(prev);
			next.set(page, guard);
			return next;
		});
	}, []);

	const unregister = useCallback((page: Page) => {
		setGuards((prev) => {
			const next = new Map(prev);
			next.delete(page);
			return next;
		});
	}, []);

	const getGuard = useCallback(
		(page: Page) => {
			return guards.get(page);
		},
		[guards],
	);

	const hasChanges = useCallback(
		(page: Page) => {
			return guards.get(page)?.hasChanges() ?? false;
		},
		[guards],
	);

	const clear = useCallback(() => {
		setGuards(new Map());
	}, []);

	const showUnsavedChangesModal = useCallback(
		(
			guard: TabGuard | undefined,
			onDiscardCallback: () => void | Promise<void>,
			nextAction: UnsavedChangesAction = "close",
		) => {
			setAction(nextAction);
			setPendingClose({
				onDiscard: async () => {
					await guard?.onDiscard?.();
					await onDiscardCallback();
				},
			});
		},
		[],
	);

	return (
		<GuardContext.Provider value={{ register, unregister, getGuard, hasChanges, clear, showUnsavedChangesModal }}>
			{children}
			<CloseConfirmationDialog
				{...(action === "leave" && leaveTexts())}
				isOpen={Boolean(pendingClose)}
				onClose={() => undefined}
				onDiscard={() => pendingClose?.onDiscard()}
				onOpenChange={(open) => !open && setPendingClose(null)}
			/>
		</GuardContext.Provider>
	);
}

export function useGuard() {
	const context = useContext(GuardContext);
	if (!context) {
		throw new Error("useGuard must be used within GuardProvider");
	}
	return context;
}

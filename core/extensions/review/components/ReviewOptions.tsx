import t from "@ext/localization/locale/translate";
import { useScopedItems } from "@ext/review/logic/hooks/useScopedItems";
import { markItemAsRead } from "@ext/review/logic/store/ReviewNotificationsStore";
import { useReviewStore } from "@ext/review/logic/store/ReviewStore";
import { PanelHeaderButton } from "@ui-kit/FloatingPanel";
import { useCallback } from "react";

export const ReviewOptions = () => {
	const scope = useReviewStore((s) => s.currentScope);
	const items = useReviewStore((s) => (scope === "catalog" ? s.catalogItems : s.articleItems));
	const { unreadCount } = useScopedItems(scope);

	const markAsRead = useCallback(() => {
		if (!items) return;

		items.forEach((item) => {
			markItemAsRead(item.id);
		});
	}, [items]);

	return (
		<PanelHeaderButton
			count={unreadCount}
			icon="check-check"
			label={t("editor.modes.mark-as-read")}
			onClick={markAsRead}
			size="sm"
		/>
	);
};

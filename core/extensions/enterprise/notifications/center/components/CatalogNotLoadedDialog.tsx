import useCatalogNotificationLoad from "@ext/enterprise/notifications/center/hooks/useCatalogNotificationLoad";
import type { CatalogNotLoaded } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import t from "@ext/localization/locale/translate";
import { AlertProgressConfirm } from "@ui-kit/AlertDialog";

const CatalogNotLoadedDialog = ({ value, onClose }: { value: CatalogNotLoaded; onClose: () => void }) => {
	const { item, catalogName } = value;
	const { loading, load, fallback, stop } = useCatalogNotificationLoad(value, onClose);
	const articleTitle = item.objectsCount === 1 && item.type !== "broadcast" ? item.title : undefined;

	return (
		fallback ?? (
			<AlertProgressConfirm
				cancelText={t("cancel")}
				confirmText={t(`notifications.center.catalog-not-loaded.${loading ? "loading" : "load"}`)}
				description={t(
					loading
						? "notifications.center.catalog-not-loaded.loading-description"
						: articleTitle
							? "notifications.center.catalog-not-loaded.article-description"
							: "notifications.center.catalog-not-loaded.description",
					{ catalog: item.catalogTitle ?? catalogName, article: articleTitle },
				)}
				icon="cloud-download"
				onCancel={onClose}
				onConfirm={load}
				onStop={stop}
				open
				running={loading}
				stopText={t("cancel")}
				title={t(`notifications.center.catalog-not-loaded.${loading ? "loading" : "title"}`)}
			/>
		)
	);
};

export default CatalogNotLoadedDialog;

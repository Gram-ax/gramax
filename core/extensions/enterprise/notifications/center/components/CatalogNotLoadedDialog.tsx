import useAvailableCatalogClone from "@components/HomePage/CardParts/useAvailableCatalogClone";
import type { CatalogNotLoaded } from "@ext/enterprise/notifications/center/NotificationCenterStore";
import { savePendingOpen } from "@ext/enterprise/notifications/center/pendingOpen";
import t from "@ext/localization/locale/translate";
import { Dialog, DialogContent, DialogFooterTemplate } from "@ui-kit/Dialog";
import { FormHeader } from "@ui-kit/Form";
import { useState } from "react";

const CatalogNotLoadedDialog = ({ value, onClose }: { value: CatalogNotLoaded; onClose: () => void }) => {
	const { item, catalogName } = value;
	const { start, fallback } = useAvailableCatalogClone({ name: catalogName, repo: item.resourceId });
	const [open, setOpen] = useState(true);

	const load = () => {
		savePendingOpen({ catalogName, item });
		// The fallback form, when the source is missing, lives in this component: hide the dialog, keep it mounted.
		setOpen(false);
		start();
	};

	return (
		<>
			<Dialog onOpenChange={(next) => !next && onClose()} open={open}>
				<DialogContent data-testid="notification-catalog-not-loaded">
					<FormHeader
						description={t("notifications.center.catalog-not-loaded.description")}
						icon="cloud-download"
						title={t("notifications.center.catalog-not-loaded.title", {
							catalog: item.catalogTitle ?? catalogName,
						})}
					/>
					<DialogFooterTemplate
						primaryButton={t("notifications.center.catalog-not-loaded.load")}
						primaryButtonProps={{ onClick: load, variant: "primary" }}
						secondaryButton={t("cancel")}
						secondaryButtonProps={{ onClick: onClose }}
					/>
				</DialogContent>
			</Dialog>
			{fallback}
		</>
	);
};

export default CatalogNotLoadedDialog;

import { usePublishPanel } from "@ext/git/core/GitPublish/PublishPanel/usePublishPanel";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { customToast, Toast } from "@ui-kit/Toast";
import { useEffect, useState } from "react";
import { useBroadcastForm } from "./useBroadcastForm";

export const useCatalogBroadcast = ({
	catalogName,
	activeCatalogName = catalogName,
	enabled,
	onDone,
	onCatalogChange,
	onBeforePublication,
}: {
	catalogName?: string;
	activeCatalogName?: string;
	enabled: boolean;
	onDone: () => void;
	onCatalogChange: () => void;
	onBeforePublication: (publish: () => void) => void;
}) => {
	const publish = usePublishPanel();
	const [reviewingCatalog, setReviewingCatalog] = useState<string>();
	const cancel = () => {
		form.reset();
		onDone();
	};
	const form = useBroadcastForm(enabled ? (catalogName ?? "") : "", () => {
		cancel();
		customToast(
			() => (
				<Toast
					closeAction={false}
					icon={<Icon aria-hidden icon="circle-check" />}
					size="sm"
					status="success"
					title={t("notifications.broadcast.sent")}
				/>
			),
			{ className: "w-fit! max-w-full [--width:auto]" },
		);
	});

	useEffect(() => {
		if (!reviewingCatalog) return;
		if (activeCatalogName !== reviewingCatalog) onCatalogChange();
		else if (!publish.isOpen) setReviewingCatalog(undefined);
	}, [activeCatalogName, onCatalogChange, publish.isOpen, reviewingCatalog]);

	const reviewPublication = () => {
		if (!catalogName) return;
		onBeforePublication(() => {
			form.dismissPublicationWarning();
			setReviewingCatalog(catalogName);
			publish.open();
		});
	};

	return { form, cancel, reviewPublication, reviewingPublication: !!reviewingCatalog };
};

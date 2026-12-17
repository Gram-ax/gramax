import { useRouter } from "@core/Api/useRouter";
import { RequestStatus, useApi } from "@core-ui/hooks/useApi";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { BroadcastCatalog } from "@ext/enterprise/notifications/broadcast/types";
import { useCatalogBroadcast } from "@ext/enterprise/notifications/broadcast/useCatalogBroadcast";
import { PUBLISH_PANEL_ID } from "@ext/git/core/GitPublish/PublishPanel/constants";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Dialog } from "@ui-kit/Dialog";
import { Field } from "@ui-kit/Field";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { Loader } from "@ui-kit/Loader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useEffect, useState } from "react";
import BroadcastFormContent from "./BroadcastFormContent";

export default function BroadcastDialog({ onClose }: { onClose: () => void }) {
	const router = useRouter();
	const activeCatalogName = useCatalogPropsStore((s) => s.data?.name);
	const publishPanelReady = useFloatingPanelStore((s) => !!s.panels[PUBLISH_PANEL_ID]);
	const {
		data: catalogs,
		status,
		call,
	} = useApi<BroadcastCatalog[]>({
		auto: true,
		opts: { consumeError: true },
		url: (api) => api.getBroadcastCatalogs(),
	});
	const [selectedCatalogName, setSelectedCatalogName] = useState(activeCatalogName);
	const catalog = catalogs?.find(({ name }) => name === selectedCatalogName);
	const [waitingForPublication, setWaitingForPublication] = useState(false);
	const { form, cancel, reviewPublication, reviewingPublication } = useCatalogBroadcast({
		catalogName: catalog?.name,
		activeCatalogName,
		enabled: !!catalog,
		onDone: onClose,
		onCatalogChange: onClose,
		onBeforePublication: (publish) => publish(),
	});

	useEffect(() => {
		if (!waitingForPublication || catalog?.name !== activeCatalogName || !publishPanelReady) return;
		setWaitingForPublication(false);
		reviewPublication();
	}, [activeCatalogName, catalog, publishPanelReady, reviewPublication, waitingForPublication]);

	const selectCatalog = (name: string) => {
		if (name === selectedCatalogName || !catalogs?.some((item) => item.name === name)) return;
		setWaitingForPublication(false);
		form.reset();
		form.set.title(form.fields.title);
		form.set.body(form.fields.body);
		setSelectedCatalogName(name);
	};

	const openPublication = () => {
		if (!catalog) return;
		if (catalog.name === activeCatalogName && publishPanelReady) {
			reviewPublication();
			return;
		}
		setWaitingForPublication(true);
		void router.pushPath(catalog.pathname);
	};

	const catalogPicker =
		status === RequestStatus.Error ? (
			<div className="flex flex-col items-start gap-3" role="alert">
				<p>{t("notifications.broadcast.catalogs-error")}</p>
				<Button onClick={() => void call()} variant="outline">
					{t("try-again")}
				</Button>
			</div>
		) : !catalogs ? (
			<div role="status">
				<Loader size="sm">{t("notifications.broadcast.catalogs-loading")}</Loader>
			</div>
		) : !catalogs.length ? (
			<p role="status">{t("notifications.broadcast.catalogs-empty")}</p>
		) : (
			<Field
				control={({ id }) => (
					<Select disabled={form.sending} onValueChange={selectCatalog} value={catalog?.name ?? ""}>
						<SelectTrigger className="w-full min-w-0 text-start" id={id}>
							{catalog ? (
								<TextOverflowTooltip
									className="block! min-w-0 flex-1 text-ellipsis! text-fade-none"
									tooltipClassName="break-words"
								>
									{catalog.title}
								</TextOverflowTooltip>
							) : (
								<SelectValue placeholder={t("notifications.broadcast.choose-catalog")} />
							)}
						</SelectTrigger>
						<SelectContent
							className="w-(--radix-select-trigger-width) min-w-0 [&>[data-radix-select-viewport]]:min-w-0"
							position="popper"
						>
							{catalogs.map(({ name, title }) => (
								<SelectItem
									className="pr-8 [&>span:last-child]:min-w-0"
									key={name}
									textValue={title}
									value={name}
								>
									<TextOverflowTooltip className="block">{title}</TextOverflowTooltip>
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
				layout="vertical"
				required
				title={t("notifications.broadcast.catalog")}
			/>
		);

	return (
		<Dialog onOpenChange={(open) => !open && !form.sending && cancel()} open={!reviewingPublication}>
			<BroadcastFormContent
				catalogPicker={catalogPicker}
				catalogSelected={!!catalog}
				form={form}
				onCancel={cancel}
				onReviewPublication={openPublication}
			/>
		</Dialog>
	);
}

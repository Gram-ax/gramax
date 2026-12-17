import { EventHistory, type EventHistoryItem } from "@components/Molecules/EventHistory";
import type { StaticSiteEventRecord } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { Button, IconButton } from "@ui-kit/Button";
import { DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { useState } from "react";
import { useStaticSiteHistory } from "../hooks/useStaticSiteHistory";

interface StaticSiteHistoryProps {
	resourceId: string;
	scopePath: string;
}

const toHistoryItem = (event: StaticSiteEventRecord): EventHistoryItem => ({
	key: event.id,
	who: event.actor?.name || event.actor?.email || undefined,
	what: t(
		`catalog.share.web-publish.history.events.${event.type}`,
		event.branch ? { branch: event.branch } : undefined,
	),
	at: new Date(event.createdAt),
});

const StaticSiteHistoryContent = ({ resourceId, scopePath, open }: StaticSiteHistoryProps & { open: boolean }) => {
	const { load, reload } = useStaticSiteHistory(resourceId, scopePath, open);
	const title = t("catalog.share.web-publish.history.title");

	if (load.status === "idle" || load.status === "loading") {
		return (
			<EventHistory title={title}>
				<div className="flex justify-center py-4">
					<Loader size="sm" />
				</div>
			</EventHistory>
		);
	}

	if (load.status === "error") {
		return (
			<EventHistory title={title}>
				<div className="space-y-2 text-xs" role="alert">
					<p className="text-muted">{t("catalog.share.web-publish.history.load-error")}</p>
					<Button onClick={() => void reload()} size="sm" type="button" variant="outline">
						{t("catalog.share.retry-load")}
					</Button>
				</div>
			</EventHistory>
		);
	}

	return (
		<EventHistory
			empty={<p className="text-sm text-muted">{t("catalog.share.web-publish.history.empty")}</p>}
			items={load.events.map(toHistoryItem)}
			title={title}
		/>
	);
};

export const StaticSiteHistoryButton = ({ resourceId, scopePath }: StaticSiteHistoryProps) => {
	const [open, setOpen] = useState(false);

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
				<IconButton
					aria-label={t("catalog.share.web-publish.history.title")}
					className="shrink-0 text-muted-foreground"
					icon="history"
					size="sm"
					type="button"
					variant="ghost"
				/>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-80 p-0">
				<StaticSiteHistoryContent open={open} resourceId={resourceId} scopePath={scopePath} />
			</PopoverContent>
		</Popover>
	);
};

export const StaticSiteHistorySubMenu = ({ resourceId, scopePath }: StaticSiteHistoryProps) => {
	const [open, setOpen] = useState(false);

	return (
		<DropdownMenuSub onOpenChange={setOpen}>
			<DropdownMenuSubTrigger onClick={(e) => e.stopPropagation()}>
				<Icon icon="history" />
				{t("catalog.share.web-publish.history.title")}
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent className="w-80 p-0" sideOffset={8}>
				<StaticSiteHistoryContent open={open} resourceId={resourceId} scopePath={scopePath} />
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
};

import { classNames } from "@components/libs/classNames";
import { IconButton } from "@ui-kit/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { useState } from "react";
import { topMenuItemClassName } from "./const";
import { HomeStatusNotification } from "./HomeStatusNotification";
import { HOME_STATUS_ICONS, type HomeStatus } from "./homeStatus";

const summaryOf = (statuses: HomeStatus[]) => {
	if (statuses.some(({ kind }) => kind === "error")) return "error";
	if (statuses.some(({ kind }) => kind === "warning")) return "warning";
	return "loading";
};

export const HomeStatusPopover = ({ statuses }: { statuses: HomeStatus[] }) => {
	const [open, setOpen] = useState(false);
	const summary = summaryOf(statuses);
	const { icon, className, iconClassName } = HOME_STATUS_ICONS[summary];

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
				<IconButton
					aria-busy={summary === "loading"}
					aria-label={statuses.map(({ title }) => title).join(". ")}
					className={classNames("p-2", {}, [className, topMenuItemClassName])}
					data-status={summary}
					data-testid="home-status"
					icon={icon}
					iconClassName={classNames("h-5 w-5 stroke-[1.6]", {}, [iconClassName])}
					size="lg"
					variant="ghost"
				/>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className="max-h-[var(--radix-popover-content-available-height)] w-[30rem] max-w-[calc(100vw-1rem)] space-y-2 overflow-y-auto border-0 bg-transparent p-1 shadow-none"
				data-testid="home-status-details"
				side="bottom"
				sideOffset={8}
			>
				{statuses.map((status) => (
					<HomeStatusNotification key={status.title} onClose={() => setOpen(false)} status={status} />
				))}
			</PopoverContent>
		</Popover>
	);
};

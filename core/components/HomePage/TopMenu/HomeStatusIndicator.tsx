import { useAvailableCatalogsStatus } from "@components/HomePage/AvailableCatalogs/useAvailableCatalogsStatus";
import { topMenuItemClassName } from "@components/HomePage/TopMenu/const";
import { classNames } from "@components/libs/classNames";
import { useWorkspaceToolsStatus } from "@ext/workspaceTools/components";
import { Button, IconButton } from "@ui-kit/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import type { HomeStatus } from "./homeStatus";

const summaryOf = (statuses: HomeStatus[]) => {
	if (statuses.some(({ kind }) => kind === "error")) return "error";
	if (statuses.some(({ kind }) => kind === "warning")) return "warning";
	return "loading";
};

const ICON = {
	loading: { icon: "loader-circle", className: "", iconClassName: "animate-spin motion-reduce:animate-none" },
	warning: { icon: "triangle-alert", className: "text-status-warning", iconClassName: "" },
	error: { icon: "alert-circle", className: "text-status-error", iconClassName: "" },
} as const;

/** The one status slot of the home top menu: what is loading and what failed, whoever reports it. */
export const HomeStatusIndicator = () => {
	const statuses = [useAvailableCatalogsStatus(), useWorkspaceToolsStatus()].filter((status) => status !== null);
	if (!statuses.length) return null;

	const summary = summaryOf(statuses);
	const { icon, className, iconClassName } = ICON[summary];

	return (
		<Popover>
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
			<PopoverContent className="w-80 space-y-3 text-sm" data-testid="home-status-details">
				{statuses.map(({ kind, title, text, hint, retry }) => (
					<div className="space-y-1" data-kind={kind} key={title}>
						<div className="font-semibold">{title}</div>
						{text && <div>{text}</div>}
						{hint && <div>{hint}</div>}
						{retry && (
							<Button onClick={retry.run} size="sm" variant="outline">
								{retry.label}
							</Button>
						)}
					</div>
				))}
			</PopoverContent>
		</Popover>
	);
};

import { cn } from "@core-ui/utils/cn";
import {
	type StickyHeaderContent,
	useAdminHeaderStore,
} from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import { ConnectionErrorBadge } from "@ext/enterprise/components/admin/ui-kit/ConnectionErrorBadge";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { SectionHeader, SettingsFooter, useIsSettingsPhone } from "@ui-kit/SettingsWindow";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ReactNode, useSyncExternalStore } from "react";

const useHeaderContent = () => {
	const store = useAdminHeaderStore();
	return useSyncExternalStore(store.subscribe, store.getContent, store.getContent);
};

/** The filters and buttons a section puts next to its name. */
export const AdminHeaderActions = () => {
	const content = useHeaderContent();

	return (
		<ComponentVariantProvider variant="glass">
			<div className="flex items-center gap-2">
				<ConnectionErrorBadge alert={content?.alert} />
				{content?.actions}
			</div>
		</ComponentVariantProvider>
	);
};

const CompactHeaderActions = ({ content }: { content: StickyHeaderContent }) => {
	const { compactAction, actions } = content;

	if (compactAction)
		return (
			<Tooltip>
				<TooltipContent>{compactAction.label}</TooltipContent>
				<TooltipTrigger asChild>
					<IconButton
						aria-label={compactAction.label}
						disabled={compactAction.disabled}
						icon={compactAction.icon}
						onClick={compactAction.onClick}
						type="button"
					/>
				</TooltipTrigger>
			</Tooltip>
		);

	if (!actions) return null;

	return (
		<Popover>
			<PopoverTrigger asChild>
				<IconButton aria-label={t("actions")} icon="ellipsis" type="button" variant="outline" />
			</PopoverTrigger>
			<PopoverContent align="end" className="flex w-auto flex-col items-stretch gap-3 p-3">
				<ComponentVariantProvider variant="glass">{actions}</ComponentVariantProvider>
			</PopoverContent>
		</Popover>
	);
};

interface AdminHeaderOutletProps {
	description?: ReactNode;
	title?: ReactNode;
	titlePrefix?: ReactNode;
	extraActions?: ReactNode;
}

export const AdminHeaderOutlet = ({ description, title, titlePrefix, extraActions }: AdminHeaderOutletProps) => {
	const content = useHeaderContent();
	const isPhone = useIsSettingsPhone();

	if (!content) return null;

	const resolvedTitle =
		title ??
		(!content.hideTitlePrefix && titlePrefix ? (
			<>
				{titlePrefix}
				{content.title}
			</>
		) : (
			content.title
		));

	return (
		<div className={cn("flex flex-row items-start justify-between gap-4", content.className)}>
			<SectionHeader
				description={description}
				inTopBar
				title={resolvedTitle}
				titleClassName={content.titleClassName}
			/>
			{isPhone ? (
				<div className="flex shrink-0 items-center gap-2">
					<ConnectionErrorBadge alert={content.alert} />
					<CompactHeaderActions content={content} />
					{extraActions}
				</div>
			) : (
				<div className="flex shrink-0 items-center gap-2">
					<AdminHeaderActions />
					{extraActions}
				</div>
			)}
		</div>
	);
};

export const AdminFooterOutlet = () => {
	const content = useHeaderContent();

	if (!content?.footer) return null;

	return <SettingsFooter primaryButton={content.footer} />;
};

import { cn } from "@core-ui/utils/cn";
import { ScrollContainerProvider } from "@ext/enterprise/components/admin/contexts/ScrollContainerContext";
import { ConfigStorageBanner } from "@ext/enterprise/components/admin/modal/ConfigStorageBanner";
import { PageRenderer } from "@ext/enterprise/components/admin/modal/PageRenderer";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import type { GesErrorCode } from "@ext/enterprise/errors/GesError";
import { adminPageDescriptors } from "@ext/enterprise/model/AdminPageModel";
import { Page } from "@ext/enterprise/types/Page";
import { SettingsScrollArea } from "@ui-kit/SettingsWindow";
import { useState } from "react";

interface AdminPageContentProps {
	page: Page;
	globalError: GesErrorCode | null;
	onRetry: () => void;
}

export const AdminPageContent = ({ page, globalError, onRetry }: AdminPageContentProps) => {
	const [scrollContainer, setScrollContainer] = useState<HTMLDivElement | null>(null);
	const { fullscreen: isFullHeight } = adminPageDescriptors[page] ?? {};
	const content = (
		<>
			<div className="shrink-0 empty:hidden">
				<ConfigStorageBanner />
			</div>
			<div className={cn("flex flex-1 flex-col", isFullHeight && "min-h-0")}>
				{globalError && page !== Page.ABOUT ? (
					<TabErrorBlock code={globalError} onRetry={onRetry} />
				) : (
					<PageRenderer page={page} />
				)}
			</div>
		</>
	);

	return (
		<ScrollContainerProvider container={scrollContainer}>
			{isFullHeight ? (
				<div
					className="flex min-h-0 flex-1 flex-col gap-6 overflow-hidden px-5 pb-4 pt-3"
					ref={setScrollContainer}
				>
					{content}
				</div>
			) : (
				<SettingsScrollArea ref={setScrollContainer}>{content}</SettingsScrollArea>
			)}
		</ScrollContainerProvider>
	);
};

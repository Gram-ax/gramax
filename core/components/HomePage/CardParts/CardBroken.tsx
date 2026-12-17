import { useDismissableToast } from "@components/Atoms/DismissableToast";
import useCloneRetry from "@components/HomePage/CardParts/useCloneRetry";
import { useApi } from "@core-ui/hooks/useApi";
// biome-ignore lint/style/noRestrictedImports: pre-existing @emotion/styled import; the Tailwind migration is not this change's scope
import styled from "@emotion/styled";
import type { RemoteProgressPercentage } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { Loader } from "@ui-kit/Loader";
import { ProgressBlockTemplate } from "@ui-kit/Progress";
import type { HTMLAttributes } from "react";

export type CloneProgressProps = {
	name: string;
	progress: RemoteProgressPercentage;
	isCancel?: boolean;
	setIsCancel?: (isCancel: boolean) => void;
	className?: string;
};

export type CardBrokenProps = { link: CatalogLink } & HTMLAttributes<HTMLDivElement>;

const CardBroken = ({ link, ...props }: CardBrokenProps) => {
	const { dismiss, show } = useDismissableToast({
		title: t("catalog.delete.progress"),
		closeAction: false,
		focus: "medium",
		size: "sm",
		status: "info",
		primaryAction: <Loader size="md" />,
	});

	const { call: removeCatalog } = useApi({
		url: (api) => api.removeCatalog(link.name),
		onStart: show,
		onDone: refreshPage,
		onFinally: () => dismiss.current?.(),
	});

	const { canCloneAgain, retry } = useCloneRetry(link);

	return (
		<div
			{...props}
			onClick={(ev) => {
				ev.stopPropagation();
				ev.preventDefault();
			}}
		>
			<ProgressBlockTemplate
				data-qa="loader"
				onCancel={() => removeCatalog()}
				onRetry={canCloneAgain ? retry : undefined}
				size="sm"
				title={t("git.clone.error.title")}
				value={42}
			/>
		</div>
	);
};

export default styled(CardBroken)`
	span {
		font-size: 11px !important;
		color: hsl(var(--status-error)) !important;
		font-weight: 400 !important;
	}

	width: 100%;
`;

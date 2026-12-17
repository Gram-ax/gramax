import isMobileService from "@core-ui/ContextServices/isMobileService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
// biome-ignore lint/style/noRestrictedImports: Existing styles, unchanged by the API store migration.
import styled from "@emotion/styled";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import { FragmentLinkHoverTooltip } from "@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverTooltip";
import type { FragmentLinkAttributes } from "@ext/markdown/elements/fragment-link/render/model/fragmentLink";
import { type ReactNode, useRef } from "react";

interface FragmentLinkProps extends FragmentLinkAttributes {
	children?: ReactNode;
	className?: string;
}

const FragmentLink = styled(({ id, type, branch, material, reference, children, className }: FragmentLinkProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const catalogProps = useCatalogPropsStore((state) => state.data);
	const pageDataContext = PageDataContextService.value;
	const isMobile = isMobileService.value;
	const tooltipRef = useRef<FragmentLinkHoverTooltip | null>(null);
	const scope = getFragmentScope(type) ?? reference?.scope;

	const onMouseEnter = (event: React.MouseEvent<HTMLSpanElement>) => {
		if (isMobile) return;
		const el = event.currentTarget as HTMLElement;
		if (
			tooltipRef.current?.element === el &&
			tooltipRef.current.fragmentId === id &&
			tooltipRef.current.scope === scope
		)
			return;
		tooltipRef.current?.closeComponent();
		const tooltip = new FragmentLinkHoverTooltip(document.body, apiUrlCreator, pageDataContext, catalogProps);
		tooltip.onDestroy = () => {
			tooltipRef.current = null;
		};
		tooltip.setFragmentId(id, apiUrlCreator, scope);
		tooltip.setComponent(el);
		tooltipRef.current = tooltip;
	};

	return (
		<span className={className} data-qa="fragment-link">
			<span
				className="fragmentLinkText"
				data-fragment-branch={branch || undefined}
				data-fragment-link={id}
				data-fragment-type={type || undefined}
				data-material-kind={material?.kind}
				data-material-owner={material?.owner}
				data-material-path={material?.path}
				data-material-reference-id={reference?.id}
				data-material-reference-looked-up-in={reference?.lookedUpIn}
				data-material-reference-scope={reference ? (reference.scope ?? "") : undefined}
				onMouseEnter={onMouseEnter}
			>
				{children}
			</span>
		</span>
	);
})`
	.fragmentLinkText {
		border-bottom: 1px dotted var(--color-article-text);
		cursor: help;
	}
`;

export default FragmentLink;

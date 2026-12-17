import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import isNavigatorAvailable from "@core-ui/isNavigatorAvailable";
import useGetHref from "@core-ui/useGetHref";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
// biome-ignore lint/style/noRestrictedImports: pre-existing @emotion/styled import; the Tailwind migration is not this change's scope
import styled from "@emotion/styled";
import { TOC_HEADING_ATTRIBUTE } from "@ext/navigation/article/logic/scanTocItems";
import { Icon } from "@ui-kit/Icon";
import React, { type MouseEvent, type ReactNode, useCallback } from "react";

export interface HeaderProps {
	level: number;
	id?: string;
	children?: ReactNode;
	copyLinkIcon?: boolean;
	className?: string;
	dataQa?: string;
	isPrint?: boolean;
	isTocHeading?: boolean;
}

const Header = (props: HeaderProps) => {
	const { level, id, children, className, dataQa, copyLinkIcon = true, isPrint, isTocHeading = false } = props;
	const copyAllowed = isNavigatorAvailable();
	const hash = id ? `#${id}` : "";
	const href = useGetHref(hash);
	const articleProps = ArticlePropsService.value;

	const onClickHandler = useCallback(
		(e: MouseEvent<HTMLAnchorElement>) => {
			if (!copyAllowed) return;
			e.preventDefault();
			const clipboardLink = window.location.origin + window.location.pathname + hash;
			void tryCopyToClipboard(clipboardLink);
		},
		[copyAllowed, hash],
	);

	const headerId = !isPrint ? id : articleProps.logicPath + hash;

	const header = (
		<>
			{children}
			{copyLinkIcon && !!children && (
				<a className="anchor" contentEditable={false} data-mdignore={true} href={href} onClick={onClickHandler}>
					<Icon className="link-icon" icon="link" size="em" />
				</a>
			)}
		</>
	);

	return React.createElement(
		`h${level}`,
		{ id: headerId, className, "data-qa": dataQa, [TOC_HEADING_ATTRIBUTE]: isTocHeading ? "" : undefined },
		header,
	);
};

const getFontSize = (level: number) => {
	return {
		1: "2em",
		2: "1.6em",
		3: "1.3em",
		4: "1.1em",
		5: "1em",
		6: "1em",
	}[level];
};

const getLineHeight = (level: number) => {
	return {
		1: "1.3",
		2: "1.5",
		3: "1.6",
		4: "1.6",
	}[level];
};

export default styled(Header)`
	${({ level }) => {
		return `
		font-size: ${getFontSize(level) ?? "1em"};
		font-weight: ${level === 1 ? "700" : "400"};
		line-height: ${getLineHeight(level) ?? "1.6"};
		`;
	}}

	:hover > a.anchor {
		opacity: 0.5;
	}
	:hover > a.anchor:hover {
		opacity: 1;
		text-decoration: none;
	}

	/* The icon takes no room in the line, so a title that fills it cannot push the icon onto a line of its own.
	   A no-break character before an atomic inline is not enough: \`overflow-wrap: break-word\` of the article
	   still breaks there once the word and the icon together are wider than the line. */
	> a.anchor {
		opacity: 0;
		line-height: inherit;
		display: inline-block;
		width: 0;
		white-space: nowrap;
		user-select: none;
		color: var(--color-article-text) !important;
	}

	sup {
		a.anchor {
			font-weight: inherit;
			color: var(--color-link);
		}
	}
`;

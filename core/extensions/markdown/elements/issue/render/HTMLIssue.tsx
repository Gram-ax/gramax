import getIssueLink from "@ext/markdown/elements/issue/logic/getIssueLink";
import type HTMLComponents from "../../../core/render/components/getComponents/HTMLComponents";

export interface HTMLIssueProps {
	id: string;
}

const HTMLIssue = (html: HTMLComponents) => {
	return (props: HTMLIssueProps) => {
		const href = getIssueLink(props.id);
		const newHref = href.startsWith("http") || href.startsWith("#") ? href : html.getApiArticleResource(href);
		return (
			<a data-component="issue" href={newHref}>
				{props.id}
			</a>
		);
	};
};

export default HTMLIssue;

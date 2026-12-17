import assert from "assert";
import matter from "gray-matter";
import * as yaml from "js-yaml";
import type { ArticleAdapter, ArticleAdapterContext } from "./adapter";

export type AgentDocumentProps = Record<string, unknown>;

const EDITABLE_PROPS = new Set(["title", "order", "properties"]);

export class PropsAdapter implements ArticleAdapter {
	async expandToAgentView(content: string, context: ArticleAdapterContext): Promise<string> {
		const serializedProps = PropsAdapter._serializeEditableProps(context);
		if (!serializedProps.trim()) return content;
		return `---\n${serializedProps}---\n${content}`;
	}

	async applyAgentViewToStorage(agentMarkdown: string, context: ArticleAdapterContext): Promise<string> {
		const { props, content } = PropsAdapter._splitAgentView(agentMarkdown);
		if (context.copyWrite) {
			assert(
				props.order === undefined || (typeof props.order === "number" && Number.isFinite(props.order)),
				"order must be a finite number",
			);
			const nextProps: AgentDocumentProps = {
				title: props.title,
				properties: Array.isArray(props.properties) && !props.properties.length ? undefined : props.properties,
				...(props.order !== undefined ? { order: props.order } : {}),
			};
			context.copyWrite.props = nextProps;
			const current = context.item.props as AgentDocumentProps;
			context.propsChanged ||= Object.entries(nextProps).some(
				([key, value]) => yaml.dump(value) !== yaml.dump(current[key]),
			);
			return content;
		}
		const ru = context.app.resourceUpdaterFactory.withContext(context.catalog.ctx)(context.catalog);
		const { order, ...restProps } = props;
		if (order !== undefined) {
			assert(typeof order === "number" && Number.isFinite(order), "order must be a finite number");
			await context.item.setOrder(order);
			await context.item.parent?.sortItems("no-sort");
		}
		const before = PropsAdapter._serializeEditableProps(context);
		await context.item.updateProps({ ...restProps, logicPath: context.item.logicPath }, ru, context.catalog.deref);
		context.propsChanged ||= PropsAdapter._serializeEditableProps(context) !== before;
		return content;
	}

	static splitFrontmatter(agentMarkdown: string): { frontmatter: string; body: string } {
		const end = agentMarkdown.startsWith("---\n") ? agentMarkdown.indexOf("\n---\n", 3) : -1;
		if (end === -1) return { frontmatter: "", body: agentMarkdown };
		return { frontmatter: agentMarkdown.slice(0, end + 5), body: agentMarkdown.slice(end + 5) };
	}

	private static _serializeEditableProps(context: ArticleAdapterContext): string {
		const props = context.item.props as AgentDocumentProps;
		const editableProps = Object.fromEntries(Object.entries(props).filter(([key]) => EDITABLE_PROPS.has(key)));
		return yaml.dump(editableProps, { quotingType: '"' });
	}

	private static _splitAgentView(markdown: string): { props: AgentDocumentProps; content: string } {
		let parsed: matter.GrayMatterFile<string>;
		try {
			parsed = matter(markdown, {});
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			assert(false, `Invalid frontmatter: ${msg}`);
		}
		const props = Object.fromEntries(Object.entries(parsed.data).filter(([key]) => EDITABLE_PROPS.has(key)));
		return { props, content: parsed.content };
	}
}

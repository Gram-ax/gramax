import Table from "@ext/markdown/elements/table/render/components/Table";
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";

jest.mock("@components/StickyWrapper/StickyTableWrapper", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({
		children,
		"data-wrapper": dataWrapper,
		disableWrapper,
	}: {
		children: ReactNode;
		"data-wrapper"?: string;
		disableWrapper?: boolean;
	}) => (
		<div className="sticky-table-wrapper" data-sticky-wrapper="">
			<div className="width-wrapper-container">
				<div
					className="width-wrapper"
					data-disable-wrapper={String(Boolean(disableWrapper))}
					data-wrapper={dataWrapper}
				>
					{children}
				</div>
			</div>
		</div>
	),
}));

jest.mock("@ext/markdown/elements/table/render/components/FilterAndSort/useFilterAndSortRender", () => ({
	useFilterAndSortRender: () => ({
		active: { filter: false, sort: false },
		aggregation: [],
		tableData: { rows: [] },
	}),
}));

jest.mock("@ext/markdown/elements/table/render/components/TableWrapper", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <div data-table-wrapper="">{children}</div>,
}));

jest.mock("@ext/markdown/elements/table/edit/components/Helpers/AggregationFooter", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

jest.mock("@ext/markdown/elements/table/edit/components/Helpers/ColGroup", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

const sampleTable = () => (
	<Table>
		<tbody>
			<tr>
				<td>cell</td>
			</tr>
		</tbody>
	</Table>
);

const isWrapperDisabled = (container: HTMLElement) =>
	container.querySelector('[data-wrapper="table"]')?.getAttribute("data-disable-wrapper") === "true";

describe("Table width wrapper eligibility", () => {
	afterEach(cleanup);

	test("enables the wide wrapper for a direct article table", () => {
		const { container } = render(<article>{sampleTable()}</article>);
		expect(isWrapperDisabled(container)).toBe(false);
	});

	test("enables the wide wrapper for a table in a top-level fragment in read mode", () => {
		const { container } = render(
			<article>
				<div data-component="fragment">{sampleTable()}</div>
			</article>,
		);
		expect(isWrapperDisabled(container)).toBe(false);
	});

	test("enables the wide wrapper for a table in nested top-level fragments in read mode", () => {
		const { container } = render(
			<article>
				<div data-component="fragment">
					<div data-component="fragment">{sampleTable()}</div>
				</div>
			</article>,
		);
		expect(isWrapperDisabled(container)).toBe(false);
	});

	test("enables the wide wrapper for a table in a top-level fragment in the editor", () => {
		const { container } = render(
			<div className="tiptap ProseMirror">
				<div className="react-renderer node-fragment">
					<div data-node-view-wrapper="">
						<div className="block-comment-view">
							<div data-component="fragment">{sampleTable()}</div>
						</div>
					</div>
				</div>
			</div>,
		);
		expect(isWrapperDisabled(container)).toBe(false);
	});

	test("enables the wide wrapper for a table in nested fragments in the editor", () => {
		const { container } = render(
			<div className="tiptap ProseMirror">
				<div className="react-renderer node-fragment">
					<div data-node-view-wrapper="">
						<div className="block-comment-view">
							<div data-component="fragment">
								<div data-component="fragment">{sampleTable()}</div>
							</div>
						</div>
					</div>
				</div>
			</div>,
		);
		expect(isWrapperDisabled(container)).toBe(false);
	});

	test("keeps the wide wrapper disabled for a table inside a note inside a fragment", () => {
		const { container } = render(
			<article>
				<div data-component="fragment">
					<div className="admonition" data-component="note">
						<div className="admonition-content">{sampleTable()}</div>
					</div>
				</div>
			</article>,
		);
		expect(isWrapperDisabled(container)).toBe(true);
	});

	test("keeps the wide wrapper disabled for a fragment inside a note in read mode", () => {
		const { container } = render(
			<article>
				<div className="admonition" data-component="note">
					<div className="admonition-content">
						<div className="paragraph">
							<div data-component="fragment">{sampleTable()}</div>
						</div>
					</div>
				</div>
			</article>,
		);
		expect(isWrapperDisabled(container)).toBe(true);
	});

	test("keeps the wide wrapper disabled for a fragment inside a note in the editor", () => {
		const { container } = render(
			<div className="tiptap ProseMirror">
				<div className="react-renderer node-note">
					<div data-node-view-wrapper="">
						<div className="admonition" data-component="note">
							<div className="admonition-content">
								<div data-node-view-wrapper="">
									<div className="react-renderer node-fragment">
										<div data-node-view-wrapper="">
											<div className="block-comment-view">
												<div data-component="fragment">{sampleTable()}</div>
											</div>
										</div>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>,
		);
		expect(isWrapperDisabled(container)).toBe(true);
	});

	test("keeps the wide wrapper disabled for a fragment rendered inside a tooltip preview", () => {
		const { container } = render(
			<div className="article tooltip-size">
				<div data-component="fragment">{sampleTable()}</div>
			</div>,
		);
		expect(isWrapperDisabled(container)).toBe(true);
	});
});

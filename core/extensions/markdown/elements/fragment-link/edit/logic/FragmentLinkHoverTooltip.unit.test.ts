import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { FragmentLinkHoverTooltip } from "@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverTooltip";

const spyUpdateProps = (tooltip: FragmentLinkHoverTooltip) =>
	jest
		.spyOn(tooltip as unknown as { updateProps: (props: Record<string, unknown>) => void }, "updateProps")
		.mockImplementation(() => {});

describe("FragmentLinkHoverTooltip", () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});

	test("passes scope to getFragmentRenderData and resourceScope to ArticleLinkTooltip", () => {
		const apiUrlCreator = new ApiUrlCreator("", "docs", "docs/a.md");
		const tooltip = new FragmentLinkHoverTooltip(document.body, apiUrlCreator, null);
		const updateProps = spyUpdateProps(tooltip);

		tooltip.setFragmentId("req", apiUrlCreator, "workspace");

		expect(tooltip.fragmentId).toBe("req");
		expect(tooltip.scope).toBe("workspace");
		const [props] = updateProps.mock.calls.at(-1);
		expect(String(props.url)).toBe(apiUrlCreator.getFragmentRenderData("req", "workspace").toString());
		expect(String(props.url)).toContain("scope=workspace");
		expect(props.resourceItemId).toBe("req");
		expect(props.resourceProviderType).toBe("fragment");
		expect(props.resourceScope).toBe("workspace");
	});

	test("omits scope when not provided", () => {
		const apiUrlCreator = new ApiUrlCreator("", "docs", "docs/a.md");
		const tooltip = new FragmentLinkHoverTooltip(document.body, apiUrlCreator, null);
		const updateProps = spyUpdateProps(tooltip);

		tooltip.setFragmentId("local", apiUrlCreator);

		expect(tooltip.scope).toBeUndefined();
		const [props] = updateProps.mock.calls.at(-1);
		expect(String(props.url)).toBe(apiUrlCreator.getFragmentRenderData("local").toString());
		expect(String(props.url)).not.toContain("scope=");
		expect(props.resourceScope).toBeUndefined();
	});
});

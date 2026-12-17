import { useAvailableCatalogsStore } from "@components/HomePage/AvailableCatalogs/availableCatalogsStore";
import { useAvailableCatalogsContext } from "@components/HomePage/AvailableCatalogs/useAvailableCatalogsContext";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { withApi } from "@sb/harness";
import { withHomePage } from "@sb/homePage";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { HomeStatusIndicator } from "./HomeStatusIndicator";

const meta = {
	title: "core/HomePage/TopMenu/HomeStatusIndicator",
	component: HomeStatusIndicator,
	parameters: { layout: "padded" },
	decorators: [
		withHomePage(),
		withApi({ "enterprise/refreshAvailableCatalogs": () => ({ status: "error", changed: false }) }),
	],
} satisfies Meta<typeof HomeStatusIndicator>;

export default meta;
type Story = StoryObj<typeof meta>;

const CatalogsErrorIndicator = () => {
	const contextKey = useAvailableCatalogsContext();
	useAvailableCatalogsStore.setState({ status: "error", contextKey });
	return <HomeStatusIndicator />;
};

const CatalogsErrorStand = () => {
	const context = PageDataContextService.value;
	return (
		<PageDataContextService.Provider
			value={{
				...context,
				user: { info: { name: "Demo", mail: "demo@example.test", id: "demo" }, isGuest: false },
				conf: { ...context.conf, enterpriseCloud: { enabled: true, url: "https://ges.example.test" } },
			}}
		>
			<div className="flex min-h-64 justify-center pt-4">
				<div>
					<CatalogsErrorIndicator />
				</div>
			</div>
		</PageDataContextService.Provider>
	);
};

export const CatalogsError: Story = {
	render: () => <CatalogsErrorStand />,
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
	},
};

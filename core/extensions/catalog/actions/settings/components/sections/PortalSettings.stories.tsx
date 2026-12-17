import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import { DialogShell } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useForm } from "react-hook-form";
import { PortalSettings } from "./PortalSettings";

const PortalSection = ({ portal }: { portal: FormData["portal"] }) => {
	const form = useForm<FormData>({ defaultValues: { portal } });
	return (
		<DialogShell>
			<div className="flex h-[22rem] w-[40rem] flex-col">
				<PortalSettings form={form} />
			</div>
		</DialogShell>
	);
};

const meta = {
	title: "core/extensions/catalog/actions/settings/sections/PortalSettings",
	component: PortalSection,
	parameters: { layout: "centered" },
} satisfies Meta<typeof PortalSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllOn: Story = { args: { portal: { rating: true, comments: true, download: true } } };

export const RatingOff: Story = { args: { portal: { rating: false, comments: true, download: true } } };

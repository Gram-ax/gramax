import GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import { type ErrorSample, errorCatalog } from "@sb/errorCatalog";
import { DialogShell } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Alert, AlertDescription } from "@ui-kit/Alert";
import { Badge } from "@ui-kit/Badge";
import { InlineCode } from "@ui-kit/InlineCode";

const noop = () => {};

/** `GetErrorComponent` calls the component as a function, so its hooks live here; `key` remounts on switch. */
const CatalogEntry = ({ sample }: { sample: ErrorSample }) => (
	<>{GetErrorComponent({ error: sample.build(), onCancelClick: noop })}</>
);

/** Sits above the overlay, at the bottom so it never covers a tall dialog's header. */
const SampleNote = ({ sample }: { sample: ErrorSample }) => (
	<div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center p-4">
		<Alert className="max-w-[720px]" focus="low" status="info">
			<AlertDescription className="flex flex-col items-start gap-1 text-left">
				<span className="flex flex-wrap items-center gap-2">
					<InlineCode>{sample.source}</InlineCode>
					{sample.backendFormatted && (
						<Badge focus="low" size="sm" status="warning">
							текст собирается на месте броска
						</Badge>
					)}
				</span>
				<span>{sample.when}</span>
			</AlertDescription>
		</Alert>
	</div>
);

const ErrorCatalog = ({ errorId }: { errorId: string }) => {
	const sample = errorCatalog.find((entry) => entry.id === errorId) ?? errorCatalog[0];

	return (
		<>
			<SampleNote sample={sample} />
			<DialogShell>
				<CatalogEntry key={sample.id} sample={sample} />
			</DialogShell>
		</>
	);
};

/** Entries live in `storybook/support/errorCatalog.tsx`. */
const meta = {
	title: "core/extensions/errorHandlers/client/components/ErrorCatalog",
	component: ErrorCatalog,
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ErrorCatalog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Catalog: Story = {
	name: "Каталог",
	args: { errorId: errorCatalog[0].id },
	argTypes: {
		errorId: {
			name: "Ошибка",
			control: { type: "select" },
			options: errorCatalog.map((entry) => entry.id),
		},
	},
};

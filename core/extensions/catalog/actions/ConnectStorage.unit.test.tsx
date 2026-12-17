import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ConnectStorage, { ConnectStorageDialog, type ConnectStorageTrigger } from "./ConnectStorage";

jest.unmock("ics-ui-kit/components/dialog");
const mockPublish = jest.fn();
let mockPublishing = false;
let mockHasRemoteStorage = false;
jest.mock("@ext/enterpriseCommon/hooks/usePublishNewCatalog", () => ({
	usePublishNewCatalog: () => ({ publish: mockPublish, isPublishing: mockPublishing }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: {
		value: { conf: { enterpriseCloud: { url: "https://cloud.test", enabled: true }, enterprise: { gesUrl: "" } } },
	},
}));
jest.mock("@ext/storage/logic/utils/useHasRemoteStorage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: () => mockHasRemoteStorage,
}));
jest.mock("@ext/enterprise/components/Catalog/GesConnectStorage", () => ({
	GesConnectStorage: () => <div>GES publication</div>,
}));
jest.mock("../../storage/components/InitSource", () => ({
	InitSourceContent: ({ onClose }: { onClose: () => void }) => (
		<button onClick={onClose} type="button">
			Close source
		</button>
	),
}));
jest.mock("../../storage/components/InitStorage", () => ({
	InitStorageForm: ({ onClose }: { onClose: () => void }) => (
		<button onClick={onClose} type="button">
			Close nested flow
		</button>
	),
}));

const { conf } = PageDataContextService.value;
const busyTrigger: ConnectStorageTrigger = ({ isLoading, ...props }) => (
	<button {...props} aria-busy={isLoading} type="button">
		Connect
	</button>
);

beforeEach(() => {
	jest.clearAllMocks();
	mockPublishing = false;
	mockHasRemoteStorage = false;
	conf.enterpriseCloud.enabled = false;
	conf.enterprise.gesUrl = "";
});

describe("ConnectStorage in Cloud", () => {
	it("publishes, blocks repeated clicks while busy, and re-enables the button", () => {
		conf.enterpriseCloud.enabled = true;
		const view = render(<ConnectStorage trigger={busyTrigger} />);
		const button = screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement;
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(1);
		mockPublishing = true;
		view.rerender(<ConnectStorage trigger={busyTrigger} />);
		expect(button.disabled).toBe(true);
		expect(button.getAttribute("aria-busy")).toBe("true");
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(1);
		mockPublishing = false;
		view.rerender(<ConnectStorage trigger={busyTrigger} />);
		expect(button.disabled).toBe(false);
		expect(button.getAttribute("aria-busy")).toBe("false");
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(2);
	});
});

describe("ConnectStorage in GES", () => {
	it.each([
		[false, true],
		[true, false],
	])("uses the GES publication only without a remote storage (remote storage: %s)", (remote, publishesToGes) => {
		conf.enterprise.gesUrl = "https://ges.test";
		mockHasRemoteStorage = remote;
		render(<ConnectStorage trigger={busyTrigger} />);
		expect(Boolean(screen.queryByText("GES publication"))).toBe(publishesToGes);
	});
});

describe("ConnectStorage dialog", () => {
	it("opens from its trigger and closes the parent when the nested flow closes", async () => {
		const onClick = jest.fn();
		render(
			<ConnectStorage
				trigger={() => (
					<button onClick={onClick} type="button">
						Connect
					</button>
				)}
			/>,
		);
		const trigger = screen.getByRole("button", { name: "Connect" });
		trigger.focus();
		fireEvent.click(trigger);
		expect(onClick).toHaveBeenCalledTimes(1);
		expect(await screen.findByRole("button", { name: "Close nested flow" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Close nested flow" }));
		await waitFor(() => expect(screen.queryByRole("button", { name: "Close nested flow" })).toBeNull());
		await waitFor(() => expect(document.activeElement).toBe(trigger));
	});

	it("keeps the trigger enabled and does not publish", () => {
		render(<ConnectStorage trigger={busyTrigger} />);
		const button = screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement;
		expect(button.disabled).toBe(false);
		expect(button.getAttribute("aria-busy")).toBe("false");
		fireEvent.click(button);
		expect(mockPublish).not.toHaveBeenCalled();
	});

	it("opens the source scenario and closes on Escape", async () => {
		mockHasRemoteStorage = true;
		render(<ConnectStorage trigger={() => <button type="button">Connect</button>} />);
		fireEvent.click(screen.getByRole("button", { name: "Connect" }));
		expect(await screen.findByRole("button", { name: "Close source" })).toBeTruthy();
		fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
		await waitFor(() => expect(screen.queryByRole("button", { name: "Close source" })).toBeNull());
	});

	it("respects a trigger that prevents its default click", () => {
		render(
			<ConnectStorage
				trigger={() => (
					<button onClick={(event) => event.preventDefault()} type="button">
						Connect
					</button>
				)}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Connect" }));
		expect(screen.queryByRole("button", { name: "Close nested flow" })).toBeNull();
	});
});

describe("ConnectStorageDialog opened from outside", () => {
	it("opens without a trigger and reports closing to its owner", async () => {
		const onOpenChange = jest.fn();
		render(<ConnectStorageDialog onOpenChange={onOpenChange} open />);
		fireEvent.click(await screen.findByRole("button", { name: "Close nested flow" }));
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});

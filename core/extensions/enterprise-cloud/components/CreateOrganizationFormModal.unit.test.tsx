import { GesError } from "@ext/enterprise/errors/GesError";
import { GesCloudApi, OwnedOrganizationsLimitError } from "@ext/enterprise-cloud/GesCloudApi";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CreateOrganizationFormModal } from "./CreateOrganizationFormModal";

const mockAnalytics = { track: jest.fn(), flush: jest.fn() };

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { enterpriseCloud: { url: "https://app.gramax.test" } } } },
}));
jest.mock("@ext/enterprise-cloud/ui-logic/analytics/GesCloudAnalyticsProvider", () => ({
	useGesCloudAnalytics: () => mockAnalytics,
}));
jest.mock(
	"@ext/localization/locale/translate",
	() => (key: string) =>
		key === "enterprise-cloud.create-organization.errors.limit-exceeded.description" ? "limit:{{limit}}" : key,
);
jest.mock("@ui-kit/Alert", () => ({
	Alert: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
	AlertDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	AlertIcon: () => null,
	AlertTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@ui-kit/Dialog", () => ({
	Dialog: ({ children, onOpenChange }: { children: React.ReactNode; onOpenChange?: (open: boolean) => void }) => (
		<div>
			<button data-testid="dismiss-dialog" onClick={() => onOpenChange?.(false)} type="button" />
			{children}
		</div>
	),
	DialogBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@ui-kit/Form", () => ({
	...jest.requireActual("ics-ui-kit/components/form"),
	FormField: jest.requireActual("@ui-kit/Form/FormField").FormField,
	FormFooter: ({
		primaryButton,
		secondaryButton,
	}: {
		primaryButton: React.ReactNode;
		secondaryButton: React.ReactNode;
	}) => (
		<div>
			{secondaryButton}
			{primaryButton}
		</div>
	),
	FormHeader: ({ title, description }: { title: React.ReactNode; description: React.ReactNode }) => (
		<header>
			<h1>{title}</h1>
			<p>{description}</p>
		</header>
	),
}));
jest.mock("@ui-kit/Input", () => jest.requireActual("ics-ui-kit/components/input"));
jest.mock("@ui-kit/Button", () => ({
	Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
		<button {...props}>{children}</button>
	),
	LoadingButtonTemplate: ({ text }: { text: string }) => (
		<button disabled type="button">
			{text}
		</button>
	),
}));

describe("CreateOrganizationFormModal", () => {
	const renderModal = (props?: { onClose?: jest.Mock; onOrganizationCreated?: jest.Mock }) => {
		const onClose = props?.onClose ?? jest.fn();
		const onOrganizationCreated = props?.onOrganizationCreated ?? jest.fn();
		return {
			...render(<CreateOrganizationFormModal onClose={onClose} onOrganizationCreated={onOrganizationCreated} />),
			onClose,
			onOrganizationCreated,
		};
	};

	beforeEach(() => {
		mockAnalytics.track.mockReset();
		mockAnalytics.flush.mockReset();
	});

	afterEach(() => jest.restoreAllMocks());

	it("keeps submit disabled until a non-blank name is entered", async () => {
		renderModal();
		const submit = screen.getByRole("button", {
			name: "enterprise-cloud.create-organization.create",
		}) as HTMLButtonElement;
		const input = screen.getByRole("textbox", { name: "enterprise-cloud.create-organization.name" });

		expect(submit.disabled).toBe(true);
		fireEvent.change(input, { target: { value: "   " } });
		await waitFor(() => expect(submit.disabled).toBe(true));
		fireEvent.change(input, { target: { value: "a".repeat(256) } });
		await waitFor(() => expect(submit.disabled).toBe(true));
		fireEvent.change(input, { target: { value: "Docs" } });
		await waitFor(() => expect(submit.disabled).toBe(false));
	});

	it("trims the name, closes the modal, and notifies onOrganizationCreated", async () => {
		const created = {
			organizationId: "org01",
			redirectUrl: "https://org01.gramax.test/",
			apiUrl: "https://org01.gramax.test",
		};
		const createOrganization = jest.spyOn(GesCloudApi.prototype, "createOrganization").mockResolvedValue(created);
		const callOrder: string[] = [];
		const onClose = jest.fn(() => callOrder.push("close"));
		const onOrganizationCreated = jest.fn(() => callOrder.push("created"));
		renderModal({ onClose, onOrganizationCreated });

		fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Docs  " } });
		const submit = screen.getByRole("button", {
			name: "enterprise-cloud.create-organization.create",
		}) as HTMLButtonElement;
		await waitFor(() => expect(submit.disabled).toBe(false));
		fireEvent.click(submit);

		await waitFor(() => expect(createOrganization).toHaveBeenCalledWith("Docs"));
		const organization = {
			type: "organization",
			organizationInfo: {
				id: "org01",
				name: "Docs",
				redirectUrl: created.redirectUrl,
				apiUrl: created.apiUrl,
				current: false,
				isOwner: true,
			},
		} as const;
		await waitFor(() => expect(onOrganizationCreated).toHaveBeenCalledWith(organization));
		expect(mockAnalytics.track).toHaveBeenCalledWith({
			name: "organization_created",
			props: { organizationId: "org01" },
		});
		expect(mockAnalytics.flush).toHaveBeenCalledTimes(1);
		expect(onClose).toHaveBeenCalled();
		expect(callOrder).toEqual(["close", "created"]);
	});

	it("shows the name prompt for a 400 (invalid) GesError", async () => {
		jest.spyOn(GesCloudApi.prototype, "createOrganization").mockRejectedValue(new GesError("invalid"));
		renderModal();

		fireEvent.change(screen.getByRole("textbox"), { target: { value: "Docs" } });
		const submit = screen.getByRole("button", {
			name: "enterprise-cloud.create-organization.create",
		}) as HTMLButtonElement;
		await waitFor(() => expect(submit.disabled).toBe(false));
		fireEvent.click(submit);

		expect(await screen.findByText("enterprise-cloud.create-organization.errors.name-required")).toBeTruthy();
	});

	it("shows standard GES error alert for other errors", async () => {
		jest.spyOn(GesCloudApi.prototype, "createOrganization").mockRejectedValue(new GesError("unavailable"));
		renderModal();

		fireEvent.change(screen.getByRole("textbox"), { target: { value: "Docs" } });
		const submit = screen.getByRole("button", {
			name: "enterprise-cloud.create-organization.create",
		}) as HTMLButtonElement;
		await waitFor(() => expect(submit.disabled).toBe(false));
		fireEvent.click(submit);

		expect(await screen.findByText("enterprise.admin.errors.causes.unavailable")).toBeTruthy();
		expect(screen.getByText("enterprise.admin.errors.descriptions.unavailable")).toBeTruthy();
	});

	it("shows the organization limit message when the owned organizations limit is exceeded", async () => {
		jest.spyOn(GesCloudApi.prototype, "createOrganization").mockRejectedValue(new OwnedOrganizationsLimitError(15));
		renderModal();

		fireEvent.change(screen.getByRole("textbox"), { target: { value: "Docs" } });
		const submit = screen.getByRole("button", {
			name: "enterprise-cloud.create-organization.create",
		}) as HTMLButtonElement;
		await waitFor(() => expect(submit.disabled).toBe(false));
		fireEvent.click(submit);

		expect(
			await screen.findByText("enterprise-cloud.create-organization.errors.limit-exceeded.title"),
		).toBeTruthy();
		expect(screen.getByText("limit:15")).toBeTruthy();
	});

	it("prevents closing the modal while creation is in flight", async () => {
		let resolveCreate!: (value: { organizationId: string; redirectUrl: string; apiUrl: string }) => void;
		jest.spyOn(GesCloudApi.prototype, "createOrganization").mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveCreate = resolve;
				}),
		);
		const onClose = jest.fn();
		renderModal({ onClose });

		fireEvent.change(screen.getByRole("textbox"), { target: { value: "Docs" } });
		const submit = screen.getByRole("button", {
			name: "enterprise-cloud.create-organization.create",
		}) as HTMLButtonElement;
		await waitFor(() => expect(submit.disabled).toBe(false));
		fireEvent.click(submit);

		await waitFor(() =>
			expect((screen.getByRole("button", { name: "cancel" }) as HTMLButtonElement).disabled).toBe(true),
		);
		fireEvent.click(screen.getByTestId("dismiss-dialog"));
		expect(onClose).not.toHaveBeenCalled();

		resolveCreate({
			organizationId: "org01",
			redirectUrl: "https://org01.gramax.test/",
			apiUrl: "https://org01.gramax.test",
		});
		await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
	});
});

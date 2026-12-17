import { GesError } from "@ext/enterprise/errors/GesError";
import type { DeleteOrganizationResponse, GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DeleteOrganizationModal } from "./DeleteOrganizationModal";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ui-kit/Alert", () => ({
	Alert: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
	AlertDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	AlertIcon: () => null,
	AlertTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@ui-kit/AlertDialog", () => ({
	AlertDialog: ({
		children,
		onOpenChange,
	}: {
		children: React.ReactNode;
		onOpenChange?: (open: boolean) => void;
	}) => (
		<div>
			<button data-testid="dismiss-dialog" onClick={() => onOpenChange?.(false)} type="button" />
			{children}
		</div>
	),
	AlertDialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	AlertDialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	AlertDialogIcon: () => null,
	AlertDialogTitle: ({ children }: { children: React.ReactNode }) => <h1>{children}</h1>,
	AlertDialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
	AlertDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	AlertDialogCancel: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
		<button type="button" {...props}>
			{children}
		</button>
	),
	AlertDialogAction: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
		<button type="button" {...props}>
			{children}
		</button>
	),
}));
jest.mock("@ui-kit/Icon", () => ({
	Icon: () => null,
}));

const GES_CLOUD_URL = "https://org01.gramax.test";

describe("DeleteOrganizationModal", () => {
	const renderModal = (options?: {
		deleteOrganization?: jest.Mock;
		onClose?: jest.Mock;
		onDeleted?: jest.Mock;
		organizationName?: string;
	}) => {
		const deleteOrganization = options?.deleteOrganization ?? jest.fn();
		const onClose = options?.onClose ?? jest.fn();
		const onDeleted = options?.onDeleted ?? jest.fn();
		const gesCloudApi = { deleteOrganization } as unknown as GesCloudApi;

		render(
			<DeleteOrganizationModal
				gesCloudApi={gesCloudApi}
				gesCloudUrl={GES_CLOUD_URL}
				onClose={onClose}
				onDeleted={onDeleted}
				organizationName={options?.organizationName ?? "Acme Docs"}
			/>,
		);

		return { deleteOrganization, onClose, onDeleted };
	};

	afterEach(() => {
		jest.clearAllMocks();
	});

	it("deletes the organization and passes the next organization to onDeleted", async () => {
		const next: DeleteOrganizationResponse = {
			organizationId: "org02",
			redirectUrl: "https://org02.gramax.test/?init=1",
		};
		const deleteOrganization = jest.fn().mockResolvedValue(next);
		const onDeleted = jest.fn();

		renderModal({ deleteOrganization, onDeleted });

		fireEvent.click(
			screen.getByRole("button", { name: "enterprise-cloud.org-settings.organization.delete.modal.confirm" }),
		);

		await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(next));
		expect(deleteOrganization).toHaveBeenCalledTimes(1);
	});

	it("blocks closing and repeated submits while deletion is in flight", async () => {
		let resolveDelete!: (value: DeleteOrganizationResponse) => void;
		const deleteOrganization = jest.fn(
			() =>
				new Promise<DeleteOrganizationResponse>((resolve) => {
					resolveDelete = resolve;
				}),
		);
		const onClose = jest.fn();
		const onDeleted = jest.fn();

		renderModal({ deleteOrganization, onClose, onDeleted });

		const confirmButton = screen.getByRole("button", {
			name: "enterprise-cloud.org-settings.organization.delete.modal.confirm",
		});
		const cancelButton = screen.getByRole("button", { name: "cancel" });

		fireEvent.click(confirmButton);

		await waitFor(() => expect((confirmButton as HTMLButtonElement).disabled).toBe(true));
		expect((cancelButton as HTMLButtonElement).disabled).toBe(true);

		fireEvent.click(screen.getByTestId("dismiss-dialog"));
		fireEvent.click(cancelButton);
		fireEvent.click(confirmButton);

		expect(onClose).not.toHaveBeenCalled();
		expect(deleteOrganization).toHaveBeenCalledTimes(1);

		const next: DeleteOrganizationResponse = {
			organizationId: "org02",
			redirectUrl: "https://org02.gramax.test/?init=1",
		};
		resolveDelete(next);

		await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(next));
	});

	it.each([
		"last-owned-organization",
		"active-paid-subscription",
		"legal-entity-organization",
		"pending-payment-exists",
	] as const)("renders localized error message for %s refusal", async (code) => {
		const deleteOrganization = jest.fn().mockRejectedValue(new GesError(code));
		const onDeleted = jest.fn();

		renderModal({ deleteOrganization, onDeleted });

		fireEvent.click(
			screen.getByRole("button", { name: "enterprise-cloud.org-settings.organization.delete.modal.confirm" }),
		);

		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toContain(`enterprise-cloud.org-settings.organization.delete.errors.${code}.title`);
		expect(alert.textContent).toContain(
			`enterprise-cloud.org-settings.organization.delete.errors.${code}.description`,
		);
		expect(onDeleted).not.toHaveBeenCalled();
	});

	it("falls back to standard GES error text for transport errors", async () => {
		const deleteOrganization = jest.fn().mockRejectedValue(new GesError("offline"));
		renderModal({ deleteOrganization });

		fireEvent.click(
			screen.getByRole("button", { name: "enterprise-cloud.org-settings.organization.delete.modal.confirm" }),
		);

		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toContain("enterprise.admin.errors.causes.offline");
		expect(alert.textContent).toContain("enterprise.admin.errors.descriptions.offline");
	});

	it("closes when cancel is clicked while idle", () => {
		const { onClose } = renderModal();
		fireEvent.click(screen.getByRole("button", { name: "cancel" }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});

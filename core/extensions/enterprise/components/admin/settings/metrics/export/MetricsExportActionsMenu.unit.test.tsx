import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ui-kit/Dialog";
import { dismiss, Toaster } from "@ui-kit/Toast";
import { TooltipProvider } from "@ui-kit/Tooltip";
import MetricsExportActionsMenu from "./MetricsExportActionsMenu";

jest.unmock("ics-ui-kit/components/dialog");

const pointerDown = (target: Element) => {
	const event = new MouseEvent("pointerdown", { bubbles: true, button: 0 });
	Object.defineProperty(event, "pointerType", { value: "mouse" });
	fireEvent(target, event);
};

describe("Metrics export toast", () => {
	const originalCreate = URL.createObjectURL;
	const originalRevoke = URL.revokeObjectURL;
	beforeEach(() => {
		URL.createObjectURL = jest.fn(() => "blob:metrics");
		URL.revokeObjectURL = jest.fn();
	});
	afterEach(() => {
		URL.createObjectURL = originalCreate;
		URL.revokeObjectURL = originalRevoke;
		dismiss();
	});
	test.each(["CSV", "XLSX"])("downloads %s with the common file downloader", async (format) => {
		let fileName: string;
		const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
			this: HTMLAnchorElement,
		) {
			fileName = this.download;
		});
		try {
			render(
				<TooltipProvider>
					<Toaster />
					<MetricsExportActionsMenu
						disabled={false}
						fileName="metrics"
						onExport={async () => new Blob(["export"])}
					/>
				</TooltipProvider>,
			);
			fireEvent.keyDown(screen.getByRole("button", { name: t("actions") }), { key: "Enter" });
			fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(format) }));
			await waitFor(() => expect(fileName).toBe(`metrics.${format.toLowerCase()}`));
			const blob = (URL.createObjectURL as jest.Mock).mock.calls[0][0] as Blob;
			expect(blob.type).toBe(
				format === "CSV" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			);
			expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:metrics");
			expect(document.querySelector("a[download]")).toBeNull();
			await waitFor(() => {
				const operationToast = screen.queryByText(t("metrics.export.process"))?.closest("li");
				expect(operationToast?.dataset.removed ?? "true").toBe("true");
			});
		} finally {
			click.mockRestore();
		}
	});
	test("shows the operation toast when export starts", async () => {
		render(
			<TooltipProvider>
				<Toaster />
				<MetricsExportActionsMenu disabled={false} fileName="metrics" onExport={() => new Promise(() => {})} />
			</TooltipProvider>,
		);
		fireEvent.keyDown(screen.getByRole("button", { name: t("actions") }), { key: "Enter" });
		fireEvent.click(await screen.findByRole("menuitem", { name: /CSV/ }));
		await waitFor(() => expect(screen.getByText(t("metrics.export.process"))).toBeTruthy());
	});
	test("the toast close button aborts export and prevents a late download", async () => {
		let signal: AbortSignal;
		let finish: (blob: Blob) => void;
		render(
			<TooltipProvider>
				<Toaster />
				<MetricsExportActionsMenu
					disabled={false}
					fileName="metrics"
					onExport={(_format, _locale, requestSignal) => {
						signal = requestSignal;
						return new Promise((resolve) => {
							finish = resolve;
						});
					}}
				/>
			</TooltipProvider>,
		);
		fireEvent.keyDown(screen.getByRole("button", { name: t("actions") }), { key: "Enter" });
		fireEvent.click(await screen.findByRole("menuitem", { name: /CSV/ }));
		const title = await screen.findByText(t("metrics.export.process"));
		fireEvent.click(within(title.closest("li")).getByRole("button"));
		expect(signal.aborted).toBe(true);
		await act(async () => finish(new Blob(["late export"])));
		expect(URL.createObjectURL).not.toHaveBeenCalled();
		expect(screen.queryByText(t("metrics.export.error"))).toBeNull();
		expect((screen.getByRole("button", { name: t("actions") }) as HTMLButtonElement).disabled).toBe(false);
	});
	test("cancels export from an external toast without dismissing the admin dialog", async () => {
		let signal: AbortSignal;
		let closed = false;
		render(
			<TooltipProvider>
				<Toaster />
				<Dialog
					onOpenChange={(open) => {
						closed = !open;
					}}
					open
				>
					<DialogContent>
						<DialogTitle>Metrics settings</DialogTitle>
						<DialogDescription>Export metrics</DialogDescription>
						<MetricsExportActionsMenu
							disabled={false}
							fileName="metrics"
							onExport={(_format, _locale, requestSignal) => {
								signal = requestSignal;
								return new Promise(() => {});
							}}
						/>
					</DialogContent>
				</Dialog>
			</TooltipProvider>,
		);
		fireEvent.keyDown(screen.getByRole("button", { name: t("actions") }), { key: "Enter" });
		fireEvent.click(await screen.findByRole("menuitem", { name: /CSV/ }));
		const title = await screen.findByText(t("metrics.export.process"));
		await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
		const close = within(title.closest("li")).getByRole("button");
		close.setPointerCapture = () => {};
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
		pointerDown(close);
		expect(closed).toBe(false);
		fireEvent.click(close);
		expect(signal.aborted).toBe(true);
		expect(closed).toBe(false);
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
		pointerDown(document.body);
		expect(closed).toBe(true);
	});
	test("replaces the operation toast with an error and allows another export", async () => {
		let closed = false;
		render(
			<TooltipProvider>
				<Toaster />
				<Dialog
					onOpenChange={(open) => {
						closed = !open;
					}}
					open
				>
					<DialogContent>
						<DialogTitle>Metrics settings</DialogTitle>
						<DialogDescription>Export metrics</DialogDescription>
						<MetricsExportActionsMenu
							disabled={false}
							fileName="metrics"
							onExport={async () => {
								throw new Error("Network failed");
							}}
						/>
					</DialogContent>
				</Dialog>
			</TooltipProvider>,
		);
		fireEvent.keyDown(screen.getByRole("button", { name: t("actions") }), { key: "Enter" });
		fireEvent.click(await screen.findByRole("menuitem", { name: /CSV/ }));
		const title = await screen.findByText(t("metrics.export.error"));
		expect(screen.queryByText(t("metrics.export.process"))).toBeNull();
		expect(document.querySelectorAll("[data-sonner-toast]")).toHaveLength(1);
		expect(URL.createObjectURL).not.toHaveBeenCalled();
		expect((screen.getByRole("button", { name: t("actions") }) as HTMLButtonElement).disabled).toBe(false);
		await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
		const close = within(title.closest("li")).getByRole("button");
		pointerDown(close);
		fireEvent.click(close);
		expect(closed).toBe(false);
		await waitFor(() => expect(title.closest("li").dataset.removed).toBe("true"));
	});
});

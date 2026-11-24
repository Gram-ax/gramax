import resolveModule from "@app/resolveModule/frontend";
import { fireEvent, render, waitFor } from "@testing-library/react";
import UpdatesSection from "./UpdatesSection";

const updateCheck = jest.fn();

jest.mock("@app/resolveModule/frontend", () => jest.fn());
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

describe("UpdatesSection", () => {
	beforeEach(() => {
		updateCheck.mockReset().mockResolvedValue("up-to-date");
		(resolveModule as jest.Mock).mockImplementation(() => updateCheck);
	});

	it("checks for updates as a manual check", async () => {
		const { getByText } = render(<UpdatesSection />);

		fireEvent.click(getByText("app-settings.updates.check.action"));

		await waitFor(() => expect(updateCheck).toHaveBeenCalledWith(false, { manual: true, resolveOnFound: true }));
	});

	it("shows only the manual check", () => {
		const { queryByText } = render(<UpdatesSection />);

		expect(queryByText("app-settings.updates.frequency.title")).toBeNull();
		expect(queryByText("app-settings.updates.install-from-cache.action")).toBeNull();
	});
});

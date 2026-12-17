import { fireEvent, render, screen } from "@testing-library/react";
import { UnpublishedShare } from "./UnpublishedShare";

describe("UnpublishedShare", () => {
	it("offers to publish the catalog and reports the click", () => {
		const onPublish = jest.fn();
		render(<UnpublishedShare isOpenSource={false} onPublish={onPublish} />);
		fireEvent.click(screen.getByRole("button", { name: "Publish catalog" }));
		expect(onPublish).toHaveBeenCalledTimes(1);
	});

	it("offers to publish to Git storage in open source", () => {
		render(<UnpublishedShare isOpenSource onPublish={jest.fn()} />);
		expect(screen.getByRole("button", { name: "Publish to Git storage" })).toBeTruthy();
	});
});

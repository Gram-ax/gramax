import { render, screen } from "@testing-library/react";
import { CommentBoundary } from "./CommentBoundary";

const mockSendBug = jest.fn();
jest.mock("@ext/bugsnag/logic/sendBug", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (error: Error) => mockSendBug(error),
}));

const Broken = (): never => {
	throw new Error("broken comment");
};

describe("CommentBoundary", () => {
	test("shows the fallback in place of a broken discussion and reports the error", () => {
		jest.spyOn(console, "error").mockImplementation(() => {});

		render(
			<CommentBoundary fallback={<span>rating</span>}>
				<Broken />
			</CommentBoundary>,
		);

		expect(screen.getByText("rating")).toBeTruthy();
		expect(mockSendBug).toHaveBeenCalledWith(expect.objectContaining({ message: "broken comment" }));
	});
});

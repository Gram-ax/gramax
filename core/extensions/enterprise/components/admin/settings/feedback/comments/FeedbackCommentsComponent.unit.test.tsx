import { render } from "@testing-library/react";
import type { CommentThread } from "../reportTypes";
import FeedbackCommentsComponent from "./FeedbackCommentsComponent";

const mockThread = jest.fn<Promise<CommentThread | null>, [string]>();
const mockDelete = jest.fn<Promise<boolean>, [string]>();
let mockDeleteRow: (id: string) => Promise<boolean>;

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		getFeedbackComments: jest.fn(),
		getFeedbackCommentThread: mockThread,
		deleteFeedbackComment: mockDelete,
	}),
}));
jest.mock("../FeedbackReport", () => ({
	FeedbackReport: ({ deleteRow }: { deleteRow: typeof mockDeleteRow }) => {
		mockDeleteRow = deleteRow;
		return null;
	},
}));

const message = (id: string) => ({
	id,
	author: { name: "Мария Иванова", color: "abcd1234" },
	text: "text",
	quote: null,
	createdAt: "2026-11-09T10:00:00.000Z",
	editedAt: null,
	canEdit: false,
	canDelete: true,
});
const discussion = (deleted: boolean): CommentThread => ({
	catalog: "vklady",
	catalogTitle: "Вклады",
	article: "dokhodnyy",
	title: "Доходный",
	titlePath: [],
	portalUrl: null,
	thread: {
		...message("7"),
		deleted,
		processed: false,
		processedAt: null,
		processedBy: null,
		replies: [
			{ ...message("8"), replyTo: null },
			{ ...message("9"), replyTo: "8" },
		],
	},
});

beforeEach(() => {
	jest.clearAllMocks();
	mockDelete.mockResolvedValue(true);
	render(<FeedbackCommentsComponent />);
});

describe("deleting a row of the comments report", () => {
	test("deletes the whole discussion, its replies and its main comment", async () => {
		mockThread.mockResolvedValue(discussion(false));

		expect(await mockDeleteRow("7")).toBe(true);

		expect(mockThread).toHaveBeenCalledWith("7");
		expect(mockDelete.mock.calls.map(([id]) => id).sort()).toEqual(["7", "8", "9"]);
	});

	test("deletes the replies of a discussion whose main comment is already gone, not the main comment again", async () => {
		mockThread.mockResolvedValue(discussion(true));

		expect(await mockDeleteRow("7")).toBe(true);

		expect(mockDelete.mock.calls.map(([id]) => id).sort()).toEqual(["8", "9"]);
	});

	test("says the row was not deleted when a message of it stays", async () => {
		mockThread.mockResolvedValue(discussion(false));
		mockDelete.mockResolvedValueOnce(false);

		expect(await mockDeleteRow("7")).toBe(false);
		expect(mockDelete).toHaveBeenCalledTimes(3);
	});
});

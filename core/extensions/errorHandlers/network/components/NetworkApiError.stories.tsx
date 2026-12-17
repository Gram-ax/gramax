import NetworkApiErrorComponent from "@ext/errorHandlers/network/components/NetworkApiError";
import NetworkApiError from "@ext/errorHandlers/network/NetworkApiError";
import t from "@ext/localization/locale/translate";
import { withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/errorHandlers/network/components/NetworkApiError",
	component: NetworkApiErrorComponent,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof NetworkApiErrorComponent>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `GitSourceApi.ts:124`: a non-ok storage response, body parsed into `errorJson`. */
export const Default: Story = {
	args: {
		error: new NetworkApiError(
			"401 Unauthorized",
			{
				url: "https://gitlab.example.com/api/v4/user",
				errorJson: { message: "401 Unauthorized" },
				status: 401,
			},
			t("git.error.http.title"),
		),
		onCancelClick: () => {},
	},
};

/** `GithubSourceAPI.ts:192`: rate limit exceeded, with GitHub's own response body. */
export const RateLimited: Story = {
	args: {
		error: new NetworkApiError(
			"Github request limit has been exceeded",
			{
				url: "https://api.github.com/user/repos?per_page=100",
				errorJson: {
					message: "API rate limit exceeded for user ID 1234567.",
					documentation_url: "https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting",
				},
				status: 403,
			},
			t("git.error.http.title"),
		),
		onCancelClick: () => {},
	},
};

/** `CloudApi.ts:98`, the only site without a title; the body arrives as a string. */
export const WithoutTitle: Story = {
	args: {
		error: new NetworkApiError(t("cloud.error.request-failed"), {
			url: "/api/catalogs/publish",
			errorJson: "Internal Server Error",
			status: 500,
		}),
		onCancelClick: () => {},
	},
};

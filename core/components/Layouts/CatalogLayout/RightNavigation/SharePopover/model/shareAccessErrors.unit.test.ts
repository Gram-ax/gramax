import { GesError, type GesErrorCode } from "@ext/enterprise/errors/GesError";
import { InviteMemberError } from "@ext/enterprise-cloud/GesCloudApi";
import { accessSaveError } from "./shareAccessErrors";
import { CloudInvitationError } from "./shareAccessSave";

const CONNECTION = "Check your internet connection and try again.";
const NO_RIGHTS = "You no longer have the right to manage access to this catalog. Refresh the page.";
const TRY_LATER = "The server could not save the changes. Try again later.";
const FAILED = "Failed to save access changes.";
const SEATS = "All paid editor seats are taken. Add seats to your subscription to invite a new editor";

afterEach(() => jest.restoreAllMocks());

describe("Description of a failed catalog access save", () => {
	it.each<[GesErrorCode, string]>([
		["not-found", NO_RIGHTS],
		["unauthorized", NO_RIGHTS],
		["catalog-access-conflict", "Catalog access has changed. Review the updated permissions and save again."],
		["workspace-editor-required", "Editor and Catalog owner roles are available only to editors"],
		["offline", CONNECTION],
		["unavailable", TRY_LATER],
		["invalid", TRY_LATER],
	])("explains the server answer %s", (code, description) => {
		expect(accessSaveError(new GesError(code))).toEqual({
			title: FAILED,
			description: expect.stringContaining(description),
		});
	});

	it("blames the connection for any failure while offline", () => {
		jest.spyOn(navigator, "onLine", "get").mockReturnValue(false);

		expect(accessSaveError(new TypeError("Failed to fetch")).description).toBe(CONNECTION);
	});

	it("does not blame the connection for an unknown failure while online", () => {
		expect(accessSaveError(new Error("boom")).description).toBe(TRY_LATER);
	});

	it("gives the reason the first invitation was refused", () => {
		const cause = new InviteMemberError("seats", "SeatPurchaseRequired");

		expect(accessSaveError(new CloudInvitationError(["a@example.com"], false, { cause }))).toEqual({
			title: FAILED,
			description: SEATS,
		});
	});

	it("names the people left uninvited after a later invitation is refused", () => {
		const cause = new InviteMemberError("member", "AlreadyMember");
		const error = new CloudInvitationError(["b@example.com", "c@example.com"], true, { cause });

		expect(accessSaveError(error)).toEqual({
			title: "Not invited: b@example.com, c@example.com.",
			description: "This email is already a member of the organization",
		});
	});
});

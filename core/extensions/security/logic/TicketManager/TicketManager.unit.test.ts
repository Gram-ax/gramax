import Permission from "@ext/security/logic/Permission/Permission";
import { TicketManager } from "@ext/security/logic/TicketManager/TicketManager";

describe("TicketManager share ticket", () => {
	const shareAccessToken = "shareAccessToken";
	const catalogName = "catalog";
	const inAYear = () => new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
	const manager = new TicketManager(shareAccessToken);

	test("grants the catalog permission the ticket was issued for", () => {
		const ticket = manager.getShareTicket(catalogName, new Permission(["read"]), inAYear());

		const user = manager.checkShareTicket(ticket);

		expect(user.catalogPermission.keys).toEqual([catalogName]);
		expect(user.catalogPermission.enough(catalogName, new Permission(["read"]))).toBe(true);
	});

	// The caller adopts whatever this returns into the session cookie, so a ticket it cannot read
	// must come back as null rather than as a user carrying no permissions.
	test.each([
		[
			"issued with another key",
			() =>
				new TicketManager("otherAccessToken").getShareTicket(catalogName, new Permission(["read"]), inAYear()),
		],
		[
			"already expired",
			() => manager.getShareTicket(catalogName, new Permission(["read"]), new Date(Date.now() - 1000)),
		],
		[
			"in the legacy aes-256-cbc format",
			() => "cTY5OEdVN1VIRVNwZmdKRg==:9EhdI4SCdojIPiqA0b1xi128xf0g8co5Ju/P6La9toM=",
		],
		["not a ticket at all", () => "wrongTestTicket"],
	])("returns null for a ticket %s", (_, makeTicket) => {
		expect(manager.checkShareTicket(makeTicket())).toBe(null);
	});
});

/** @jest-environment node */
import type { LfsRemote } from "./lfs";
import { HostModes, RemoteVault } from "./remotes";

const remote = (repo: string, token = "token"): LfsRemote => ({
	batchUrl: `https://git.example/${repo}.git/info/lfs/objects/batch`,
	headers: { Authorization: token },
});

describe("RemoteVault", () => {
	it("names a remote the same way every time, and differently in another process", async () => {
		const vault = new RemoteVault();
		const handle = await vault.handleOf(remote("gx/docs"));

		expect(await vault.handleOf(remote("gx/docs"))).toBe(handle);
		expect(await vault.handleOf(remote("gx/docs", "another-token"))).not.toBe(handle);
		expect(await vault.handleOf(remote("gx/other"))).not.toBe(handle);
		expect(await new RemoteVault().handleOf(remote("gx/docs"))).not.toBe(handle);
		expect(handle).not.toContain("token");
	});

	it("keeps a remote until the latest of its tickets expires", () => {
		const vault = new RemoteVault();
		vault.put("h.a", remote("gx/docs"), 200, 0);
		vault.put("h.a", remote("gx/docs"), 100, 0);

		expect(vault.get("h.a", 199)).toEqual(remote("gx/docs"));
		expect(vault.get("h.a", 200)).toBeNull();
	});
});

describe("HostModes", () => {
	it("forgets the origin it has not heard of the longest once there are too many", () => {
		const modes = new HostModes(() => 0, jest.fn());
		for (let i = 0; i <= 1000; i++) modes.set(`https://host${i}.example`, "range");

		expect(modes.get("https://host0.example")).toBeUndefined();
		expect(modes.get("https://host1000.example")).toBe("range");
	});
});

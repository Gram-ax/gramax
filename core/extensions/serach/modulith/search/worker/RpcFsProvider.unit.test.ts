import Path from "@core/FileProvider/Path/Path";
import { RpcFileProvider } from "./RpcFileProvider";
import { RpcFsProvider } from "./RpcFsProvider";

describe("RpcFsProvider", () => {
	it("moves a serialized index to the main thread instead of cloning it", () => {
		const postMessage = jest.fn();
		const fs = new RpcFsProvider(
			new RpcFileProvider(new Path("/index"), "articleStorage", postMessage, {
				fsPending: new Map(),
				fsReqId: 0,
			}),
		);
		// The index is serialized into a buffer that grows by doubling, so its bytes are a view into a larger one
		const serialized = new Uint8Array(new ArrayBuffer(32), 0, 10);

		void fs.writeArrayBuffer("index.kv", serialized);

		const [message, transfer] = postMessage.mock.calls[0];
		expect(message.args).toEqual({ path: "index.kv", data: serialized, transferred: true });
		expect(transfer).toEqual([serialized.buffer]);
	});
});

/**
 * The buffer behind a view that spans all of it. Posting a view clones its whole buffer, not just the viewed bytes;
 * transferring the buffer instead moves it to the other thread without a copy and leaves the view empty here.
 */
export function getTransferableBuffer(view: ArrayBufferView): ArrayBuffer | undefined {
	const { buffer } = view;
	if (!(buffer instanceof ArrayBuffer)) return undefined;
	return view.byteOffset === 0 && view.byteLength === buffer.byteLength ? buffer : undefined;
}

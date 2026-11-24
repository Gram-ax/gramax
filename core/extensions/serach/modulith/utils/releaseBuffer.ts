type TransferableArrayBuffer = ArrayBuffer & { transfer?(newByteLength?: number): ArrayBuffer };

/**
 * Frees a buffer nobody needs anymore right away; every view of it is empty afterwards. While indexing runs, the
 * collector lets hundreds of MB of such buffers pile up. Engines without `ArrayBuffer.prototype.transfer`
 * (ES2024, Safari 17.4) leave it to the collector.
 */
export function releaseBuffer(buffer: ArrayBufferLike): void {
	if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) return;
	(buffer as TransferableArrayBuffer).transfer?.(0);
}

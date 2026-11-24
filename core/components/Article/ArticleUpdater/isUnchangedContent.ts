import type { Node } from "@tiptap/pm/model";

// True when contentJson builds a document structurally identical to `doc`.
// Uses ProseMirror's Node.eq (not string compare) so serialization or key-order
// differences cannot produce a false "changed" that needlessly resets focus.
// On any parse/build error returns false, so the caller still applies the update.
export const isUnchangedContent = (doc: Node, contentJson: unknown): boolean => {
	try {
		const incoming = doc.type.schema.nodeFromJSON(contentJson as never);
		return doc.eq(incoming);
	} catch {
		return false;
	}
};

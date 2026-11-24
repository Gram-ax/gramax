import { env } from "@app/resolveModule/env";
import { clientAddress, readTrustedProxyHops } from "@ext/media/stream";

// Unset, no proxy is trusted: this address keys the anonymous agent-message limit, and without a proxy a trusted hop
// would let a request name any address.
const trustedProxyHops = (): number => {
	try {
		return readTrustedProxyHops((name) => env(name) || undefined);
	} catch {
		return 0;
	}
};

const trustedClientAddress = (forwardedFor: string | null | undefined, peer: string | null): string | null =>
	clientAddress(forwardedFor, peer, trustedProxyHops());

export default trustedClientAddress;

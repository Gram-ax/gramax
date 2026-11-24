import { useSyncExternalStore } from "react";

const HASH_EVENTS = ["popstate", "hashchange", "pushState", "replaceState"];

const subscribe = (onChange: () => void) => {
	for (const event of HASH_EVENTS) window.addEventListener(event, onChange);
	return () => {
		for (const event of HASH_EVENTS) window.removeEventListener(event, onChange);
	};
};

const currentHash = () => window.location.hash;

const serverHash = () => "";

const useLocationHash = (): string => useSyncExternalStore(subscribe, currentHash, serverHash);

export default useLocationHash;

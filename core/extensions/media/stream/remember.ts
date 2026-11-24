export const remember = <K, V>(map: Map<K, V>, key: K, value: V, limit: number) => {
	map.delete(key);
	if (map.size >= limit) map.delete(map.keys().next().value);
	map.set(key, value);
};

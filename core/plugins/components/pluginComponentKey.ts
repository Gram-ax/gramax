const keys = new WeakMap<object, number>();
let lastKey = 0;

export const pluginComponentKey = (component: object): number => {
	if (!keys.has(component)) keys.set(component, ++lastKey);
	return keys.get(component);
};

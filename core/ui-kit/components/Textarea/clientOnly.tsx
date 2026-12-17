import { type ComponentType, useEffect, useState } from "react";

/** The component the server leaves out: it draws on the client, once its module has loaded. */
export const clientOnly = <Props extends object>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> => {
	let loaded: ComponentType<Props> | null = null;
	// One component for every mount: `load` may build it, and a new type would remount the field and drop its focus.
	let loading: Promise<ComponentType<Props>> | null = null;

	return (props: Props) => {
		const [Component, setComponent] = useState<ComponentType<Props> | null>(null);

		useEffect(() => {
			let isMounted = true;
			loading ??= load();
			void loading.then((component) => {
				loaded = component;
				if (isMounted) setComponent(() => component);
			});
			return () => {
				isMounted = false;
			};
		}, []);

		const Rendered = Component ?? loaded;
		return Rendered ? <Rendered {...props} /> : null;
	};
};

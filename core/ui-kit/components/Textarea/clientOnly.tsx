import { type ComponentType, useEffect, useState } from "react";

/** The component the server leaves out: it draws on the client, once its module has loaded. */
export const clientOnly = <Props extends object>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> => {
	let loaded: ComponentType<Props> | null = null;

	return (props: Props) => {
		const [Component, setComponent] = useState<ComponentType<Props> | null>(null);

		useEffect(() => {
			let isMounted = true;
			void load().then((component) => {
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

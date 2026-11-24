import type { AnchorHTMLAttributes } from "react";

/**
 * Outside `.article` the global `a` rule gives links no colour, so dialog links look like text.
 * Unlike `@components/Atoms/Link`, this one is only styling over a plain `href`, no routing.
 */
export const TextLink = (props: AnchorHTMLAttributes<HTMLAnchorElement>) => {
	const { className = "", ...rest } = props;
	return <a {...rest} className={`text-link hover:underline ${className}`} />;
};

export default TextLink;

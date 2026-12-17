import { useRouter } from "@core/Api/useRouter";
import { OPEN_FRAGMENT_QUERY } from "@ext/markdown/elements/fragment/logic/openFragmentQuery";
import type { MouseEvent, ReactNode } from "react";

type AgentFragmentLinkProps = { catalogPathname: string; id: string; children: ReactNode };

const trimSlashes = (path: string) => path.replace(/^\/+|\/+$/g, "");

const isInside = (path: string, catalogPathname: string) => {
	const catalog = trimSlashes(catalogPathname);
	const current = trimSlashes(path);
	return current === catalog || current.startsWith(`${catalog}/`);
};

export const AgentFragmentLink = ({ catalogPathname, id, children }: AgentFragmentLinkProps) => {
	const router = useRouter();

	const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
		event.preventDefault();
		event.stopPropagation();
		if (isInside(router.path, catalogPathname)) router.pushQuery({ ...router.query, [OPEN_FRAGMENT_QUERY]: id });
		else void router.pushPath(catalogPathname, { [OPEN_FRAGMENT_QUERY]: id });
	};

	return (
		<a href={`#${id}`} onClick={onClick}>
			{children}
		</a>
	);
};

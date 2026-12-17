import IsMacService from "@core-ui/ContextServices/IsMac";
import { cn } from "@core-ui/utils/cn";
import { Icon } from "@ui-kit/Icon";
import { Fragment } from "react";

// const Cmd = ({ children }: { children }) => <span className="cmd">{children}</span>;

const getKeyComponent = (key: string, isMac: boolean): JSX.Element | string => {
	const keyComponents = {
		Mod: isMac ? <Icon icon="command" size="em" /> : "Ctrl",
		Alt: isMac ? <Icon icon="option" size="em" /> : "Alt",
		Shift: <Icon icon="arrow-big-up" size="em" />,
		ArrowUp: <Icon icon="arrow-up" size="em" />,
		ArrowDown: <Icon icon="arrow-down" size="em" />,
		Enter: <Icon icon="corner-down-left" size="em" />,
	};
	return keyComponents[key] ?? key;
};

const HotKey = ({ hotKey, className }: { hotKey: string; className?: string }) => {
	const isMac = IsMacService.value;
	const keys = hotKey.split("-");
	return (
		<div className={cn("flex text-[var(--color-resolve-comment-active-text)]", className)}>
			{keys.map((key, i) => (
				<Fragment key={key}>
					{getKeyComponent(key, isMac)}
					{i + 1 === keys.length || isMac ? null : "+"}
				</Fragment>
			))}
		</div>
	);
};

export default HotKey;

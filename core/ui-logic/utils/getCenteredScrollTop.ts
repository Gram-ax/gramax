export const getCenteredScrollTop = (container: HTMLElement, target: HTMLElement): number => {
	const containerRect = container.getBoundingClientRect();
	const targetRect = target.getBoundingClientRect();
	const targetTop = targetRect.top - containerRect.top + container.scrollTop;
	if (targetRect.height >= container.clientHeight) return targetTop;
	return targetTop - (container.clientHeight - targetRect.height) / 2;
};

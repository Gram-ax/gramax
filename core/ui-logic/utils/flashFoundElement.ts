const FOUND_CLASS = "is-found-article-element";

export const flashFoundElement = (element: HTMLElement) => {
	element.classList.add(FOUND_CLASS);
	element.addEventListener("animationend", () => element.classList.remove(FOUND_CLASS), { once: true });
};

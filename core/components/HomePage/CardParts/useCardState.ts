import { useCardLoading } from "@components/HomePage/CardParts/CardStore";
import { getCardState } from "@components/HomePage/CardParts/getCardState";
import useRemoteProgress from "@ext/git/actions/Clone/logic/useRemoteProgress";
import { type CatalogLink, isCloningStatus } from "@ext/navigation/NavigationLinks";
import { useCallback, useEffect, useState } from "react";

const useCardState = (link: CatalogLink) => {
	const [isCancel, setIsCancel] = useState(false);
	// The catalog can be on the page twice (its group and "Unpublished changes"); only the clicked card opens it.
	const [isOpening, setIsOpening] = useState(false);
	const isMoving = useCardLoading(link.name);
	const { isCloning, progress, error, start, clear, operationId } = useRemoteProgress(
		link.name,
		link.redirectOnClone,
		link.cloneCancelDisabled,
		setIsCancel,
	);
	const isCloneFinished = progress?.type === "finish";
	const isLinkCloning = isCloningStatus(link.status);

	useEffect(() => {
		if (isLinkCloning && !isCloning && !(isCloneFinished || progress?.type === "error")) start();
	}, [isLinkCloning, start, progress, isCloning, isCloneFinished]);

	// A finish kept past the clone would block the auto-start of the next clone on this card.
	useEffect(() => {
		if (isCloneFinished && !isLinkCloning) clear();
	}, [isCloneFinished, isLinkCloning, clear]);

	const markOpening = useCallback(() => setIsOpening(true), []);

	const state = getCardState(link.status, { isCloning, isCloneFinished, error, isLoading: isOpening || isMoving });
	return { state, isCloning, progress, operationId, error, isCancel, setIsCancel, markOpening, followClone: start };
};

export default useCardState;

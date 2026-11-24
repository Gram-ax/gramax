import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import { shuffleQuizContent } from "@ext/quiz/logic/shuffleQuizContent";

export default class SitePresenterQuizEvents implements EventHandlerCollection {
	private _refs = [];

	constructor(private _sitePresenter: SitePresenter) {}

	mount(): void {
		this._refs.push(
			// Read-side only: the editor saves the whole tree back, so a shuffle here would reorder the file.
			this._sitePresenter.events.on("before-return-content", ({ mutable, article, mode }) => {
				if (mode !== "read") return;
				mutable.content = shuffleQuizContent(mutable.content, !!article.props.quiz?.shuffleQuestions);
			}),
		);
	}
}

import "./logic/polyfills";
import "../../../core/ui-kit/index.css";
import "../../../core/styles/main.css";
import "../../../core/styles/chain-icon.css";
import type { PageProps } from "@components/Pages/models/Pages";
import { App } from "./components/App";
import { hydrate } from "./logic/hydrate";

declare global {
	interface Window {
		initialData: {
			data: PageProps;
		};
	}
}

const root = document.getElementById("root");
if (root) hydrate(root, <App initialData={window.initialData.data} />);

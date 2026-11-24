import { Admin } from "./components/Admin";
import { hydrate } from "./logic/hydrate";

const root = document.getElementById("root");
if (root) hydrate(root, <Admin data={window.initialData.data} />);

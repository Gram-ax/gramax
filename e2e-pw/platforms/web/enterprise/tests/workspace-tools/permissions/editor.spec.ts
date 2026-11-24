import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { describeToolsAccess } from "./permissions";

test.use({ role: "editor" });

describeToolsAccess("a workspace editor", true);

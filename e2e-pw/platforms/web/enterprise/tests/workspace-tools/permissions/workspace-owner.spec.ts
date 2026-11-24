import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { describeToolsAccess } from "./permissions";

test.use({ role: "workspaceOwner" });

describeToolsAccess("the workspace owner", true);

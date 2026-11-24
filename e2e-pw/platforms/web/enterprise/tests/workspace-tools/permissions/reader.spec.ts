import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { describeToolsAccess } from "./permissions";

test.use({ role: "reader" });

describeToolsAccess("a member whom only a stale tools file names Editor", false);

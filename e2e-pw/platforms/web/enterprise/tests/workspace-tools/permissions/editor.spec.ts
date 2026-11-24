import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { describeSkillsAccess, describeToolsAccess } from "./permissions";

test.use({ role: "editor" });

describeToolsAccess("a workspace editor", true);
describeSkillsAccess("a workspace editor", true);

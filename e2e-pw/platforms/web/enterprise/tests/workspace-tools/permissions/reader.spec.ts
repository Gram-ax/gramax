import { toolsTest as test } from "../../../fixtures/workspaceTools.fixture";
import { describeSkillsAccess, describeToolsAccess } from "./permissions";

test.use({ role: "reader" });

describeToolsAccess("a member whom only a stale tools file names Editor", false);
describeSkillsAccess("a member whom only a stale tools file names Editor", false);

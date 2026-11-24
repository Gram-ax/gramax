import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { describeDeleteAccess } from "./deleteAccess";

test.use({ role: "catalogOwner" });

describeDeleteAccess("its owner", "catalog-owner", true);

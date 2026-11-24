import type { SelectedSkill } from "../types/chat";
import { draftFieldsOfSkill, isAttachedSkill, isSameSkill, skillOfDraft } from "./selectedSkill";

const catalogSkill: SelectedSkill = { name: "Release note" };
const workspaceSkill: SelectedSkill = { name: "Release note", workspaceId: "release-note" };

/** A draft travels to the server and back as JSON, which drops the fields that are `undefined`. */
const throughDraft = (skill: SelectedSkill | null) => {
	const stored = JSON.parse(JSON.stringify({ text: "", updatedAt: 1, ...draftFieldsOfSkill(skill) }));
	return { stored, restored: skillOfDraft(stored) };
};

describe("isSameSkill", () => {
	test("tells a workspace skill from the catalog skill of the same name", () => {
		expect(isSameSkill(catalogSkill, workspaceSkill)).toBe(false);
		expect(isSameSkill(workspaceSkill, catalogSkill)).toBe(false);
	});

	test("tells two workspace skills of one name by their articles", () => {
		expect(isSameSkill(workspaceSkill, { name: "Release note", workspaceId: "release-note-2" })).toBe(false);
	});

	test("tells two skills of one scope by their names", () => {
		expect(isSameSkill(catalogSkill, { name: "Company style" })).toBe(false);
		expect(isSameSkill(workspaceSkill, { name: "Company style", workspaceId: "release-note" })).toBe(false);
	});

	test("knows a skill when it is chosen again", () => {
		expect(isSameSkill(catalogSkill, { ...catalogSkill })).toBe(true);
		expect(isSameSkill(workspaceSkill, { ...workspaceSkill })).toBe(true);
	});

	test("takes no skill for no skill, and never for a skill", () => {
		expect(isSameSkill(null, null)).toBe(true);
		expect(isSameSkill(null, catalogSkill)).toBe(false);
		expect(isSameSkill(workspaceSkill, null)).toBe(false);
	});
});

describe("a skill kept in the draft", () => {
	test("comes back as the catalog skill it was, with no workspace id in the draft", () => {
		const { stored, restored } = throughDraft(catalogSkill);

		expect(stored.selectedSkillName).toBe("Release note");
		expect(stored).not.toHaveProperty("selectedSkillWorkspaceId");
		expect(restored).toStrictEqual({ name: "Release note" });
	});

	test("comes back as the workspace skill it was, with its id", () => {
		const { stored, restored } = throughDraft(workspaceSkill);

		expect(stored).toMatchObject({ selectedSkillName: "Release note", selectedSkillWorkspaceId: "release-note" });
		expect(restored).toStrictEqual({ name: "Release note", workspaceId: "release-note" });
		expect(isSameSkill(restored, workspaceSkill)).toBe(true);
	});

	test("is no skill when none was chosen", () => {
		const { stored, restored } = throughDraft(null);

		expect(stored.selectedSkillName).toBeNull();
		expect(restored).toBeNull();
	});
});

describe("a draft that has no workspace id", () => {
	test("written before workspace skills existed restores its skill as a catalog one", () => {
		const restored = skillOfDraft({ selectedSkillName: "Release note" });

		expect(restored).toStrictEqual({ name: "Release note" });
		expect(isSameSkill(restored, catalogSkill)).toBe(true);
	});

	test("restores no skill when it names none, or is missing altogether", () => {
		expect(skillOfDraft({ selectedSkillName: null })).toBeNull();
		expect(skillOfDraft({ selectedSkillName: null, selectedSkillWorkspaceId: "release-note" })).toBeNull();
		expect(skillOfDraft(null)).toBeNull();
	});
});

describe("isAttachedSkill", () => {
	test("knows an attached workspace skill by its article after its author renamed it", () => {
		expect(isAttachedSkill(workspaceSkill, { name: "Release notes", workspaceId: "release-note" })).toBe(true);
	});

	test("tells the workspace skill from another article and from the catalog skill of the same name", () => {
		expect(isAttachedSkill(workspaceSkill, { name: "Release note", workspaceId: "other" })).toBe(false);
		expect(isAttachedSkill(workspaceSkill, catalogSkill)).toBe(false);
		expect(isAttachedSkill(catalogSkill, workspaceSkill)).toBe(false);
	});

	test("knows a catalog skill by its name, and nothing as attached when no skill is", () => {
		expect(isAttachedSkill(catalogSkill, { name: "Release note" })).toBe(true);
		expect(isAttachedSkill(null, catalogSkill)).toBe(false);
		expect(isAttachedSkill(null, workspaceSkill)).toBe(false);
	});
});

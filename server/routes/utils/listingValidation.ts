import {
  CAPTURE_VIEWS,
  PRIMARY_ROBOT_ID,
  SCENES,
  SKILL_TAG_IDS,
  isKnownCaptureViewTag,
  isKnownSceneTag,
  isKnownSkillId,
} from "@shared/taxonomy";

export function validateListingForPublish(input: {
  title: string;
  description: string;
  robotsSupported: unknown;
  tags: unknown;
  skills: unknown;
}): { ok: true } | { ok: false; message: string } {
  const title = String(input.title ?? "").trim();
  if (title.length < 8) return { ok: false, message: "Title must be at least 8 characters." };
  if (title.toLowerCase().startsWith("dataset ")) {
    return { ok: false, message: "Title is too generic. Please provide a descriptive title." };
  }
  if (title.startsWith("G1 | Dataset |")) {
    return {
      ok: false,
      message: "Title is still the auto-generated default. Please rename it to something descriptive.",
    };
  }

  const description = String(input.description ?? "").trim();
  if (description.length < 30) return { ok: false, message: "Description must be at least 30 characters." };

  const robots = Array.isArray(input.robotsSupported) ? (input.robotsSupported as any[]) : [];
  const robotIds = robots.map((r) => String(r)).filter(Boolean);
  if (robotIds.length < 1) return { ok: false, message: "Select at least one supported robot." };
  if (!robotIds.includes(PRIMARY_ROBOT_ID)) {
    return { ok: false, message: `Phase I requires including the primary robot: ${PRIMARY_ROBOT_ID}.` };
  }

  const tags = Array.isArray(input.tags) ? (input.tags as any[]) : [];
  const tagStrings = tags.map((t) => String(t)).filter(Boolean);
  const hasView = tagStrings.some((t) => isKnownCaptureViewTag(t));
  if (!hasView) {
    return {
      ok: false,
      message: `Select a capture view tag (${CAPTURE_VIEWS.join(", ")}).`,
    };
  }
  const hasScene = tagStrings.some((t) => isKnownSceneTag(t));
  if (!hasScene) {
    return {
      ok: false,
      message: `Select a scene tag (${SCENES.join(", ")}).`,
    };
  }

  const skills = Array.isArray(input.skills) ? (input.skills as any[]) : [];
  const skillIds = skills.map((s) => String(s)).filter(Boolean);
  if (skillIds.length < 1) return { ok: false, message: "Select at least one skill tag." };
  const unknownSkill = skillIds.find((id) => !isKnownSkillId(id));
  if (unknownSkill) {
    return {
      ok: false,
      message: `Unknown skill tag: ${unknownSkill}. Allowed: ${SKILL_TAG_IDS.join(", ")}`,
    };
  }

  return { ok: true };
}


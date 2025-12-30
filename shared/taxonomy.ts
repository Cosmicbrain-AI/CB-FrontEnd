import type { QcTier } from "./marketplace";

/**
 * Canonical taxonomy (Phase I / early Phase II)
 *
 * Goals:
 * - keep it small and usable (dropdowns, checkboxes)
 * - be stable enough for search/filtering
 * - align with our primary robot target: Unitree G1
 */

export const PRIMARY_ROBOT_ID = "g1" as const;

/**
 * Capture viewpoints.
 * Stored in `listing.tags`.
 */
export const CAPTURE_VIEWS = [
  "pov", // head/chest mounted POV
  "wrist",
  "tripod",
  "overhead",
  "multicam",
] as const;
export type CaptureView = (typeof CAPTURE_VIEWS)[number];

/**
 * Environment / scene buckets.
 * Stored in `listing.tags`.
 */
export const SCENES = [
  "kitchen",
  "living_room",
  "workbench",
  "warehouse",
  "factory",
  "lab",
  "outdoor",
  "other",
] as const;
export type Scene = (typeof SCENES)[number];

/**
 * Skill tags (task taxonomy).
 * Stored in `listing.skills`.
 */
export type SkillTag = {
  id: string;
  label: string;
  group: "manipulation" | "tool_use" | "assembly" | "navigation";
};

export const SKILL_TAGS: SkillTag[] = [
  { id: "pick_place", label: "Pick & place", group: "manipulation" },
  { id: "grasping", label: "Grasping", group: "manipulation" },
  { id: "open_close", label: "Open / close", group: "manipulation" },
  { id: "press_buttons", label: "Press buttons", group: "manipulation" },
  { id: "insertion", label: "Insertion / plugging", group: "manipulation" },
  { id: "stacking", label: "Stacking", group: "manipulation" },
  { id: "sorting", label: "Sorting", group: "manipulation" },
  { id: "wiping", label: "Wiping / cleaning", group: "tool_use" },
  { id: "cutting", label: "Cutting", group: "tool_use" },
  { id: "pouring", label: "Pouring", group: "tool_use" },
  { id: "screwing", label: "Screwing", group: "assembly" },
  { id: "assembly", label: "Assembly", group: "assembly" },
];

export const SKILL_TAG_IDS = SKILL_TAGS.map((t) => t.id) as ReadonlyArray<string>;

export function isKnownSkillId(id: string): boolean {
  return SKILL_TAG_IDS.includes(id);
}

export function isKnownCaptureViewTag(tag: string): tag is CaptureView {
  return (CAPTURE_VIEWS as readonly string[]).includes(tag);
}

export function isKnownSceneTag(tag: string): tag is Scene {
  return (SCENES as readonly string[]).includes(tag);
}

export function getSkillLabel(id: string): string {
  return SKILL_TAGS.find((t) => t.id === id)?.label ?? id;
}

export function slugifyForFilename(input: string): string {
  const raw = String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return raw.slice(0, 60) || "dataset";
}

export function suggestListingTitle(input: {
  primaryRobotId?: string;
  skillId?: string | null;
  scene?: string | null;
  captureView?: string | null;
  sourceName?: string | null;
}): string {
  const robot = input.primaryRobotId ?? PRIMARY_ROBOT_ID;
  const skill = input.skillId ? getSkillLabel(input.skillId) : "Dataset";
  const scene = input.scene ? input.scene.replace(/_/g, " ") : "";
  const view = input.captureView ? input.captureView : "";
  const source = input.sourceName ? input.sourceName.replace(/\.[a-z0-9]+$/i, "") : "";

  // Example: "G1 | Pick & place | kitchen | pov | kitchen_pickplace_take1"
  return [
    robot.toUpperCase(),
    skill,
    scene,
    view,
    source,
  ]
    .map((s) => String(s).trim())
    .filter(Boolean)
    .join(" | ");
}

export const QC_TIERS: readonly QcTier[] = ["Unverified", "Validated"] as const;

export function qcTierRank(tier: QcTier): number {
  return tier === "Validated" ? 2 : 1;
}

export function isQcTierAtLeast(tier: QcTier, minTier: QcTier): boolean {
  return qcTierRank(tier) >= qcTierRank(minTier);
}


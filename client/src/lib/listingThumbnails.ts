// Central mapping between DB `thumbnailKey` values and bundled image assets.
//
// Why this exists:
// - `thumbnailKey` is stored as a stable identifier (string) in the DB.
// - The client needs to translate that identifier into a concrete image import.
// - Keeping this mapping in one place avoids scattering `import ... from @assets/...` throughout the UI.

import robotCuttingOnions from "@assets/generated_images/Robot_cutting_onions_chef_7f1761b6.png";
import robotAssemblingPCB from "@assets/generated_images/Robot_assembling_PCB_electronics_de1d7aac.png";
import surgicalRobotRoom from "@assets/generated_images/Surgical_robot_operating_room_5e2d741e.png";
import warehouseRobotWheels from "@assets/generated_images/Warehouse_robot_on_wheels_7ded1ae9.png";
import robotCleaningFloor from "@assets/generated_images/Robot_cleaning_floor_home_efd3621f.png";
import gardenRobotWatering from "@assets/generated_images/Garden_robot_watering_plants_95d6461a.png";

// NOTE: The keys here must match what the server persists into `listings.thumbnailKey`.
// For Phase I we only support a small curated set.
const THUMBNAILS: Record<string, string> = {
  Robot_cutting_onions_chef_7f1761b6: robotCuttingOnions,
  Robot_assembling_PCB_electronics_de1d7aac: robotAssemblingPCB,
  Surgical_robot_operating_room_5e2d741e: surgicalRobotRoom,
  Warehouse_robot_on_wheels_7ded1ae9: warehouseRobotWheels,
  Robot_cleaning_floor_home_efd3621f: robotCleaningFloor,
  Garden_robot_watering_plants_95d6461a: gardenRobotWatering,
};

export function getListingThumbnailSrc(thumbnailKey: string | null | undefined): string | null {
  if (!thumbnailKey) return null;
  return THUMBNAILS[thumbnailKey] ?? null;
}

export function getListingThumbnailAlt(input: { title?: string | null; thumbnailKey?: string | null }): string {
  return input.title?.trim() || input.thumbnailKey?.trim() || "Listing thumbnail";
}

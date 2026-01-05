import { nanoid } from "nanoid";

export function makeCapturePublicId() {
  return `cap_${nanoid(10)}`;
}

export function makeListingPublicId(prefix: "ds" | "m" = "ds") {
  return `${prefix}_${nanoid(6)}`;
}

export function makeOrderId() {
  return `ord_${nanoid(10)}`;
}

export function makeEntitlementId() {
  return `ent_${nanoid(10)}`;
}

import type { ServiceId } from "../shared/inquiry";

export const serviceIcons = {
  appeal: "appeal",
  contract: "contract",
  authority: "institute",
  bidder: "offer",
} as const satisfies Record<ServiceId, string>;

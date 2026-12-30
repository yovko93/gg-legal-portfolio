// Fixed identifiers connect the cards, dialogs, draft selection and future API.
export const serviceIcons = {
  appeal: "appeal",
  contract: "contract",
  authority: "institute",
  bidder: "offer",
} as const;

export type ServiceId = keyof typeof serviceIcons;
export const serviceIds = Object.keys(serviceIcons) as ServiceId[];

export function isService(value: string | undefined): value is ServiceId {
  return !!value && Object.hasOwn(serviceIcons, value);
}

import { markIcon } from "@/components/layout/markIcon";

// The icon iPhones and iPads use when the site is added to the home screen.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return markIcon(size.width, { rounded: false });
}

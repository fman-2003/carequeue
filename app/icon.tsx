import { markIcon } from "@/components/layout/markIcon";

// The browser tab icon. Built once at build time (no request data is read).
export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return markIcon(size.width, { rounded: true });
}

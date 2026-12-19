/**
 * npm run favicon
 *
 * Writes app/favicon.ico from the same drawing as the app icons
 * (components/layout/markIcon.tsx). Run it again whenever the mark changes.
 *
 * Why a file and not code: Next only makes favicon.ico from a real .ico in
 * app/. Browsers use the generated app/icon.tsx, but crawlers, link previews
 * and a tab showing a JSON reply still ask for /favicon.ico by name.
 *
 * An .ico is a small index followed by the images. Each image here is a
 * PNG, which every current browser and Windows accept inside an .ico.
 */
import { writeFileSync } from "node:fs";
import { markIcon } from "@/components/layout/markIcon";

const SIZES = [16, 32, 48];
const OUT = "app/favicon.ico";

async function main() {
  const images = await Promise.all(
    SIZES.map(async (size) => Buffer.from(await markIcon(size, { rounded: true }).arrayBuffer())),
  );

  // Header: reserved (0), type (1 = icon), number of images.
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  // One 16-byte entry per image, pointing at where its bytes start.
  let offset = header.length + 16 * images.length;
  const entries = images.map((png, i) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(SIZES[i], 0); // width (all sizes here are under 256)
    entry.writeUInt8(SIZES[i], 1); // height
    entry.writeUInt8(0, 2); // no colour palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });

  writeFileSync(OUT, Buffer.concat([header, ...entries, ...images]));
  console.log(`Wrote ${OUT} (${SIZES.join(", ")} px, ${offset} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

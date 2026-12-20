import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { deflateSync } from "node:zlib";

const width = 320;
const height = 400;
const fixtures = [
  { slug: "teal-table-lamp", title: "PENCHANT Pilot — Teal Table Lamp", category: "home", price: "24.00", palette: ["e4eeeb", "177972", "134645"] },
  { slug: "orange-canvas-pack", title: "PENCHANT Pilot — Orange Canvas Pack", category: "accessories", price: "39.00", palette: ["f7e5d8", "df703b", "803b2c"] },
  { slug: "berry-trail-shoe", title: "PENCHANT Pilot — Berry Trail Shoe", category: "shoes", price: "52.00", palette: ["efe6f3", "945186", "4f385a"] },
  { slug: "gold-travel-mug", title: "PENCHANT Pilot — Gold Travel Mug", category: "outdoors", price: "18.00", palette: ["fff0cc", "d28e22", "67451b"] },
  { slug: "blue-desk-speaker", title: "PENCHANT Pilot — Blue Desk Speaker", category: "electronics", price: "34.00", palette: ["e2ecf8", "3f6fb3", "1e3655"] },
];

function pngChunk(name, data) {
  const payload = Buffer.concat([Buffer.from(name, "ascii"), data]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const size = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([size, payload, checksum]);
}

function imageFor({ slug, palette }) {
  const stride = width * 3 + 1;
  const scan = Buffer.alloc(stride * height);
  const ink = (hex) => Buffer.from(hex, "hex");
  const pixel = (x, y, rgb) => {
    if (x >= 0 && x < width && y >= 0 && y < height) {
      const at = y * stride + x * 3 + 1;
      scan[at] = rgb[0];
      scan[at + 1] = rgb[1];
      scan[at + 2] = rgb[2];
    }
  };
  const rect = (x, y, w, h, rgb) => {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) pixel(col, row, rgb);
    }
  };
  const ellipse = (x, y, rx, ry, rgb) => {
    for (let row = y - ry; row <= y + ry; row++) {
      for (let col = x - rx; col <= x + rx; col++) {
        if (((col - x) / rx) ** 2 + ((row - y) / ry) ** 2 <= 1) pixel(col, row, rgb);
      }
    }
  };
  const [paper, primary, deep] = palette.map(ink);
  rect(0, 0, width, height, paper);
  ellipse(160, 294, 103, 17, ink("c0b9ad"));

  if (slug === "teal-table-lamp") {
    rect(153, 154, 14, 119, deep);
    ellipse(160, 273, 49, 11, deep);
    for (let y = 104; y < 177; y++) {
      const half = 35 + Math.round((y - 104) * 0.42);
      rect(160 - half, y, half * 2, 1, primary);
    }
    ellipse(160, 177, 66, 7, deep);
  } else if (slug === "orange-canvas-pack") {
    ellipse(160, 111, 38, 20, deep);
    ellipse(160, 111, 24, 10, paper);
    ellipse(160, 154, 64, 38, primary);
    rect(96, 152, 128, 107, primary);
    ellipse(160, 257, 64, 23, primary);
    rect(116, 204, 88, 42, deep);
    rect(124, 209, 72, 3, paper);
  } else if (slug === "berry-trail-shoe") {
    rect(66, 253, 189, 15, deep);
    ellipse(228, 246, 27, 17, primary);
    ellipse(109, 225, 43, 29, primary);
    rect(66, 225, 163, 28, primary);
    rect(72, 203, 54, 26, primary);
    for (let i = 0; i < 3; i++) rect(128 + i * 14, 223 + i * 3, 11, 3, paper);
  } else if (slug === "gold-travel-mug") {
    ellipse(214, 198, 30, 43, deep);
    ellipse(214, 198, 19, 30, paper);
    rect(101, 138, 102, 123, primary);
    ellipse(152, 260, 51, 15, primary);
    ellipse(152, 139, 54, 12, deep);
    rect(110, 183, 84, 15, deep);
  } else {
    rect(91, 132, 138, 133, deep);
    ellipse(133, 199, 26, 26, primary);
    ellipse(187, 199, 26, 26, primary);
    ellipse(133, 199, 13, 13, deep);
    ellipse(187, 199, 13, 13, deep);
    rect(108, 245, 104, 4, paper);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(scan)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const args = process.argv.slice(2);
const photoOnly = args[2] === "--photo-only";
if (!(args.length === 2 || (args.length === 3 && photoOnly)) || args[0] !== "--out" || args[1].startsWith("-")) {
  console.error("Usage: node scripts/generate-pilot-fixtures.mjs --out NEW_DIRECTORY [--photo-only]");
  process.exitCode = 2;
} else {
  const out = resolve(args[1]);
  try {
    // This is a local authoring tool. It never signs in, reads a server, or
    // writes to Staging. Refuse an existing output directory.
    await mkdir(out);
    const listings = fixtures.map(({ slug, title, category, price }) => ({
      title, category, image: slug + ".png",
      ...(photoOnly ? {} : {
        brand: "PENCHANT Pilot Fixtures", price, storeUrl: "https://example.com/?penchant-pilot=" + slug,
      }),
    }));
    for (const fixture of fixtures) {
      await writeFile(join(out, fixture.slug + ".png"), imageFor(fixture), { flag: "wx" });
    }
    await writeFile(join(out, "listings.json"), JSON.stringify({
      purpose: photoOnly
        ? "local synthetic image-only PENCHANT fixtures; staging upload requires separate approval"
        : "local synthetic PENCHANT pilot fixtures; staging upload requires separate approval",
      listings,
    }, null, 2) + "\n", { flag: "wx" });
    console.log("Created five synthetic PNGs and listings.json locally. Nothing was uploaded.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Could not create fixtures.");
    process.exitCode = 1;
  }
}

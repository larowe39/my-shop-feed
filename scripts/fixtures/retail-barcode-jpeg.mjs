import jpeg from "jpeg-js";

const left = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const invert = (l) => l.replace(/[01]/g, (ch) => ch === "0" ? "1" : "0");
export const strip = (digits) => {
  const code = [...digits].map(Number);
  const leftBits = code.slice(1, 7).map((digit, index) => parity[code[0]][index] === "L"
    ? left[digit] : [...invert(left[digit])].reverse().join("")).join("");
  return "0".repeat(12) + "101" + leftBits + "01010" +
    code.slice(7).map((digit) => invert(left[digit])).join("") + "101" + "0".repeat(12);
};
export function synthetic(bits, turn = false) {
  const width = bits.length * 4;
  const height = 128;
  const pixels = Buffer.alloc(width * height * 4, 255);
  for (let y = 16; y < 110; y++) for (let x = 0; x < width; x++) {
    if (bits[x >> 2] !== "1") continue;
    const index = (y * width + x) * 4;
    pixels.fill(0, index, index + 3);
  }
  if (turn) {
    const rotated = Buffer.alloc(pixels.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      pixels.copy(rotated, (x * height + (height - 1 - y)) * 4, from, from + 4);
    }
    return new Uint8Array(jpeg.encode({ width: height, height: width, data: rotated }, 95).data);
  }
  return new Uint8Array(jpeg.encode({ width, height, data: pixels }, 95).data);
}

export function twoLabels(first, second, layout) {
  const w = 480;
  const h = 128;
  const width = layout === "side" ? w * 2 : w;
  const height = layout === "stack" ? h * 2 : h;
  const data = Buffer.alloc(width * height * 4, 255);
  for (const [n, code] of [first, second].entries()) {
    const bits = strip(code);
    const x0 = layout === "side" ? n * w : 0;
    const y0 = layout === "stack" ? n * h : 0;
    for (let y = y0 + 16; y < y0 + 110; y++) {
      for (let x = 0; x < w; x++) {
        if (bits[x >> 2] !== "1") continue;
        const i = (y * width + x + x0) * 4;
        data.fill(0, i, i + 3);
      }
    }
  }
  return new Uint8Array(jpeg.encode({ width, height, data }, 95).data);
}

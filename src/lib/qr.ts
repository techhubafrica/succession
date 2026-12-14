/**
 * Zero-dependency ISO/IEC 18004 QR Code generator (Byte mode, ECC Level M, Versions 1–12).
 * Produces crisp, camera-scannable SVG path data with a standard 4-module quiet zone.
 */

type VersionSpec = {
  version: number;
  totalData: number;
  eccPerBlock: number;
  groups: [count: number, dataCodewords: number][];
  alignments: number[];
};

// ISO/IEC 18004 Table 9 (Error Correction Level M) + Annex E alignment coordinates
const VERSIONS_M: VersionSpec[] = [
  { version: 1, totalData: 16, eccPerBlock: 10, groups: [[1, 16]], alignments: [] },
  { version: 2, totalData: 28, eccPerBlock: 16, groups: [[1, 28]], alignments: [6, 18] },
  { version: 3, totalData: 44, eccPerBlock: 26, groups: [[1, 44]], alignments: [6, 22] },
  { version: 4, totalData: 64, eccPerBlock: 18, groups: [[2, 32]], alignments: [6, 26] },
  { version: 5, totalData: 86, eccPerBlock: 24, groups: [[2, 43]], alignments: [6, 30] },
  { version: 6, totalData: 108, eccPerBlock: 16, groups: [[4, 27]], alignments: [6, 34] },
  { version: 7, totalData: 124, eccPerBlock: 18, groups: [[4, 31]], alignments: [6, 22, 38] },
  { version: 8, totalData: 154, eccPerBlock: 22, groups: [[2, 38], [2, 39]], alignments: [6, 24, 42] },
  { version: 9, totalData: 182, eccPerBlock: 22, groups: [[3, 36], [2, 37]], alignments: [6, 26, 46] },
  { version: 10, totalData: 216, eccPerBlock: 26, groups: [[4, 43], [1, 44]], alignments: [6, 28, 50] },
  { version: 11, totalData: 254, eccPerBlock: 30, groups: [[1, 50], [4, 51]], alignments: [6, 30, 54] },
  { version: 12, totalData: 290, eccPerBlock: 22, groups: [[6, 36], [2, 37]], alignments: [6, 32, 58] },
];

// GF(256) arithmetic with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

export function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, eccLen: number): Uint8Array {
  const gen = rsGeneratorPoly(eccLen);
  const rem = new Uint8Array(eccLen);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    for (let i = 0; i < eccLen - 1; i++) {
      rem[i] = rem[i + 1] ^ gfMul(gen[i + 1], factor);
    }
    rem[eccLen - 1] = gfMul(gen[eccLen], factor);
  }
  return rem;
}

function chooseVersion(byteLen: number): VersionSpec {
  for (const spec of VERSIONS_M) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const capacityBits = spec.totalData * 8;
    const requiredBits = 4 + countBits + byteLen * 8;
    if (requiredBits <= capacityBits) return spec;
  }
  throw new Error("QR payload exceeds supported Version 12 (ECC-M) capacity.");
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode indicator: Byte mode = 0100
  pushBits(0b0100, 4);
  // Character count indicator
  const countBits = spec.version <= 9 ? 8 : 16;
  pushBits(bytes.length, countBits);
  // Payload bytes
  for (const b of bytes) pushBits(b, 8);

  const capacityBits = spec.totalData * 8;
  // Terminator (up to 4 zero bits)
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(spec.totalData);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    out[i] = val;
  }
  // Pad codewords alternating 0xEC, 0x11
  const pads = [0xec, 0x11];
  for (let i = byteCount; i < spec.totalData; i++) {
    out[i] = pads[(i - byteCount) & 1];
  }
  return out;
}

function interleaveBlocks(dataCodewords: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;

  for (const [count, len] of spec.groups) {
    for (let i = 0; i < count; i++) {
      const block = dataCodewords.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(block);
      eccBlocks.push(rsComputeRemainder(block, spec.eccPerBlock));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const totalLen = spec.totalData + eccBlocks.length * spec.eccPerBlock;
  const result = new Uint8Array(totalLen);
  let idx = 0;

  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) result[idx++] = block[i];
    }
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (const block of eccBlocks) {
      result[idx++] = block[i];
    }
  }
  return result;
}

function computeFormatBits(mask: number): number {
  // ECC Level M = 00
  const data = (0b00 << 3) | (mask & 0b111);
  let rem = data << 10;
  for (let i = 4; i >= 0; i--) {
    if ((rem >>> (i + 10)) & 1) rem ^= 0x537 << i;
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i--) {
    if ((rem >>> (i + 12)) & 1) rem ^= 0x1f25 << i;
  }
  return (version << 12) | rem;
}

function maskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(grid: Uint8Array[], size: number): number {
  let score = 0;

  // Rule 1: runs of 5+ same-colored modules in rows and columns
  for (let r = 0; r < size; r++) {
    let runColor = grid[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (grid[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = grid[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (grid[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 3: finder-like 1:1:3:1:1 patterns
  const matchFinder = (line: Uint8Array, i: number) => {
    const p1 =
      line[i] === 1 && line[i + 1] === 0 && line[i + 2] === 1 && line[i + 3] === 1 &&
      line[i + 4] === 1 && line[i + 5] === 0 && line[i + 6] === 1 &&
      line[i + 7] === 0 && line[i + 8] === 0 && line[i + 9] === 0 && line[i + 10] === 0;
    const p2 =
      line[i] === 0 && line[i + 1] === 0 && line[i + 2] === 0 && line[i + 3] === 0 &&
      line[i + 4] === 1 && line[i + 5] === 0 && line[i + 6] === 1 &&
      line[i + 7] === 1 && line[i + 8] === 1 && line[i + 9] === 0 && line[i + 10] === 1;
    return p1 || p2;
  };
  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size - 11; c++) {
      if (matchFinder(grid[r], c)) score += 40;
    }
  }
  const colBuf = new Uint8Array(size);
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) colBuf[r] = grid[r][c];
    for (let r = 0; r <= size - 11; r++) {
      if (matchFinder(colBuf, r)) score += 40;
    }
  }

  // Rule 4: dark module balance
  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) dark += grid[r][c];
  }
  const pct = (dark * 100) / (size * size);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  score += k * 10;

  return score;
}

export type QrMatrix = {
  version: number;
  size: number;
  mask: number;
  modules: Uint8Array[];
};

export function generateQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = chooseVersion(bytes.length);
  const size = spec.version * 4 + 17;

  const base: Uint8Array[] = Array.from({ length: size }, () => new Uint8Array(size));
  const isFn: Uint8Array[] = Array.from({ length: size }, () => new Uint8Array(size));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    base[r][c] = dark ? 1 : 0;
    isFn[r][c] = 1;
  };

  // 1. Finder patterns + 1-module white separators
  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(r, c, dark);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // 2. Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // 3. Alignment patterns (skip only the 3 finder corners; alignment patterns legitimately sit on timing lines)
  const firstAlign = spec.alignments[0];
  const lastAlign = spec.alignments[spec.alignments.length - 1];
  for (const r of spec.alignments) {
    for (const c of spec.alignments) {
      if (
        (r === firstAlign && c === firstAlign) ||
        (r === firstAlign && c === lastAlign) ||
        (r === lastAlign && c === firstAlign)
      ) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(r + dr, c + dc, dist !== 1);
        }
      }
    }
  }

  // 4. Reserve format info areas + fixed dark module
  for (let i = 0; i <= 8; i++) {
    if (!isFn[8][i]) setFn(8, i, false);
    if (!isFn[i][8]) setFn(i, 8, false);
  }
  for (let i = size - 8; i < size; i++) {
    if (!isFn[8][i]) setFn(8, i, false);
    if (!isFn[i][8]) setFn(i, 8, false);
  }
  setFn(size - 8, 8, true);

  // 5. Version info areas (Versions >= 7)
  if (spec.version >= 7) {
    const vBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = Boolean((vBits >>> i) & 1);
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  // 6. Place interleaved data + ECC bits in standard upward/downward zigzag
  const dataCodewords = encodeDataCodewords(bytes, spec);
  const codewords = interleaveBlocks(dataCodewords, spec);
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip vertical timing column
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (isFn[r][c]) continue;
        let bit = 0;
        if (bitIndex < totalBits) {
          bit = (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
          bitIndex++;
        }
        base[r][c] = bit;
      }
    }
    upward = !upward;
  }

  // 7. Try all 8 masks, apply format bits, choose lowest penalty
  const applyFormat = (grid: Uint8Array[], mask: number) => {
    const bits = computeFormatBits(mask);
    // Bit 14 (MSB) to bit 0 (LSB)
    const bitAt = (pos: number) => (bits >>> pos) & 1;

    // Copy 1 (top-left)
    const rowCoords: [number, number][] = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    for (let i = 0; i < 15; i++) {
      const [r, c] = rowCoords[i];
      grid[r][c] = bitAt(14 - i);
    }
    // Copy 2 (bottom-left & top-right)
    for (let i = 0; i < 7; i++) {
      grid[size - 1 - i][8] = bitAt(14 - i);
    }
    for (let i = 0; i < 8; i++) {
      grid[8][size - 8 + i] = bitAt(7 - i);
    }
  };

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid: Uint8Array[] = base;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row) => row.slice());
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFn[r][c] && maskCondition(mask, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    applyFormat(candidate, mask);
    const score = penaltyScore(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestGrid = candidate;
    }
  }

  return { version: spec.version, size, mask: bestMask, modules: bestGrid };
}

export function qrToSvgDataUrl(text: string, quietZone = 4): string {
  const { size, modules } = generateQrMatrix(text);
  const full = size + quietZone * 2;
  const parts: string[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
      }
    }
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges">` +
    `<rect width="${full}" height="${full}" fill="#ffffff"/>` +
    `<path d="${parts.join("")}" fill="#000000"/>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

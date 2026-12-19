import {readFileSync} from 'node:fs';

const baseline = readFileSync(new URL('./strict-jpeg/rgb_420.jpg', import.meta.url));

// A legal APP15 marker distinguishes otherwise identical synthetic photographs.
export function syntheticJPEG(tag = []) {
  const size = tag.length + 2;
  return Buffer.concat([
    baseline.subarray(0, 2),
    Buffer.from([0xff, 0xef, size >> 8, size & 0xff, ...tag]),
    baseline.subarray(2)
  ]);
}

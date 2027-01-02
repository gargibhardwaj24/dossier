// The figure's head on its own, in today's look: the knob of the game switch.
import Raster from './raster';
import { anchors, drawFigure } from './figure';
import { stand } from './poses';
import { hairdo } from './strands';

const SIZE = 30; // art pixels each way
const MIDDLE = 40; // that far above the boots is the middle of the picture
const SCALE = 1.4; // CSS px per art pixel, or as near as whole screen pixels allow

/** Draws it on `canvas`, in the middle of a frame that is `room` px wide and high. */
export function drawPortrait(canvas, look, room) {
  const raster = new Raster(SIZE, SIZE, SIZE / 2, SIZE / 2 + MIDDLE);
  const pose = stand(0);
  const at = anchors(pose);
  const strands = hairdo();
  const hang = {};
  for (const [name, s] of Object.entries(strands)) {
    s.settle(at[name].x, at[name].y, 1);
    hang[name] = Array.from({ length: s.n }, (_, i) => ({ x: s.x[i], y: s.y[i] }));
  }
  drawFigure(raster, look, pose, { ...hang, bob: hang.bob[0] });
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(SIZE, SIZE);
  raster.paint(new Uint32Array(image.data.buffer), look.palette, false);
  ctx.putImageData(image, 0, 0);

  const dpr = window.devicePixelRatio || 1;
  const size = (SIZE * Math.max(1, Math.round(SCALE * dpr))) / dpr;
  canvas.style.width = canvas.style.height = `${size}px`;
  canvas.style.left = canvas.style.top = `${Math.round(((room - size) / 2) * dpr) / dpr}px`;
}

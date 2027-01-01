// Lets something else on the page stand in the snow without knowing how the snow
// works. The snow engine fills this in while it runs; without it there is no snow.
export const snow = {
  /** Snow-covered ledges on screen this frame. */
  ledges: [],
  /** press(ledge, x, radius, squash, spray): a foot comes down at viewport x. */
  press: null,
  /** Called with (x, y, radius, power) whenever a firecracker goes off. */
  onBlast: null,
};

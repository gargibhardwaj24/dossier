// Springs and strands go wrong when time moves in big steps, as it does on a slow
// device: this cuts a long frame into short ones. `fn` gets the length of each and
// how far through the frame it ends (0…1).
const SHORT = 1 / 50;

export function inSteps(dt, fn) {
  const n = Math.max(1, Math.ceil(dt / SHORT - 0.01));
  for (let i = 1; i <= n; i++) fn(dt / n, i / n);
}

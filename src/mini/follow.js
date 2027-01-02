// While somebody plays, the page scrolls along with the figure. Whoever scrolls it by
// hand has the last word: then it is left alone until the next arrow is pressed.
const { abs, exp, max, min } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** `high()` is how far up it can jump, in px at full size. */
export function createFollow(w, high) {
  const { view } = w.stage;
  let mine = false;
  let y = 0; // where the page is, in fractions of a pixel
  let put = 0; // where that left it: anywhere else is somebody else's doing
  let v = 0; // px/s
  let want = 0; // the speed it should get to
  let quick = 8; // and how soon, 1/s
  let pull = 4000; // but never more abruptly than that, px/s²
  let trip = null; // on its way to a certain place
  let rest = 9; // seconds since somebody else scrolled

  const end = () => window.__lenis?.limit ?? document.documentElement.scrollHeight - view.h;
  const go = (to) => {
    y = clamp(to, 0, end());
    if (window.__lenis) window.__lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo(0, y);
    put = window.scrollY;
  };
  /** As high up the window as it may stand: jumping must not take it out of sight. */
  const highest = () => min(view.h * 0.5, 58 * w.px + high() * w.u + 12);

  return {
    get mine() {
      return mine;
    },
    get rest() {
      return rest;
    },
    get travelling() {
      return trip !== null;
    },
    get atEnd() {
      return end() - y < 2;
    },

    /** From now on the page is scrolled from here, unless someone is at it right now. */
    take() {
      if (mine) return true;
      if (rest < 0.25) return false;
      mine = true;
      y = put = window.scrollY;
      v = want = 0;
      return true;
    },
    release() {
      mine = false;
      trip = null;
      v = want = 0;
      put = window.scrollY;
    },

    /** The first thing to happen in a frame, before anything is measured. */
    scroll(dt) {
      const now = window.scrollY;
      if (window.__lenis?.isScrolling === 'smooth' || abs(now - put) > 2) {
        this.release();
        rest = 0;
        return;
      }
      rest += dt;
      if (!mine) return;
      if (trip) {
        trip.t = min(1, trip.t + dt / trip.secs);
        go(trip.from + (trip.to - trip.from) * ease(trip.t));
        if (trip.t === 1) trip = null;
        return;
      }
      const more = (want - v) * (1 - exp(-dt * quick));
      v += abs(want) > abs(v) ? clamp(more, -pull * dt, pull * dt) : more;
      if (abs(v) > 2 || want) go(y + v * dt);
    },

    /** Somewhere else entirely, smoothly. */
    travel(to) {
      v = want = 0;
      trip = { from: y, to: clamp(to, 0, end()), t: 0, secs: clamp(abs(to - y) / 2400, 0.45, 1.3) };
    },
    drift(speed) {
      want = speed;
      quick = 5;
      pull = 2500;
    },
    halt() {
      want = 0;
      quick = 14;
    },

    /** It stands on something (or has only just jumped off it): keep that well inside
     *  the window, and high enough up for the next thing to show if possible. `hidden`:
     *  nobody can tell yet where that will be. */
    stand(s, next, hidden) {
      const { h } = view;
      const seen = h - 30 - w.covered;
      let off;
      if (s.spec.within) off = (end() - y) * 0.4; // the last stop: on to the very end
      else if (s.follow < 0.5) off = next && !s.spec.brief ? max(0, next.fy - seen) : 0; // stays where it is anyway
      else {
        const room = next ? seen - (next.fy - s.fy) : hidden && !s.spec.brief ? 0 : h;
        const low = clamp(room, highest(), h * 0.55);
        off = s.fy - clamp(s.fy, min(h * 0.36, low), low);
        if (s.follow > 1.25) off = min(0, off); // it is about to lift off and fade away
      }
      // (some things move faster than the page does)
      want = clamp((off * 4) / max(1, s.follow), -1000, s.spec.within ? 560 : 1000);
      quick = 12;
      pull = 3600;
    },

    /** It is on its way down: keep up with it, but only as far as the next landing.
     *  What is still hidden had better show up early. */
    fall(foot, speed, next, hidden) {
      const { h } = view;
      want = next || hidden ? clamp(speed + (foot - h * (next ? 0.36 : 0.22)) * 3.2, 0, 2400) : 0;
      if (next) want = min(want, next.follow < 0.5 ? 0 : (max(0, next.fy - h * 0.53) * 7) / max(1, next.follow));
      quick = 13;
      pull = 9000;
    },
  };
}

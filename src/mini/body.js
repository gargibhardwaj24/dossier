// The figure's body in a real physics world (cannon-es): a ball at the feet that
// weighs something, falls, lands, grips or slides. The ground is a solid block that
// is kept under the feet and tilted to the outline of whatever is stood on.
//
// Positions are measured from the surface it stands on or jumps to (its frame of
// reference), so scrolling never spoils a jump. Outside this file everything is px
// with y down; inside it is metres with y up.
import * as CANNON from 'cannon-es';

const PX = 60; // px per metre
const R = 0.2;
const STEP = 1 / 150;
export const GRAVITY = 2500; // px/s²
const Z = new CANNON.Vec3(0, 0, 1);

export default class Body {
  constructor(scale) {
    this.k = PX * scale;
    this.g = GRAVITY / PX;
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -this.g, 0) });
    this.world.solver.iterations = 12;
    const boot = new CANNON.Material('boot');
    const floor = new CANNON.Material('floor');
    this.contact = new CANNON.ContactMaterial(boot, floor, { friction: 0.5, restitution: 0 });
    this.world.addContactMaterial(this.contact);
    this.ball = new CANNON.Body({ mass: 1, material: boot, shape: new CANNON.Sphere(R), fixedRotation: true, linearDamping: 0 });
    this.ball.linearFactor.set(1, 1, 0);
    this.block = new CANNON.Body({ type: CANNON.Body.KINEMATIC, material: floor, shape: new CANNON.Box(new CANNON.Vec3(0.7, 0.5, 0.5)) });
    this.world.addBody(this.ball);
    this.world.addBody(this.block);
    this.want = 0; // speed the legs are trying for, px/s
    this.muscle = 1700; // how hard they push, px/s²
    this.ax = this.ay = 0; // outside pushes, px/s²
    this.glide = 900; // the speed from which the air holds it back, px/s
    this.impact = 0; // hardest landing since last asked, px/s
    this.air = 0; // seconds since the feet last touched something
    this.brace = false; // means to stop where it lands
    this.grip = 0.6;
    this.ball.addEventListener('collide', ({ contact }) => {
      const v = Math.abs(contact.getImpactVelocityAlongNormal());
      this.impact = Math.max(this.impact, v * this.k);
      if (!this.brace) return;
      // boots bite as they come down: the harder, the more sideways speed they take
      const { velocity } = this.ball;
      velocity.x = Math.sign(velocity.x) * Math.max(0, Math.abs(velocity.x) - v * this.grip);
    });
  }

  get x() {
    return this.ball.position.x * this.k;
  }
  get y() {
    return -(this.ball.position.y - R) * this.k;
  }
  get vx() {
    return this.ball.velocity.x * this.k;
  }
  get vy() {
    return -this.ball.velocity.y * this.k;
  }
  get grounded() {
    return this.air < 0.05;
  }

  place(x, y) {
    this.ball.position.set(x / this.k, -y / this.k + R, 0);
  }
  launch(vx, vy) {
    this.ball.velocity.set(vx / this.k, -vy / this.k, 0);
    this.air = 1;
  }

  /** Runs into something: no further that way. */
  halt() {
    this.ball.velocity.x = 0;
  }

  /** `ground(x)` → { y, slope, grip } under the feet, or null. */
  step(dt, ground) {
    const { ball, block, world, k } = this;
    const n = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const under = ground(this.x);
      const grip = (this.grip = under ? under.grip : 0);
      // cannon-es limits friction by impulse per step, not by force: without the
      // step length in here the boots would stick fast
      this.contact.friction = grip * h;
      const above = under && this.y < under.y + 9;
      const dropping = this.vy > -30;
      if (above && dropping) {
        // coming down, the boots stamp a level spot for themselves
        const lean = this.brace ? 0 : -Math.atan(under.slope);
        block.quaternion.setFromAxisAngle(Z, lean);
        block.position.set(ball.position.x + Math.sin(lean) * 0.5, -under.y / k - Math.cos(lean) * 0.5, 0);
      } else block.position.set(0, -1e4, 0);

      let push = 0;
      if (this.want && this.grounded) {
        const need = (this.want - this.vx) / h;
        const limit = this.muscle * (k / PX);
        push = Math.max(-limit, Math.min(limit, need));
        push += Math.sign(push) * grip * this.g * k; // enough to beat the friction too
        if (Math.abs(need) < Math.abs(push)) push = need + Math.sign(this.want) * grip * this.g * k * 0.98;
      }
      // air resistance only shows in long falls
      const fast = Math.max(0, this.vy - this.glide * (k / PX));
      ball.force.x += (push + this.ax) / k;
      ball.force.y += -(this.ay - fast * 5) / k;
      world.step(h);
      this.air = world.contacts.length ? 0 : this.air + h;
    }
  }

  /** Speed of the last landing, once. */
  landing() {
    const v = this.impact;
    this.impact = 0;
    return v;
  }
}

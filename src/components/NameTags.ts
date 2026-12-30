import * as THREE from 'three';

export interface Rider {
  id: string;
  name: string;
  /** Saddle number, small beside the name; left out for people. */
  number?: number;
  colour: string;
}

interface Tag extends Rider {
  el: HTMLElement;
  width: number;
  shown: boolean;
}

const _p = new THREE.Vector3();
/** Metres from the camera: full strength up to here, gone from there on. */
const NEAR = 16;
const FAR = 55;
/** A shown name keeps its place against a newcomer by this many pixels, so that two of them do not blink in turns. */
const HOLD = 6;

/** The names of the other riders over their heads: small, faint in the distance, and never one over another. */
export class NameTags {
  private readonly tags: Tag[];

  constructor(private readonly layer: HTMLElement, riders: readonly Rider[], private readonly most: number) {
    this.tags = riders.map((r) => {
      const el = document.createElement('span');
      el.className = 'name-tag';
      el.style.setProperty('--silk', r.colour);
      el.textContent = r.name;
      if (r.number !== undefined) {
        const small = document.createElement('small');
        small.textContent = String(r.number);
        el.append(small);
      }
      layer.append(el);
      return { ...r, el, width: el.offsetWidth, shown: false };
    });
  }

  /** `own` is the player's head: no name comes near it, or it would read as theirs. `anchorOf` gives the head a name belongs to, or null for a rider who is not to be named now. */
  update(camera: THREE.PerspectiveCamera, width: number, height: number, mirrored: boolean, own: THREE.Object3D | null, anchorOf: (id: string) => THREE.Object3D | null) {
    const ceiling = height > width ? 150 : 64;
    const floor = height * (height > width ? 0.62 : 0.68);
    // Clear of the running order on the right and, on a phone held sideways, of the buttons on both sides
    const left = height > width ? 4 : 170;
    const right = width - (height > width ? 108 : 214);
    let ownX = -Infinity;
    let ownY = 0;
    if (own) {
      own.getWorldPosition(_p).project(camera);
      if (_p.z < 1) ownX = ((mirrored ? -_p.x : _p.x) * 0.5 + 0.5) * width;
      ownY = (-_p.y * 0.5 + 0.5) * height;
    }
    const seen: { tag: Tag; metres: number; x: number; y: number }[] = [];
    for (const tag of this.tags) {
      const anchor = anchorOf(tag.id);
      if (anchor) {
        anchor.getWorldPosition(_p);
        _p.y += 0.42;
        const metres = _p.distanceTo(camera.position);
        _p.project(camera);
        const x = ((mirrored ? -_p.x : _p.x) * 0.5 + 0.5) * width;
        const y = (-_p.y * 0.5 + 0.5) * height;
        tag.width ||= tag.el.offsetWidth;
        const half = tag.width / 2;
        if (_p.z < 1 && metres < FAR && x > half + left && x < right - half && y > ceiling && y < floor && !(Math.abs(x - ownX) < half + 14 && y > ownY - 60 && y < ownY + 30)) {
          seen.push({ tag, metres, x, y });
          continue;
        }
      }
      this.show(tag, false);
    }
    seen.sort((a, b) => a.metres - b.metres);
    const placed: typeof seen = [];
    for (const s of seen) {
      const gap = s.tag.shown ? -HOLD : HOLD;
      const free = placed.length < this.most && !placed.some((o) => Math.abs(o.x - s.x) < (o.tag.width + s.tag.width) / 2 + gap && Math.abs(o.y - s.y) < 17 + gap / 2);
      this.show(s.tag, free);
      // A name on its way out still goes with its rider
      s.tag.el.style.transform = `translate(${(s.x - s.tag.width / 2).toFixed(1)}px, ${(s.y - 18).toFixed(1)}px)`;
      if (!free) continue;
      placed.push(s);
      s.tag.el.style.opacity = (0.88 * Math.min(1, (FAR - s.metres) / (FAR - NEAR))).toFixed(2);
    }
  }

  hide() {
    for (const tag of this.tags) this.show(tag, false);
  }

  dispose() {
    for (const tag of this.tags) tag.el.remove();
  }

  private show(tag: Tag, on: boolean) {
    if (!on && tag.shown) tag.el.style.opacity = '0';
    tag.shown = on;
  }
}

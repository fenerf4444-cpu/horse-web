import * as THREE from 'three';
import { BanterLine } from '../engine/BanterDirector';

interface Bubble {
  el: HTMLDivElement;
  line: BanterLine;
  age: number;
  x: number;
  y: number;
  h: number;
  w: number;
  placed: boolean;
}

const HORSE_ICON =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M20.6 9.6 15.9 4.4 15 2l-1.4 2C8.6 4.6 5.2 8.6 4.6 14c-.3 2.8-.9 5-2.1 8h9.8c-.2-2.8.8-4.9 3-6.4l1.9.3 1.5 1.7c.5.5 1.3.6 1.9.2l.9-.7c.5-.4.7-1 .5-1.6z"/></svg>';

const _p = new THREE.Vector3();

/** Comic speech bubbles pinned to moving 3D heads. Plain DOM so text stays crisp at any render scale. */
export class BanterBubbles {
  private readonly bubbles: Bubble[] = [];

  constructor(private readonly layer: HTMLElement) {}

  show(line: BanterLine, accent: string) {
    for (const b of this.bubbles) if (b.line.speakerId === line.speakerId) b.age = Math.max(b.age, b.line.duration);
    const el = document.createElement('div');
    el.className = `banter ${line.voice === 'horse' ? 'banter-horse' : 'banter-jockey'}`;
    el.style.setProperty('--accent', accent);
    const who = document.createElement('div');
    who.className = 'banter-who';
    if (line.voice === 'horse') who.innerHTML = HORSE_ICON;
    who.append(line.speakerLabel);
    const text = document.createElement('div');
    text.textContent = line.text;
    const tail = document.createElement('i');
    el.append(who, text, tail);
    this.layer.append(el);
    this.bubbles.push({ el, line, age: 0, x: 0, y: 0, w: el.offsetWidth, h: el.offsetHeight, placed: false });
  }

  update(dt: number, camera: THREE.PerspectiveCamera, width: number, height: number, directedShot: boolean, mirrored: boolean, anchorOf: (line: BanterLine) => THREE.Object3D | null) {
    // Keep clear of the running order and, held sideways, of the field across the top with the caller's line under it.
    const landscape = width > height;
    const top = landscape ? 102 : directedShot ? height * 0.09 + 12 : 200;
    const left = landscape && !directedShot ? 160 : 8;
    const bottom = height * (height > width ? 0.64 : 0.7);
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.age += dt;
      if (b.age > b.line.duration + 0.22) {
        b.el.remove();
        this.bubbles.splice(i, 1);
        continue;
      }
      b.el.classList.toggle('banter-out', b.age > b.line.duration);
      const anchor = anchorOf(b.line);
      if (!anchor) continue;
      anchor.getWorldPosition(_p);
      _p.y += b.line.voice === 'horse' ? 0.22 : 0.3;
      _p.project(camera);
      if (mirrored) _p.x = -_p.x;
      const behind = _p.z > 1;
      const px = behind ? width / 2 : (_p.x * 0.5 + 0.5) * width;
      const py = behind ? bottom : (-_p.y * 0.5 + 0.5) * height;
      const tx = THREE.MathUtils.clamp(px, b.w / 2 + left, width - b.w / 2 - 8);
      let ty = THREE.MathUtils.clamp(py - 14, top + b.h, bottom);
      // Newer bubbles win the spot; older ones move up.
      for (let j = i + 1; j < this.bubbles.length; j++) {
        const o = this.bubbles[j];
        if (Math.abs(o.x - tx) < (o.w + b.w) / 2 + 6 && Math.abs(o.y - ty) < Math.max(o.h, b.h) + 14) ty = Math.max(top + b.h * 0.6, o.y - o.h - 18);
      }
      const k = b.placed ? 1 - Math.exp(-16 * dt) : 1;
      b.x += (tx - b.x) * k;
      b.y += (ty - b.y) * k;
      b.placed = true;
      const tail = THREE.MathUtils.clamp(px - b.x, -b.w / 2 + 20, b.w / 2 - 20);
      b.el.style.transform = `translate(${(b.x - b.w / 2).toFixed(1)}px, ${(b.y - b.h).toFixed(1)}px)`;
      b.el.style.setProperty('--tail', `${tail.toFixed(1)}px`);
    }
  }

  clear() {
    this.bubbles.forEach((b) => b.el.remove());
    this.bubbles.length = 0;
  }
}

import * as THREE from 'three';

/**
 * The light that a horse keeps from the ground under it: a wide soft pool below the trunk and a small dark one under every foot,
 * which tightens as the hoof comes down and fades as it leaves. One quad and one draw call for the whole pair.
 */
export function createContactMaterial(uHoof: { value: THREE.Vector3[] }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: { uHoof },
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uHoof[4]; varying vec2 vAt;
      void main() {
        vec2 q = vAt / vec2(1.25, 0.46);
        float lit = 1.0 - 0.34 * exp(-dot(q, q) * 1.5);
        for (int i = 0; i < 4; i++) {
          vec2 d = (vAt - uHoof[i].xy) / vec2(1.25, 1.0);
          float near = uHoof[i].z, r = mix(0.24, 0.105, near);
          lit *= 1.0 - near * (0.62 * exp(-dot(d, d) / (r * r)) + 0.16 * exp(-dot(d, d) / (r * r * 7.0)));
        }
        vec2 rim = smoothstep(vec2(2.1, 0.95), vec2(1.5, 0.6), abs(vAt));
        gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - lit) * rim.x * rim.y);
      }`,
  });
}

/**
 * The painting itself, added to the shader of MeshStandardMaterial so that lights, shadows, fog and tone mapping of three.js stay.
 * Every kind of surface fills in the same few values; see Geometry in look/kit.ts for the masks that arrive in the attribute color.
 */
import type { WebGLProgramParametersWithUniforms } from 'three';

export type Kind = 'paint' | 'steel' | 'rubber' | 'wood' | 'cloth' | 'dark' | 'metal' | 'seat' | 'decal';

/** What uKind says to the one program of all surfaces that are not decals */
export const SURFACES = ['paint', 'steel', 'rubber', 'wood', 'cloth', 'dark', 'metal', 'seat'] as const;

const VERTEX_PARS = /* glsl */`
#ifndef USE_COLOR
  attribute vec3 color;
#endif
varying vec3 vMask;
varying vec3 vSpot;
varying vec3 vFace;
`;

const VERTEX = /* glsl */`
vMask = color;
vSpot = position;
vFace = normal;
`;

const PARS = /* glsl */`
uniform sampler2D uNoise;
uniform float uWorn;
uniform float uGaming;
uniform vec3 uBase;
uniform vec3 uCamoA;
uniform vec3 uCamoB;
uniform float uCamo;
uniform float uCoat;
uniform vec2 uCover;
uniform vec3 uSeat;
uniform float uSeated;
uniform vec4 uBand;
uniform vec4 uPanel;
uniform vec2 uPanelAt;
uniform vec2 uDeck;
varying vec3 vMask;
varying vec3 vSpot;
varying vec3 vFace;

vec3 dSurface;
float dRough;
float dMetal;
float dOpen;
float dHeight;
float dSign = 0.0;
vec3 dSignColor = vec3(0.0);

vec3 dLinear(vec3 c) { return pow(c, vec3(2.2)); }

/* A step that never gets sharper than a pixel, so that nothing flickers */
float dStep(float edge, float value) {
  float soft = max(fwidth(value), 0.02);
  return smoothstep(edge - soft, edge + soft, value);
}

void dMix(float how, vec3 color, float rough, float metal) {
  dSurface = mix(dSurface, color, how);
  dRough = mix(dRough, rough, how);
  dMetal = mix(dMetal, metal, how);
}

/* Small bumps of mud, chips and grain, after bumpmap_pars_fragment of three.js */
vec3 dBump(vec3 at, vec3 normal, float height, float side) {
  vec3 sx = normalize(dFdx(at)), sy = normalize(dFdy(at));
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * side;
  vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(det) * normal - grad);
}
`;

/** What all kinds begin with: the noise at this place, the masks and the direction of the surface */
const BEGIN = /* glsl */`
vec2 nuv = vUv;
vec4 fine = texture2D(uNoise, nuv * 3.1);
vec4 mid = texture2D(uNoise, nuv * 1.3 + vec2(0.37, 0.11));
vec4 wide = texture2D(uNoise, nuv * 0.55 + vec2(0.71, 0.53));
/* How much of a tile one pixel covers: what is finer than that fades out */
float pixel = length(fwidth(vSpot));
float near = 1.0 - smoothstep(0.0025, 0.009, pixel);
float edge = vMask.r, soil = vMask.g, open = vMask.b;
vec3 face = normalize(vFace);
float level = smoothstep(0.55, 0.85, face.y);
float upright = 1.0 - smoothstep(0.35, 0.7, abs(face.y));
/* Along a wall and up it */
vec2 wall = vec2(abs(face.x) > abs(face.z) ? vSpot.z : vSpot.x, vSpot.y);
dSurface = uBase;
dRough = 0.6;
dMetal = 0.0;
dOpen = mix(0.45, 1.0, open);
dHeight = 0.0;
`;

/** Dried dust and mud that climbs up from the ground, and the little that lies on level places */
const SOIL = /* glsl */`
float climb = soil + (mid.g - 0.5) * 0.55 + (fine.r - 0.5) * 0.25 * near;
float dust = smoothstep(0.12, 0.95, climb) * step(0.001, soil);
float settled = level * smoothstep(0.35, 1.0, wide.b) * (0.5 + 0.5 * (1.0 - open));
if (uWorn > 0.5) {
  /* A thin pale film over everything, thicker on what lies level */
  dMix(clamp(0.08 + level * 0.1 * mid.g + dust * 0.82 + settled * 0.45 + (1.0 - open) * 0.3, 0.0, 0.9), dLinear(vec3(0.60, 0.52, 0.39)) * (0.85 + 0.3 * fine.r), 0.95, 0.0);
  float splash = dStep(0.86, mid.a) * smoothstep(0.15, 0.6, soil);
  float caked = max(dStep(0.78, climb + (mid.a - 0.5) * 0.35) * step(0.3, soil), splash);
  dMix(caked, dLinear(vec3(0.33, 0.25, 0.17)) * (0.7 + 0.6 * fine.r), 0.92, 0.0);
  dHeight += caked * (0.0025 + 0.004 * mid.g) + dust * fine.r * 0.0008 * near;
} else {
  /* A gaming miniature has no dust on it */
  dMix((dust * 0.28 + settled * 0.07) * (1.0 - uGaming), dLinear(vec3(0.66, 0.59, 0.46)), 0.9, 0.0);
}
`;

const KINDS: Record<Kind, string> = {
  paint: /* glsl */`
    dRough = uWorn > 0.5 ? 0.68 : 0.46;
    /* Sprayed stripes of the camouflage, the same across hull, turret and gun */
    vec2 spray = vec2(vSpot.x + vSpot.y * 0.8, vSpot.z - vSpot.y * 0.6);
    if (uCamo > 0.5) {
      /* Long winding bands. The higher levels of the noise hold only its large shapes, which gives the soft run of a spray gun */
      vec2 bend = texture2D(uNoise, spray * 0.7 + 0.3, 2.0).bb - texture2D(uNoise, spray.yx * 0.7 + 0.8, 2.0).bb;
      vec2 across = vec2(spray.x * 1.5 + spray.y * 0.85, spray.y * 0.55 - spray.x * 0.26);
      float one = texture2D(uNoise, across + bend * 0.12, 1.5).b;
      float two = texture2D(uNoise, across * vec2(1.1, 1.2) - bend * 0.14 + vec2(0.43, 0.77), 1.5).b;
      float overspray = (fine.r - 0.5) * 0.07 * near;
      dSurface = mix(dSurface, uCamoA, smoothstep(uCover.x, uCover.x + 0.09, one + overspray));
      dSurface = mix(dSurface, uCamoB, smoothstep(uCover.y, uCover.y + 0.09, two + overspray));
    }
    /* A recognition panel on the roof and a band around the barrel in the colour of the player */
    if (uSeated > 0.5) {
      float band = step(abs(vSpot.x - uBand.x), uBand.y) * step(abs(vSpot.y - uBand.z), uBand.w) * step(abs(vSpot.z), uBand.w);
      vec2 from = abs(vSpot.xz - uPanelAt);
      float panel = step(from.x, uPanel.x) * step(from.y, uPanel.y) * step(uPanel.z, vSpot.y) * step(vSpot.y, uPanel.w) * level;
      float rim = max(step(uPanel.x - 0.006, from.x), step(uPanel.y - 0.008, from.y));
      dSign = max(band, panel);
      dSignColor = mix(uSeat, dLinear(vec3(0.92, 0.9, 0.84)), rim * panel);
    }
    dSurface *= 1.0 + (fine.r - 0.5) * 0.09 + (mid.g - 0.5) * 0.07;
    dRough += (fine.g - 0.5) * 0.12;
    /* Darker wash that has run into every corner and along every line */
    float deep = smoothstep(0.92, 0.35, open);
    if (uWorn > 0.5) {
      /* Sun and rain: pale clouds on level plates, darker stains elsewhere */
      float grey = dot(dSurface, vec3(0.3, 0.55, 0.15));
      dSurface = mix(dSurface, vec3(grey) * 1.25 + vec3(0.02, 0.015, 0.0), smoothstep(0.35, 0.95, wide.g) * (0.25 + 0.3 * level));
      dSurface *= 1.0 - 0.28 * smoothstep(0.55, 0.95, wide.b * 0.6 + mid.g * 0.4) - 0.08 * fine.a * near;
      dSurface = mix(dSurface, dSurface * vec3(0.35, 0.28, 0.2), deep * 0.85);
      /* Streaks of rain and of rust down the walls */
      float rain = texture2D(uNoise, vec2(wall.x * 4.3, wall.y * 0.35)).g;
      float run = texture2D(uNoise, vec2(wall.x * 3.1 + 0.19, wall.y * 0.45 + 0.6)).g;
      dSurface *= 1.0 - 0.3 * upright * smoothstep(0.65, 0.98, rain) * (0.4 + 0.9 * mid.b);
      dMix(upright * smoothstep(0.86, 1.0, run) * smoothstep(0.35, 0.8, wide.g) * 0.7, dLinear(vec3(0.42, 0.22, 0.09)), 0.85, 0.0);
      dMix(upright * smoothstep(0.86, 1.0, 1.0 - rain) * 0.3, dLinear(vec3(0.72, 0.66, 0.52)), 0.85, 0.0);
      /* Oil and fuel on the engine deck at the back */
      float deck = level * smoothstep(uDeck.x + 0.05, uDeck.x - 0.03, vSpot.x) * step(vSpot.y, uDeck.y);
      float oil = deck * dStep(0.72, mid.b * 0.65 + fine.g * 0.35);
      dMix(oil * 0.8, dSurface * 0.22 + vec3(0.004, 0.002, 0.0), 0.2, 0.1);
      /* Paint chipped at the edges, down to the primer and here and there to the steel */
      float bite = edge * (0.15 + 1.45 * mid.a) + (fine.g - 0.5) * 0.45 * near;
      float nick = dStep(0.965, fine.a * 0.6 + wide.a * 0.4 + edge * 0.1) * near;
      /* Chips come in places, not evenly along every edge */
      bite *= 0.55 + 0.75 * wide.r;
      float primer = max(dStep(0.92, bite) * step(0.3, edge), nick);
      float halo = dStep(0.7, bite) * step(0.3, edge) * (1.0 - primer);
      dSurface = mix(dSurface, dSurface * 1.45 + 0.02, halo * 0.7);
      dMix(primer, dLinear(vec3(0.21, 0.14, 0.10)), 0.7, 0.1);
      float bare = dStep(1.22, bite) * step(0.6, edge);
      dMix(bare, dLinear(vec3(0.52, 0.49, 0.45)), 0.34, 0.85);
      dHeight -= primer * 0.0012;
    } else {
      dSurface = mix(dSurface, dSurface * vec3(0.34, 0.3, 0.24), deep);
      /* Dry brushing: a lighter tone caught on the edges */
      float brush = smoothstep(0.25, 0.9, edge * (0.75 + 0.5 * fine.g));
      dSurface = mix(dSurface, dSurface * 1.75 + vec3(0.035, 0.032, 0.02), brush * 0.8);
      dHeight += fine.r * 0.00035 * near;
      if (uGaming > 0.5) {
        /* Painted light from above: plates that look up are lighter than the sides */
        dSurface *= mix(0.74, 1.2, smoothstep(-0.1, 0.95, face.y));
        /* A strong light line on every edge, so that the shape is read from far away */
        dSurface = mix(dSurface, dSurface * 1.6 + vec3(0.05, 0.047, 0.032), smoothstep(0.35, 0.8, edge) * 0.55);
        /* A little wear: a few dark chips where hands and hatches would rub */
        float chip = dStep(0.93, fine.a * 0.55 + wide.a * 0.45 + edge * 0.12) * step(0.35, edge) * near;
        dMix(chip * 0.85, dLinear(vec3(0.16, 0.11, 0.08)), 0.6, 0.15);
      }
    }
    /* Plated: it mirrors the room, and only the wash in the corners stays matt */
    if (uCoat > 0.5) { dMetal = 0.9 - 0.5 * deep; dRough = 0.26 + 0.3 * deep + (fine.g - 0.5) * 0.1; }
  `,
  steel: /* glsl */`
    dSurface *= 0.75 + 0.5 * fine.r;
    dRough = 0.5;
    dMetal = 0.55;
    float rust = smoothstep(0.35, 0.9, mid.g * 0.7 + (1.0 - open) * 0.4);
    dMix(rust * (uWorn > 0.5 ? 0.85 : 0.35), dLinear(vec3(0.38, 0.22, 0.12)) * (0.7 + 0.6 * fine.g), 0.85, 0.15);
    /* Polished where it rubs: the raised parts of the links */
    /* Only low down, where the tracks are: pipes and tools up on the hull are not rubbed bright */
    float shine = smoothstep(0.3, 0.95, edge * (0.6 + 0.8 * mid.a)) * smoothstep(0.2, 0.6, soil);
    dMix(shine * (uWorn > 0.5 ? 0.9 : 0.6), dLinear(vec3(0.66, 0.63, 0.58)), uWorn > 0.5 ? 0.28 : 0.42, 0.9);
    dSurface *= mix(0.4, 1.0, open);
  `,
  rubber: /* glsl */`
    dSurface *= 0.85 + 0.3 * fine.r;
    dSurface += edge * 0.012;
    dRough = 0.88;
  `,
  wood: /* glsl */`
    float grain = texture2D(uNoise, vec2(vSpot.x * 1.1, (vSpot.z + vSpot.y) * 11.0)).g;
    dSurface *= 0.65 + 0.7 * grain + 0.1 * (fine.r - 0.5);
    dSurface *= mix(0.4, 1.0, open);
    dSurface = mix(dSurface, dSurface * 1.5, edge * 0.5);
    if (uWorn > 0.5) dSurface = mix(dSurface, vec3(dot(dSurface, vec3(0.33))) * 0.9, smoothstep(0.4, 0.9, mid.b) * 0.6);
    dRough = 0.72;
  `,
  cloth: /* glsl */`
    float weave = sin(nuv.x * 1100.0) * sin(nuv.y * 1100.0) * (1.0 - smoothstep(0.0009, 0.0025, pixel));
    dSurface *= 1.0 + 0.12 * weave + (fine.r - 0.5) * 0.18 + (mid.g - 0.5) * (0.2 + 0.25 * uWorn);
    dSurface *= mix(0.45, 1.0, open);
    dSurface = mix(dSurface, dSurface * 1.4, edge * 0.4);
    dRough = 0.96;
    dHeight += (mid.g * 0.004 + weave * 0.0003);
  `,
  dark: /* glsl */`
    dSurface *= 0.8 + 0.4 * fine.r;
    dSurface += edge * 0.02;
    dRough = 0.55 + 0.3 * uWorn;
  `,
  /* What a tank is built up with: bare metal that is kept clean, so that its colour is seen from far away */
  metal: /* glsl */`
    dSurface *= 0.94 + 0.12 * fine.r;
    dRough = 0.34;
    dMetal = 0.35;
    dSurface *= mix(0.55, 1.0, open);
    dSurface *= mix(0.72, 1.16, smoothstep(-0.1, 0.95, face.y));
    dSurface = mix(dSurface, dSurface * 0.7 + vec3(0.36, 0.4, 0.46), smoothstep(0.3, 0.85, edge) * 0.75);
  `,
  /* In the colour of the player, or in that of the tank if it has none */
  seat: /* glsl */`
    dSurface = uSeated > 0.5 ? uSeat * 0.85 : uBase;
    dSurface *= mix(0.8, 1.08, smoothstep(-0.1, 0.95, face.y)) * mix(0.7, 1.0, open);
    dRough = 0.7;
  `,
  /* The sheet of the decals: its uv is its own, so the noise is taken by the place */
  decal: /* glsl */`
    nuv = vec2(vSpot.x + vSpot.z * 0.83, vSpot.y + vSpot.z * 0.41);
    fine = texture2D(uNoise, nuv * 3.1);
    mid = texture2D(uNoise, nuv * 1.9 + 0.3);
    vec4 ink = texture2D(map, vUv);
    dSurface = ink.rgb * (1.0 + (fine.r - 0.5) * 0.08);
    dRough = uWorn > 0.5 ? 0.8 : 0.62;
    float there = ink.a;
    if (uWorn > 0.5) {
      dSurface = mix(dSurface, dSurface * 0.72 + vec3(0.05, 0.042, 0.022), smoothstep(0.3, 0.9, mid.g));
      there *= 1.0 - 0.85 * dStep(0.83, mid.a * 0.7 + fine.g * 0.3);
      dSurface *= 1.0 - 0.3 * upright * smoothstep(0.62, 0.95, texture2D(uNoise, vec2(wall.x * 4.3, wall.y * 0.35)).g);
    }
    diffuseColor.a *= there;
  `,
};

/** The sign of the player goes on top of the weather, only a little dirtied, or nobody would find their tank */
const SIGN = /* glsl */`
/* Matt cloth, a little muted */
dMix(dSign * 0.94, dSignColor * 0.85 * (1.0 - uWorn * (0.22 * smoothstep(0.4, 0.95, mid.g) + 0.08 * fine.r)), 0.75, 0.0);
`;

/** Kinds that take dust: the dark holes stay as they are */
const SOILED: Record<Kind, boolean> = { paint: true, steel: true, rubber: true, wood: true, cloth: true, dark: false, metal: false, seat: false, decal: true };

const surface = (kind: Kind): string => [KINDS[kind], SOILED[kind] ? SOIL : '', kind === 'paint' ? SIGN : ''].join('\n');
/** All of them in one program, each in braces of its own: a program for every kind costs several times as long to compile */
const surfaces = (): string => SURFACES.map((kind, i) => `if (uKind == ${i}) {\n${surface(kind)}\n}`).join('\n');

export function patch(shader: WebGLProgramParametersWithUniforms, kind: Kind): void {
  const decal = kind === 'decal';
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERTEX_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX);
  // The decals keep their map for its uniform and uv, but it is read here
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + PARS + (decal ? '' : 'uniform int uKind;\n'))
    .replace('#include <map_fragment>', '')
    .replace('#include <color_fragment>', [BEGIN, decal ? surface(kind) : surfaces(), 'diffuseColor.rgb = dSurface;'].join('\n'))
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(dRough, 0.05, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(dMetal, 0.0, 1.0);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = dBump(-vViewPosition, normal, dHeight * near, faceDirection);')
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= dOpen;\nreflectedLight.indirectSpecular *= dOpen;');
}

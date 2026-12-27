import { MeshStandardMaterial, ShaderLib, type Texture, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { noiseTexture } from '../look/dress-textures';
import { dress } from '../look/dress';
import { LOOKS, SLOTS, TANKS, type Slot } from '../look/kit';

const standard = (m: unknown): MeshStandardMaterial => m as MeshStandardMaterial;
function compile(m: MeshStandardMaterial): WebGLProgramParametersWithUniforms {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader } as WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, undefined as unknown as WebGLRenderer);
  return shader;
}
const noiseOf = (m: MeshStandardMaterial): Texture => compile(m).uniforms.uNoise!.value as Texture;

describe('dress', () => {
  it('gives a material for every slot of every tank in every look, masks never used as colours', () => {
    for (const id of TANKS)
      for (const look of LOOKS) {
        const d = dress(id, look, '#ff0000');
        expect(Object.keys(d.materials).sort()).toEqual([...SLOTS].sort());
        for (const slot of SLOTS) expect(standard(d.materials[slot]).vertexColors).toBe(false);
        d.dispose();
      }
  });

  it('finds every place in the shader of three.js that it writes into', () => {
    const d = dress('tiger', 'diorama', null);
    for (const slot of SLOTS) {
      const { vertexShader, fragmentShader } = compile(standard(d.materials[slot]));
      expect(vertexShader).toContain('vMask = color;');
      for (const part of ['diffuseColor.rgb = dSurface;', 'roughnessFactor = clamp(dRough', 'metalnessFactor = clamp(dMetal', 'normal = dBump(', 'indirectDiffuse *= dOpen'])
        expect(fragmentShader, slot + ': ' + part).toContain(part);
    }
    d.dispose();
  });

  it('shares one program for each kind of surface between tanks and looks', () => {
    const a = dress('sherman', 'kit', null), b = dress('tiger', 'diorama', '#00f');
    const keys = (d: typeof a): string[] => SLOTS.map((s: Slot) => d.materials[s].customProgramCacheKey());
    expect(keys(a)).toEqual(keys(b));
    expect(new Set(keys(a)).size).toBe(SLOTS.length);
    a.dispose();
    b.dispose();
  });

  it('shares textures and frees them with the last tank', () => {
    const a = dress('sherman', 'kit', null), b = dress('t34', 'diorama', null);
    const noise = noiseOf(standard(a.materials.paint));
    expect(noiseOf(standard(b.materials.steel))).toBe(noise);
    let freed = 0;
    noise.addEventListener('dispose', () => freed++);
    a.dispose();
    a.dispose();
    expect(freed).toBe(0);
    b.dispose();
    expect(freed).toBe(1);
  });

  it('paints the three types of the table in colours of their own, without the camouflage and the dust', () => {
    const all = TANKS.map((id) => dress(id, 'table', null)), seen = all.map((d) => compile(standard(d.materials.paint)).uniforms);
    expect(new Set(seen.map((u) => (u.uBase!.value as { getHexString(): string }).getHexString())).size).toBe(TANKS.length);
    for (const u of seen) expect([u.uGaming!.value, u.uCamo!.value, u.uWorn!.value]).toEqual([1, 0, 0]);
    all.forEach((d) => d.dispose());
  });

  it('puts the sign of the player on only when there is one', () => {
    const none = dress('t34', 'kit', null), red = dress('t34', 'kit', '#ff0000');
    expect(compile(standard(none.materials.paint)).uniforms.uSeated!.value).toBe(0);
    expect(compile(standard(red.materials.paint)).uniforms.uSeated!.value).toBe(1);
    none.dispose();
    red.dispose();
  });

  it('spreads the noise evenly, so that a threshold means a share of the surface', () => {
    const data = noiseTexture().image.data as Uint8Array;
    for (let channel = 0; channel < 4; channel++) {
      let above = 0;
      for (let i = channel; i < data.length; i += 4) if (data[i]! > 191) above++;
      expect(above / (data.length / 4)).toBeGreaterThan(0.2);
      expect(above / (data.length / 4)).toBeLessThan(0.3);
    }
  });
});

import { describe, expect, it } from 'vitest';
import {
  CharacterSchema,
  ClipSchema,
  Mixer,
  StateMachine,
  StateMachineSchema,
  analyzeClipGeometry,
  apply,
  buildSkeleton,
  computeWorld,
  emptyPose,
  generateCrack,
  generateTalkClip,
  invert,
  multiply,
  presets,
  rotate,
  sampleClip,
  sampleKeys,
  skinMatrices,
  solveTwoBoneIK,
  standardClipSet,
  textTiming,
  translate,
  validateCharacter,
  validateClip,
  validateStateMachine,
  type Character,
} from '../src/index.ts';

/** Minimal humanoid-bust rig (no art needed for math tests). */
export function testCharacter(): Character {
  const att = { src: 'x.svg', x: 0, y: 0, width: 400, height: 520 };
  return CharacterSchema.parse({
    format: 'animatic.character/1',
    id: 'test',
    name: 'Test',
    width: 400,
    height: 520,
    bones: [
      { id: 'root', parent: null, pivot: [200, 520] },
      { id: 'torso', parent: 'root', pivot: [200, 500] },
      { id: 'neck', parent: 'torso', pivot: [200, 262] },
      { id: 'head', parent: 'neck', pivot: [200, 245], tip: [200, 230] },
      { id: 'eye_l', parent: 'head', pivot: [240, 160], scaleRange: [0, 1.3] },
      { id: 'eye_r', parent: 'head', pivot: [160, 160], scaleRange: [0, 1.3] },
      { id: 'pupil_l', parent: 'eye_l', pivot: [240, 160] },
      { id: 'pupil_r', parent: 'eye_r', pivot: [160, 160] },
      { id: 'brow_l', parent: 'head', pivot: [240, 125] },
      { id: 'brow_r', parent: 'head', pivot: [160, 125] },
      { id: 'upper_arm_r', parent: 'torso', pivot: [128, 300] },
      { id: 'forearm_r', parent: 'upper_arm_r', pivot: [116, 388] },
      { id: 'hand_r', parent: 'forearm_r', pivot: [110, 462], tip: [108, 500] },
      { id: 'upper_arm_l', parent: 'torso', pivot: [272, 300] },
      { id: 'forearm_l', parent: 'upper_arm_l', pivot: [284, 388] },
      { id: 'hand_l', parent: 'forearm_l', pivot: [290, 462], tip: [292, 500] },
    ],
    slots: [
      { id: 'torso', bone: 'torso', z: 1, attachments: { default: att }, defaultAttachment: 'default' },
      { id: 'head', bone: 'head', z: 5, attachments: { default: att }, defaultAttachment: 'default' },
      {
        id: 'mouth',
        bone: 'head',
        z: 6,
        attachments: Object.fromEntries(['rest', 'smile', 'open', 'sad', 'AI', 'E', 'O', 'U', 'MBP', 'FV', 'L'].map((k) => [k, att])),
        defaultAttachment: 'smile',
      },
      { id: 'hand_r', bone: 'hand_r', z: 4, attachments: { open: att, point: att, fist: att }, defaultAttachment: 'open' },
      { id: 'hand_l', bone: 'hand_l', z: 4, attachments: { open: att, point: att, fist: att }, defaultAttachment: 'open' },
    ],
  });
}

describe('math', () => {
  it('inverts and composes affine matrices', () => {
    const m = multiply(translate(10, 5), rotate(30));
    const p = apply(multiply(m, invert(m)), [3, 4]);
    expect(p[0]).toBeCloseTo(3);
    expect(p[1]).toBeCloseTo(4);
  });
  it('rotates clockwise on screen for positive degrees', () => {
    const p = apply(rotate(90), [1, 0]);
    expect(p[0]).toBeCloseTo(0);
    expect(p[1]).toBeCloseTo(1); // +x → +y (down)
  });
});

describe('skeleton', () => {
  const c = testCharacter();
  const skel = buildSkeleton(c);
  it('orders parents before children', () => {
    const idx = (id: string) => skel.order.findIndex((b) => b.id === id);
    for (const b of c.bones) if (b.parent) expect(idx(b.parent)).toBeLessThan(idx(b.id));
  });
  it('bind pose maps every layer to itself (identity skin)', () => {
    const skin = skinMatrices(skel, computeWorld(skel, emptyPose()));
    for (const m of skin.values()) {
      expect(m[0]).toBeCloseTo(1);
      expect(m[4]).toBeCloseTo(0);
      expect(m[5]).toBeCloseTo(0);
    }
  });
  it('child joints follow parent rotation', () => {
    const pose = emptyPose();
    pose.channels['upper_arm_r.rotation'] = 90;
    const w = computeWorld(skel, pose);
    const elbow = w.get('forearm_r')!;
    // Upper arm vector (-12, 88) rotated 90° clockwise → (-88, -12)
    expect(elbow[4]).toBeCloseTo(128 - 88);
    expect(elbow[5]).toBeCloseTo(300 - 12);
  });
  it('detects cycles and missing parents', () => {
    expect(() => buildSkeleton({ bones: [{ id: 'a', parent: 'b', pivot: [0, 0] }, { id: 'b', parent: 'a', pivot: [0, 0] }] })).toThrow(/cycle/);
    expect(() => buildSkeleton({ bones: [{ id: 'a', parent: 'zzz', pivot: [0, 0] }] })).toThrow(/missing parent/);
  });
});

describe('interpolation', () => {
  it('eases between keys and clamps outside', () => {
    const keys = [{ t: 0, v: 0, ease: 'linear' as const }, { t: 1, v: 10 }];
    expect(sampleKeys(keys, 0.5)).toBeCloseTo(5);
    expect(sampleKeys(keys, -1)).toBe(0);
    expect(sampleKeys(keys, 2)).toBe(10);
  });
  it('wraps across the loop boundary for looping clips', () => {
    const keys = [{ t: 1, v: 1, ease: 'linear' as const }, { t: 3, v: -1, ease: 'linear' as const }];
    // Loop duration 4: from t=3 (-1) to t=1+4 (1); t=0 is halfway → 0.
    expect(sampleKeys(keys, 0, 4)).toBeCloseTo(0);
    expect(sampleKeys(keys, 3.5, 4)).toBeCloseTo(-0.5);
  });
  it('idle loop is seamless', () => {
    const c = testCharacter();
    const clip = presets.idle(c);
    const a = sampleClip(clip, 0);
    const b = sampleClip(clip, clip.duration - 1e-6);
    for (const k of Object.keys(a.channels)) expect(b.channels[k]).toBeCloseTo(a.channels[k]!, 3);
  });
});

describe('mixer', () => {
  const c = testCharacter();
  const clips = standardClipSet(c);
  it('cross-fades without popping', () => {
    const m = new Mixer(clips);
    m.play(1, 'PointDown', { hold: true });
    m.update(clips.PointDown!.duration + 0.05);
    const before = m.pose().channels['upper_arm_r.rotation']!;
    m.play(1, 'WaveHello', { mix: 0.3 });
    m.update(0.001);
    const after = m.pose().channels['upper_arm_r.rotation']!;
    expect(Math.abs(after - before)).toBeLessThan(1);
  });
  it('emits complete once for one-shot clips and fades out unless held', () => {
    const m = new Mixer(clips);
    const token = m.play(1, 'WaveHello');
    const ev = [...m.update(1), ...m.update(1), ...m.update(1), ...m.update(1)];
    const completes = ev.filter((e) => e.name === 'complete');
    expect(completes).toHaveLength(1);
    expect(completes[0]!.token).toBe(token);
    expect(m.current(1)).toBeNull();
  });
  it('emits clip events', () => {
    const m = new Mixer(clips);
    m.play(1, 'WaveHello');
    const ev = m.update(1);
    expect(ev.some((e) => e.name === 'raised')).toBe(true);
  });
  it('additive tracks add on top', () => {
    const m = new Mixer(clips);
    m.play(0, 'Expr_neutral');
    m.play(2, 'Breathing');
    m.update(clips.Breathing!.duration * 0.45);
    expect(m.pose().channels['torso.scaleY']!).toBeGreaterThan(1.01);
  });
});

describe('IK', () => {
  it('reaches a reachable target exactly', () => {
    const root: [number, number] = [0, 0];
    const ik = solveTwoBoneIK(root, [100, 50], 80, 70, 1);
    const r = Math.PI / 180;
    const elbow = [Math.cos(ik.upper * r) * 80, Math.sin(ik.upper * r) * 80];
    const end = [elbow[0]! + Math.cos(ik.lower * r) * 70, elbow[1]! + Math.sin(ik.lower * r) * 70];
    expect(end[0]).toBeCloseTo(100, 4);
    expect(end[1]).toBeCloseTo(50, 4);
    expect(ik.reached).toBe(true);
  });
  it('reports unreachable targets and points straight at them', () => {
    const ik = solveTwoBoneIK([0, 0], [1000, 0], 80, 70);
    expect(ik.reached).toBe(false);
    expect(ik.upper).toBeCloseTo(0, 1);
  });
  it('pointAt clip places the arm toward the target', () => {
    const c = testCharacter();
    const clip = presets.pointAt(c, [20, 330]);
    const skel = buildSkeleton(c);
    const w = computeWorld(skel, sampleClip(clip, clip.duration));
    const wrist = w.get('hand_r')!;
    expect(Math.hypot(wrist[4] - 20, wrist[5] - 330)).toBeLessThan(2);
  });
});

describe('state machine', () => {
  const def = StateMachineSchema.parse({
    format: 'animatic.state-machine/1',
    id: 'sm',
    initial: 'A',
    states: {
      A: { transitions: [{ event: 'ON_INIT', target: 'B' }] },
      B: { clip: 'WaveHello', interruptible: false, transitions: [{ event: 'ON_ANIMATION_END', target: 'C' }, { event: 'ON_CLICK', target: 'D' }] },
      C: { transitions: [{ event: 'ON_TIMEOUT', after: 500, target: 'D' }, { event: 'ON_CLICK', target: 'D', guard: 'armed' }] },
      D: { transitions: [] },
    },
    global: [{ event: 'ON_DISMISS', target: 'A' }],
  });
  it('follows completion events and ignores input in non-interruptible states', () => {
    const sm = new StateMachine(def);
    sm.start();
    expect(sm.state).toBe('B');
    expect(sm.send({ type: 'ON_CLICK' })).toBe(false);
    expect(sm.send({ type: 'ON_ANIMATION_END', token: sm.token })).toBe(true);
    expect(sm.state).toBe('C');
  });
  it('ignores stale completion events (no duplicate transitions)', () => {
    const sm = new StateMachine(def);
    sm.start();
    const stale = sm.token;
    sm.send({ type: 'ON_ANIMATION_END', token: stale });
    expect(sm.state).toBe('C');
    sm.send({ type: 'ON_ANIMATION_END', token: stale });
    expect(sm.state).toBe('C');
  });
  it('fires timeouts deterministically and respects guards', () => {
    const sm = new StateMachine(def);
    sm.start();
    sm.send({ type: 'ON_ANIMATION_END', token: sm.token });
    sm.send({ type: 'ON_CLICK' });
    expect(sm.state).toBe('C');
    sm.update(0.4);
    expect(sm.state).toBe('C');
    sm.update(0.2);
    expect(sm.state).toBe('D');
    sm.send({ type: 'ON_DISMISS' });
    expect(sm.state).toBe('A');
  });
  it('validates structure', () => {
    const bad = StateMachineSchema.parse({ format: 'animatic.state-machine/1', id: 'x', initial: 'A', states: { A: { transitions: [{ event: 'ON_CLICK', target: 'Nope' }] } } });
    expect(validateStateMachine(bad).errors.length).toBeGreaterThan(0);
    expect(validateStateMachine(def).errors).toEqual([]);
  });
});

describe('dialogue & talk', () => {
  it('typing timeline pauses at punctuation', () => {
    const { chars } = textTiming('Hi. Yo', 10);
    expect(chars[3]!.t - chars[2]!.t).toBeGreaterThan(0.5);
  });
  it('text talk clip is labeled approximate and only uses known shapes', () => {
    const clip = generateTalkClip('Hey! My name is Albert.');
    expect(clip.meta?.lipSync).toBe('approximate-text');
    expect(validateClip(testCharacter(), ClipSchema.parse(clip))).toEqual([]);
  });
});

describe('procedural crack', () => {
  it('is deterministic per seed', () => {
    const o = { seed: 7, center: [200, 200] as [number, number], holeRadius: 80, crackRadius: 200 };
    expect(generateCrack(o)).toEqual(generateCrack(o));
    expect(generateCrack({ ...o, seed: 8 })).not.toEqual(generateCrack(o));
  });
});

describe('QA', () => {
  const c = testCharacter();
  it('accepts a valid character and all standard clips', () => {
    expect(validateCharacter(c).filter((i) => i.severity === 'error')).toEqual([]);
    for (const clip of Object.values(standardClipSet(c))) expect(validateClip(c, clip)).toEqual([]);
  });
  it('flags unknown bones and attachments', () => {
    const bad = ClipSchema.parse({ name: 'bad', duration: 1, bones: { nope: { rotation: [{ t: 0, v: 1 }] } }, slots: { mouth: { attachment: [{ t: 0, attachment: 'zzz' }] } } });
    const codes = validateClip(c, bad).map((i) => i.code);
    expect(codes).toContain('unknown-bone');
    expect(codes).toContain('unknown-attachment');
  });
  it('standard clips are rigid (no detached joints) and seamless', () => {
    for (const clip of Object.values(standardClipSet(c))) {
      const r = analyzeClipGeometry(c, clip);
      expect(r.maxJointDrift.value, clip.name).toBeLessThan(3.5);
      if (clip.loop && clip.duration > 0) expect(r.loopSeam!, clip.name).toBeLessThan(0.5);
    }
  });
  it('detects a detached joint and a rotation pop', () => {
    const bad = ClipSchema.parse({
      name: 'bad',
      duration: 1,
      bones: {
        forearm_r: { x: [{ t: 0, v: 0 }, { t: 1, v: 30 }] },
        head: { rotation: [{ t: 0, v: 0, ease: 'step' }, { t: 0.5, v: 90 }] },
      },
    });
    const codes = analyzeClipGeometry(c, bad).issues.map((i) => i.code);
    expect(codes).toContain('detached-joint');
    expect(codes).toContain('unnatural-rotation-speed');
  });
});

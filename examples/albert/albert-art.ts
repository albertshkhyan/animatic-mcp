/**
 * Hand-authored vector layers for the Albert showcase character.
 *
 * These are MANUALLY PREPARED layers (Phase 1 allows this), drawn from the written description
 * of the mascot: brown stylized hair, round glasses, cheerful anime-inspired face, dark shirt,
 * expressive eyes, pointing hand. They are a stand-in until the real reference artwork is
 * supplied and separated into layers; nothing here was produced by an AI image model.
 *
 * Every layer is drawn in the same 400×520 character space, in the bind pose.
 */

export const W = 400;
export const H = 520;

const C = {
  outline: '#2a1c16',
  skin: '#f8d6bd',
  skinShade: '#eab597',
  blush: '#f39a8e',
  hair: '#6e4327',
  hairLight: '#93603a',
  hairDark: '#4a2a17',
  shirt: '#272c38',
  shirtLight: '#363d4d',
  shirtDark: '#1a1e27',
  iris: '#5a3a22',
  irisDark: '#2b1a10',
  white: '#ffffff',
  mouth: '#7a2e2e',
  tongue: '#e0706b',
  frame: '#2b2b33',
};

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${body}</svg>\n`;

/** Capsule with outline (outline stroke underneath a fill stroke). */
const capsule = (x1: number, y1: number, x2: number, y2: number, w: number, fill: string, ow = 3) =>
  `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${C.outline}" stroke-width="${w + ow * 2}" stroke-linecap="round"/>` +
  `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${fill}" stroke-width="${w}" stroke-linecap="round"/>`;

const mirror = (body: string) => `<g transform="translate(${W} 0) scale(-1 1)">${body}</g>`;

// ------------------------------------------------------------------ body

const hairBack = svg(`
  <path d="M106 196 C92 150 100 92 138 66 C168 46 236 44 268 66 C304 92 310 150 294 196
           C286 214 276 222 268 226 L262 170 L138 170 L132 226 C122 222 112 212 106 196Z"
        fill="${C.hairDark}" stroke="${C.outline}" stroke-width="3" stroke-linejoin="round"/>`);

const neck = svg(`
  <path d="M182 222 L182 276 L218 276 L218 222Z" fill="${C.skin}" stroke="${C.outline}" stroke-width="3"/>
  <path d="M182 236 C192 246 208 246 218 236 L218 252 C206 258 194 258 182 252Z" fill="${C.skinShade}"/>`);

const torso = svg(`
  <path d="M112 300 C118 276 150 262 180 258 L220 258 C250 262 282 276 288 300
           L304 520 L96 520 Z" fill="${C.shirt}" stroke="${C.outline}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M178 258 C186 276 214 276 222 258" fill="${C.skin}" stroke="${C.outline}" stroke-width="3"/>
  <path d="M172 258 C182 284 218 284 228 258" fill="none" stroke="${C.shirtLight}" stroke-width="7" stroke-linecap="round"/>
  <path d="M150 330 C160 380 158 440 150 510" fill="none" stroke="${C.shirtDark}" stroke-width="4" stroke-linecap="round" opacity=".8"/>
  <path d="M250 330 C240 380 242 440 250 510" fill="none" stroke="${C.shirtDark}" stroke-width="4" stroke-linecap="round" opacity=".8"/>
  <path d="M120 300 C130 290 142 284 156 282" fill="none" stroke="${C.shirtLight}" stroke-width="3" stroke-linecap="round" opacity=".7"/>`);

// Right arm = character's right = viewer's LEFT. Joints: shoulder (128,300) elbow (116,388) wrist (110,462).
const upperArmR = capsule(128, 300, 116, 388, 38, C.shirt) +
  `<path d="M118 306 L109 380" stroke="${C.shirtLight}" stroke-width="4" stroke-linecap="round" opacity=".7"/>`;
const forearmR = capsule(116, 388, 110, 458, 32, C.shirt) +
  `<path d="M111 442 L110 460" stroke="${C.outline}" stroke-width="40" stroke-linecap="butt"/>` +
  `<path d="M111 444 L110 459" stroke="${C.shirtLight}" stroke-width="34" stroke-linecap="butt"/>`;

const handOpenR = `
  ${['M101 480 L99 503', 'M107 482 L106 508', 'M113 482 L113 508', 'M119 480 L120 502'].map((d) => `<path d="${d}" stroke="${C.outline}" stroke-width="11" stroke-linecap="round"/>`).join('')}
  <path d="M121 470 L130 488" stroke="${C.outline}" stroke-width="12" stroke-linecap="round"/>
  <ellipse cx="110" cy="476" rx="16" ry="15" fill="${C.outline}"/>
  ${['M101 480 L99 503', 'M107 482 L106 508', 'M113 482 L113 508', 'M119 480 L120 502'].map((d) => `<path d="${d}" stroke="${C.skin}" stroke-width="6" stroke-linecap="round"/>`).join('')}
  <path d="M121 470 L130 488" stroke="${C.skin}" stroke-width="7" stroke-linecap="round"/>
  <ellipse cx="110" cy="476" rx="13" ry="12" fill="${C.skin}"/>
  <path d="M104 470 C108 474 112 474 116 470" stroke="${C.skinShade}" stroke-width="2" fill="none"/>`;

const handPointR = `
  <path d="M104 482 L102 516" stroke="${C.outline}" stroke-width="12" stroke-linecap="round"/>
  <path d="M120 470 L126 484" stroke="${C.outline}" stroke-width="12" stroke-linecap="round"/>
  <circle cx="111" cy="477" r="15" fill="${C.outline}"/>
  <path d="M104 482 L102 516" stroke="${C.skin}" stroke-width="7" stroke-linecap="round"/>
  <path d="M120 470 L126 484" stroke="${C.skin}" stroke-width="7" stroke-linecap="round"/>
  <circle cx="111" cy="477" r="12" fill="${C.skin}"/>
  <path d="M109 486 C113 488 117 486 119 482 M108 480 C112 482 116 481 119 477" stroke="${C.skinShade}" stroke-width="2" fill="none" stroke-linecap="round"/>`;

const handFistR = `
  <circle cx="110" cy="478" r="16" fill="${C.outline}"/>
  <circle cx="110" cy="478" r="13" fill="${C.skin}"/>
  <path d="M100 486 C104 490 116 490 120 486 M103 480 L103 488 M110 481 L110 490 M117 480 L117 488" stroke="${C.skinShade}" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M120 470 C126 474 126 480 122 484" stroke="${C.outline}" stroke-width="2.5" fill="none"/>`;

// ------------------------------------------------------------------ head

const head = svg(`
  <ellipse cx="124" cy="172" rx="12" ry="17" fill="${C.skin}" stroke="${C.outline}" stroke-width="3"/>
  <ellipse cx="276" cy="172" rx="12" ry="17" fill="${C.skin}" stroke="${C.outline}" stroke-width="3"/>
  <path d="M124 166 C120 172 122 178 126 180 M276 166 C280 172 278 178 274 180" stroke="${C.skinShade}" stroke-width="2.5" fill="none"/>
  <path d="M128 148 C128 96 162 74 200 74 C238 74 272 96 272 148 C272 192 254 224 230 240
           C218 248 208 252 200 252 C192 252 182 248 170 240 C146 224 128 192 128 148Z"
        fill="${C.skin}" stroke="${C.outline}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M136 112 C160 128 240 128 264 112 L264 124 C240 140 160 140 136 124Z" fill="${C.skinShade}" opacity=".55"/>
  <ellipse cx="150" cy="206" rx="14" ry="8" fill="${C.blush}" opacity=".45"/>
  <ellipse cx="250" cy="206" rx="14" ry="8" fill="${C.blush}" opacity=".45"/>
  <path d="M199 190 C197 198 199 202 204 202" stroke="${C.skinShade}" stroke-width="3" fill="none" stroke-linecap="round"/>`);

const hairFront = svg(`
  <path d="M128 150 C116 104 140 70 176 62 C188 44 214 40 226 54 C262 58 290 92 276 150
           C272 132 266 118 258 110 C256 124 248 132 240 136 C242 124 238 112 230 104
           C224 120 212 128 198 130 C204 118 202 108 196 100 C186 116 172 126 158 128
           C164 116 164 106 160 98 C150 112 146 126 146 142 C140 136 134 140 128 150Z"
        fill="${C.hair}" stroke="${C.outline}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M196 56 C204 34 222 22 240 20 C228 30 222 42 222 56" fill="${C.hair}" stroke="${C.outline}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M150 84 C170 68 196 62 224 66" stroke="${C.hairLight}" stroke-width="6" fill="none" stroke-linecap="round" opacity=".9"/>
  <path d="M232 76 C248 82 260 94 266 108" stroke="${C.hairLight}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
  <path d="M130 150 C126 168 128 186 134 200 C140 186 142 170 140 152Z" fill="${C.hair}" stroke="${C.outline}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M270 150 C274 168 272 186 266 200 C260 186 258 170 260 152Z" fill="${C.hair}" stroke="${C.outline}" stroke-width="3" stroke-linejoin="round"/>`);

/** Eye white + lash line for the eye centred at (cx, cy). */
const eyeWhite = (cx: number) =>
  svg(`<path d="M${cx - 21} 166 C${cx - 20} 150 ${cx + 20} 150 ${cx + 21} 166 C${cx + 20} 182 ${cx - 20} 184 ${cx - 21} 166Z" fill="${C.white}" stroke="${C.outline}" stroke-width="2"/>`);
const eyelid = (cx: number, outer: 1 | -1) =>
  svg(`<path d="M${cx - 23} 162 C${cx - 18} 148 ${cx + 18} 147 ${cx + 23} 161" stroke="${C.outline}" stroke-width="5" fill="none" stroke-linecap="round"/>
       <path d="M${cx + 23 * outer} ${outer > 0 ? 161 : 162} l${5 * outer} -5" stroke="${C.outline}" stroke-width="3.5" stroke-linecap="round"/>`);
const pupil = (cx: number) =>
  svg(`<ellipse cx="${cx}" cy="167" rx="11" ry="13" fill="${C.iris}"/>
       <ellipse cx="${cx}" cy="169" rx="6.5" ry="8" fill="${C.irisDark}"/>
       <circle cx="${cx + 4}" cy="161" r="3.6" fill="${C.white}"/>
       <circle cx="${cx - 4}" cy="173" r="1.6" fill="${C.white}" opacity=".85"/>`);

const glasses = svg(`
  <circle cx="160" cy="166" r="31" fill="#cfe6ff" fill-opacity=".08" stroke="${C.frame}" stroke-width="4"/>
  <circle cx="240" cy="166" r="31" fill="#cfe6ff" fill-opacity=".08" stroke="${C.frame}" stroke-width="4"/>
  <path d="M191 162 C196 156 204 156 209 162" stroke="${C.frame}" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M129 160 L118 156 M271 160 L282 156" stroke="${C.frame}" stroke-width="4" stroke-linecap="round"/>
  <path d="M144 146 C150 141 156 140 162 140" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>
  <path d="M224 146 C230 141 236 140 242 140" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>`);

const brow = (cx: number, dir: 1 | -1) =>
  svg(`<path d="M${cx - 17 * dir} 123 C${cx - 6 * dir} 115 ${cx + 8 * dir} 114 ${cx + 18 * dir} 119" stroke="${C.hairDark}" stroke-width="6" fill="none" stroke-linecap="round"/>`);

// Mouth shapes, centred around (200, 222).
const m = (body: string) => svg(body);
const stroke = `stroke="${C.outline}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`;
export const MOUTHS: Record<string, string> = {
  rest: m(`<path d="M190 222 C196 225 204 225 210 222" fill="none" ${stroke}/>`),
  smile: m(`<path d="M184 216 C192 230 208 230 216 216" fill="none" ${stroke}/>`),
  open: m(`<path d="M182 214 C186 240 214 240 218 214 Z" fill="${C.mouth}" ${stroke}/><path d="M190 230 C196 224 206 224 211 230 C206 236 194 236 190 230Z" fill="${C.tongue}"/><path d="M185 215 L215 215" stroke="#fff" stroke-width="4"/>`),
  sad: m(`<path d="M188 226 C194 218 206 218 212 226" fill="none" ${stroke}/>`),
  AI: m(`<path d="M187 216 C189 234 211 234 213 216 C206 213 194 213 187 216Z" fill="${C.mouth}" ${stroke}/><path d="M192 228 C197 224 204 224 208 228 C204 231 196 231 192 228Z" fill="${C.tongue}"/>`),
  E: m(`<path d="M184 217 C190 228 210 228 216 217 C208 215 192 215 184 217Z" fill="${C.mouth}" ${stroke}/><path d="M188 218 L212 218" stroke="#fff" stroke-width="3"/>`),
  O: m(`<ellipse cx="200" cy="222" rx="8" ry="10" fill="${C.mouth}" ${stroke}/>`),
  U: m(`<ellipse cx="200" cy="222" rx="5.5" ry="6" fill="${C.mouth}" ${stroke}/>`),
  MBP: m(`<path d="M189 222 C196 220 204 220 211 222" fill="none" stroke="${C.outline}" stroke-width="4" stroke-linecap="round"/>`),
  FV: m(`<path d="M188 218 C194 228 206 228 212 218 Z" fill="${C.mouth}" ${stroke}/><path d="M191 218 L209 218 L208 222 L192 222Z" fill="#fff"/>`),
  L: m(`<path d="M188 216 C190 232 210 232 212 216 C206 213 194 213 188 216Z" fill="${C.mouth}" ${stroke}/><path d="M195 218 C198 214 202 214 205 218 L203 223 L197 223Z" fill="${C.tongue}"/>`),
};

export interface LayerFile {
  file: string;
  svg: string;
}

/** All layer files, keyed by slot → attachment. */
export function albertLayers(): Record<string, Record<string, LayerFile>> {
  const one = (name: string, body: string) => ({ default: { file: `${name}.svg`, svg: body } });
  return {
    hair_back: one('hair_back', hairBack),
    neck: one('neck', neck),
    torso: one('torso', torso),
    upper_arm_l: one('upper_arm_l', svg(mirror(upperArmR))),
    forearm_l: one('forearm_l', svg(mirror(forearmR))),
    hand_l: {
      open: { file: 'hand_l_open.svg', svg: svg(mirror(handOpenR)) },
      point: { file: 'hand_l_point.svg', svg: svg(mirror(handPointR)) },
      fist: { file: 'hand_l_fist.svg', svg: svg(mirror(handFistR)) },
    },
    upper_arm_r: one('upper_arm_r', svg(upperArmR)),
    forearm_r: one('forearm_r', svg(forearmR)),
    hand_r: {
      open: { file: 'hand_r_open.svg', svg: svg(handOpenR) },
      point: { file: 'hand_r_point.svg', svg: svg(handPointR) },
      fist: { file: 'hand_r_fist.svg', svg: svg(handFistR) },
    },
    head: one('head', head),
    mouth: Object.fromEntries(Object.entries(MOUTHS).map(([k, v]) => [k, { file: `mouth_${k}.svg`, svg: v }])),
    eye_white_r: one('eye_white_r', eyeWhite(160)),
    eye_white_l: one('eye_white_l', eyeWhite(240)),
    pupil_r: one('pupil_r', pupil(160)),
    pupil_l: one('pupil_l', pupil(240)),
    eyelid_r: one('eyelid_r', eyelid(160, -1)),
    eyelid_l: one('eyelid_l', eyelid(240, 1)),
    glasses: one('glasses', glasses),
    hair_front: one('hair_front', hairFront),
    brow_r: one('brow_r', brow(160, 1)),
    brow_l: one('brow_l', brow(240, -1)),
  };
}

/** Rig specification (humanoid-bust convention) — pivots match the drawings above. */
export const ALBERT_BONES = [
  { id: 'root', parent: null, pivot: [200, 520] },
  { id: 'torso', parent: 'root', pivot: [200, 500] },
  { id: 'neck', parent: 'torso', pivot: [200, 262] },
  { id: 'head', parent: 'neck', pivot: [200, 245], tip: [200, 74], minRotation: -18, maxRotation: 18 },
  { id: 'hair', parent: 'head', pivot: [200, 90] },
  { id: 'eye_r', parent: 'head', pivot: [160, 166], scaleRange: [0, 1.3] },
  { id: 'eye_l', parent: 'head', pivot: [240, 166], scaleRange: [0, 1.3] },
  { id: 'pupil_r', parent: 'eye_r', pivot: [160, 167] },
  { id: 'pupil_l', parent: 'eye_l', pivot: [240, 167] },
  { id: 'brow_r', parent: 'head', pivot: [160, 120] },
  { id: 'brow_l', parent: 'head', pivot: [240, 120] },
  { id: 'upper_arm_r', parent: 'torso', pivot: [128, 300] },
  { id: 'forearm_r', parent: 'upper_arm_r', pivot: [116, 388], minRotation: -10, maxRotation: 150 },
  { id: 'hand_r', parent: 'forearm_r', pivot: [110, 462], tip: [108, 504] },
  { id: 'upper_arm_l', parent: 'torso', pivot: [272, 300] },
  { id: 'forearm_l', parent: 'upper_arm_l', pivot: [284, 388], minRotation: -150, maxRotation: 10 },
  { id: 'hand_l', parent: 'forearm_l', pivot: [290, 462], tip: [292, 504] },
] as const;

/** slot → bone, z order. */
export const ALBERT_SLOTS: { id: string; bone: string; z: number; default: string; role?: string }[] = [
  { id: 'hair_back', bone: 'head', z: 0, default: 'default', role: 'hair_back' },
  { id: 'neck', bone: 'neck', z: 1, default: 'default', role: 'neck' },
  { id: 'torso', bone: 'torso', z: 2, default: 'default', role: 'torso' },
  { id: 'upper_arm_l', bone: 'upper_arm_l', z: 3, default: 'default', role: 'upper_arm_left' },
  { id: 'forearm_l', bone: 'forearm_l', z: 4, default: 'default', role: 'forearm_left' },
  { id: 'hand_l', bone: 'hand_l', z: 5, default: 'open', role: 'hand_left' },
  { id: 'upper_arm_r', bone: 'upper_arm_r', z: 6, default: 'default', role: 'upper_arm_right' },
  { id: 'forearm_r', bone: 'forearm_r', z: 7, default: 'default', role: 'forearm_right' },
  { id: 'hand_r', bone: 'hand_r', z: 8, default: 'open', role: 'hand_right' },
  { id: 'head', bone: 'head', z: 10, default: 'default', role: 'head' },
  { id: 'mouth', bone: 'head', z: 11, default: 'smile', role: 'mouth' },
  { id: 'eye_white_r', bone: 'eye_r', z: 12, default: 'default', role: 'eye_right' },
  { id: 'eye_white_l', bone: 'eye_l', z: 12.1, default: 'default', role: 'eye_left' },
  { id: 'pupil_r', bone: 'pupil_r', z: 13, default: 'default', role: 'pupil_right' },
  { id: 'pupil_l', bone: 'pupil_l', z: 13.1, default: 'default', role: 'pupil_left' },
  { id: 'eyelid_r', bone: 'eye_r', z: 14, default: 'default', role: 'eyelid_right' },
  { id: 'eyelid_l', bone: 'eye_l', z: 14.1, default: 'default', role: 'eyelid_left' },
  { id: 'glasses', bone: 'head', z: 15, default: 'default', role: 'glasses' },
  { id: 'hair_front', bone: 'hair', z: 16, default: 'default', role: 'hair_front' },
  { id: 'brow_r', bone: 'brow_r', z: 17, default: 'default', role: 'eyebrow_right' },
  { id: 'brow_l', bone: 'brow_l', z: 17.1, default: 'default', role: 'eyebrow_left' },
];

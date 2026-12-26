'use client';
import React, { useEffect, useRef, useState } from 'react';
import { incline, inclineSlide, SLIDE_DEFAULT_M, type Vec } from '../lib/physics/model';
import { projectileScene } from '../lib/physics/projectile-scene';
import { collisionScene } from '../lib/physics/collision-scene';
import { freeBodyScene } from '../lib/physics/freebody-scene';
import { COLLISION_SPAN_S, type CollisionParams } from '../lib/physics/model';
import { inclineScene, INCLINE_REST_FRAC } from '../lib/physics/incline-scene';
import { downloadPhysicsPng } from './physics-export';
import { playDurationMs } from '../lib/physics/play';
import { useSimClock } from './sim/useSimClock';
import { PlaybackButton } from './sim/PlaybackButton';
import { RANGE, SLIDER, sliderRange, type FreeBodyParams, type PhysicsData } from '../lib/physics/params';

/**
 * 물리 도해 SVG — json:diagram 의 `parameters` 형식(PLAN_PHYSICS_SVG_261103).
 * 좌표·라벨 자리는 lib/physics 가 계산하고 여기서는 그리기만 한다. 옛 형식은 그리지 않고 LegacyDiagramNotice 로 안내한다.
 */

type Lang = 'ko' | 'en' | 'es' | 'fr';

const COLOR: Record<string, string> = { weight: '#e8963c', normal: '#2fb58a', friction: '#e0558b', parallel: '#e2683c', perpendicular: '#e2683c', velocity: '#5aa9f0', v0: '#5aa9f0', gravity: '#2fb58a' };
const LABEL: Record<string, string> = { weight: 'mg', normal: 'N', friction: 'f', parallel: 'mg sinθ', perpendicular: 'mg cosθ', velocity: 'v(t)', v0: 'v₀', gravity: 'g' };

const I18N = {
    ko: {
        incline: '경사면 위 물체의 운동', projectile: '포물선 운동', formula: '계산 및 해석', reset: '초기화', download: '이미지로 저장', assume: '계산 조건', hint: '화살표를 누르면 그 힘의 뜻을 보여 줍니다', hintMotion: '화살표를 누르면 설명을 보여 줍니다',
        forces: '작용하는 힘', components: '중력 성분 분해', noFriction: '마찰 없는 경사면', scale: '화살표 길이는 힘의 크기에 비례',
        angle: '경사각 θ', mass: '질량 m', mu: '마찰계수 μ', launch: '발사각 θ', speed: '초기속력 v₀', time: '시간 t', play: '재생', pause: '일시정지',
        weight: '중력 mg', normalF: '수직항력 N', parallel: '경사 성분 mg sinθ', accel: '가속도 a', T: '비행 시간 T', H: '최고 높이 H', R: '사거리 R', v: '현재 속력 |v|',
        slides: '미끄러짐', stays: '정지(정지 마찰로 평형)', noSlide: '마찰이 버텨 미끄러지지 않습니다', slideNote: (m: number) => `정지 상태에서 경사를 따라 ${+m.toFixed(2)} m 이동`, slideT: (m: number) => `${+m.toFixed(2)} m 이동 시간`, vNow: '현재 속력 v', ideal: 'g = 9.81 m/s² · 공기저항 무시', muNote: ' · 정지·운동 마찰계수 같다고 가정', projNote: 'g = 9.81 m/s² · 공기저항 무시 · 발사·착지 높이 0 m · 가로·세로 같은 축척',
        collision: '충돌', before: '충돌 전', after: '충돌 후', still: '정지', m1: '질량 m₁', m2: '질량 m₂', v1: '속도 v₁', v2: '속도 v₂', e: '반발계수 e',
        elastic: '탄성 충돌', inelastic: '비탄성 충돌', perfectly_inelastic: '완전비탄성 충돌', noHit: '서로 멀어져 충돌하지 않음',
        pBefore: '운동량 (전)', pAfter: '운동량 (후)', keLoss: '운동에너지 손실', after1: '충돌 후 v₁′', after2: '충돌 후 v₂′', afterV: '충돌 후 함께 V',
        motion: '움직임 (t = 0 에 충돌)', colNote: '1차원 · 오른쪽이 + 방향 · 화살표 길이는 속도에 비례 · 움직임: 충돌 1초 전~1초 후, 공 크기와 거리는 실제 비율이 아님', hintCol: '슬라이더로 질량·속도를 바꿔 보세요',
        freeBody: '자유물체도', net: '알짜힘', balanced: '평형 (알짜힘 0)', showNet: '알짜힘 표시', fbNote: '각도: 0° = 오른쪽, 90° = 위',
        fbNoteRel: '크기가 주어지지 않아 화살표 길이는 같게 그림', dir: '방향', solvedN: '다른 힘과 균형으로 계산', liftOff: '다른 힘이 물체를 면에서 떼어 냄 — 수직항력 없음', forceCount: (n: number) => `힘 ${n}개`,
        desc: {
            weight: '중력 — 질량 × g, 언제나 수직 아래.', normal: '수직항력 — 면이 물체를 미는 힘. 면에 수직이고 크기는 mg cosθ.',
            friction: '마찰력 — 미끄러짐을 막는 방향(경사 위쪽).', parallel: '중력의 경사 방향 성분. 별도의 힘이 아니라 mg 를 나눈 것.',
            perpendicular: '중력의 면 수직 성분. 수직항력과 크기가 같고 방향이 반대.', velocity: '순간 속도. 공기 저항이 없어 수평 성분은 일정.',
            gravity: '중력 가속도 9.81 m/s² — 언제나 아래, 크기 일정.', v0: '초기 속도 — 발사각 θ 방향, 크기 v₀.',
            tension: '장력 — 줄이 물체를 당기는 힘, 줄 방향.', buoyancy: '부력 — 밀어낸 유체의 무게만큼 위로.', drag: '항력 — 유체 속 운동을 거스르는 힘.',
            applied: '가한 힘 — 외부에서 미는·당기는 힘.', spring: '탄성력 — 늘어나거나 줄어든 반대 방향.', other: '문제에서 주어진 힘.', net: '알짜힘 — 모든 힘의 벡터 합. 가속도 방향과 같다.',
        } as Record<string, string>,
    },
    en: {
        incline: 'Block on an Inclined Plane', projectile: 'Projectile Motion', formula: 'Calculation', reset: 'Reset', download: 'Save image', assume: 'Assumptions', hint: 'Tap an arrow to see what that force means', hintMotion: 'Tap an arrow for an explanation',
        forces: 'Forces', components: 'Gravity components', noFriction: 'Frictionless incline', scale: 'Arrow length is proportional to force',
        angle: 'Angle θ', mass: 'Mass m', mu: 'Friction μ', launch: 'Launch θ', speed: 'Speed v₀', time: 'Time t', play: 'Play', pause: 'Pause',
        weight: 'Gravity mg', normalF: 'Normal N', parallel: 'Along slope mg sinθ', accel: 'Accel. a', T: 'Flight time T', H: 'Max height H', R: 'Range R', v: 'Speed |v|',
        slides: 'slides', stays: 'stays (static friction balances)', noSlide: 'Friction holds the block — it does not slide', slideNote: (m: number) => `starts at rest and slides ${+m.toFixed(2)} m along the slope`, slideT: (m: number) => `Time for ${+m.toFixed(2)} m`, vNow: 'Speed now v', ideal: 'g = 9.81 m/s² · no air resistance', muNote: ' · static = kinetic friction', projNote: 'g = 9.81 m/s² · no air resistance · launch and landing at 0 m · equal axis scale',
        collision: 'Collision', before: 'Before', after: 'After', still: 'at rest', m1: 'Mass m₁', m2: 'Mass m₂', v1: 'Velocity v₁', v2: 'Velocity v₂', e: 'Restitution e',
        elastic: 'Elastic collision', inelastic: 'Inelastic collision', perfectly_inelastic: 'Perfectly inelastic', noHit: 'Moving apart — no collision',
        pBefore: 'Momentum (before)', pAfter: 'Momentum (after)', keLoss: 'KE lost', after1: 'After v₁′', after2: 'After v₂′', afterV: 'After, together V',
        motion: 'Motion (impact at t = 0)', colNote: '1-D · right is + · arrow length ∝ speed · motion: 1 s before to 1 s after impact, ball size and distance not to scale', hintCol: 'Change mass and velocity with the sliders',
        freeBody: 'Free-body diagram', net: 'Net force', balanced: 'Balanced (net force 0)', showNet: 'Show net force', fbNote: 'Angles: 0° = right, 90° = up',
        fbNoteRel: 'No magnitudes given — arrows drawn equal length', dir: 'direction', solvedN: 'from force balance', liftOff: 'The other forces lift it off the surface — no normal force', forceCount: (n: number) => `${n} forces`,
        desc: {
            weight: 'Gravity — mass × g, always straight down.', normal: 'Normal force — the surface pushing back, perpendicular to it, magnitude mg cosθ.',
            friction: 'Friction — opposes sliding (up the slope).', parallel: 'Component of gravity along the slope — part of mg, not a separate force.',
            perpendicular: 'Component of gravity into the surface — equal and opposite to N.', velocity: 'Instantaneous velocity. No air drag, so the horizontal part is constant.',
            gravity: 'Gravitational acceleration 9.81 m/s² — always down, constant.', v0: 'Initial velocity — along θ, magnitude v₀.',
            tension: 'Tension — pull along the string.', buoyancy: 'Buoyancy — weight of displaced fluid, upward.', drag: 'Drag — opposes motion through a fluid.',
            applied: 'Applied force — an external push or pull.', spring: 'Spring force — opposite to stretch or compression.', other: 'Force given in the problem.', net: 'Net force — vector sum of all forces; same direction as acceleration.',
        } as Record<string, string>,
    },
    es: {
        incline: 'Cuerpo en un plano inclinado', projectile: 'Movimiento parabólico', formula: 'Cálculos y explicación', reset: 'Restablecer', download: 'Guardar imagen', assume: 'Supuestos', hint: 'Toca una flecha para ver qué significa esa fuerza', hintMotion: 'Toca una flecha para ver la explicación',
        forces: 'Fuerzas', components: 'Componentes del peso', noFriction: 'Plano sin fricción', scale: 'La longitud de la flecha es proporcional a la fuerza',
        angle: 'Ángulo θ', mass: 'Masa m', mu: 'Fricción μ', launch: 'Ángulo θ', speed: 'Rapidez v₀', time: 'Tiempo t', play: 'Reproducir', pause: 'Pausa',
        weight: 'Peso mg', normalF: 'Normal N', parallel: 'Componente mg sinθ', accel: 'Aceleración a', T: 'Tiempo de vuelo T', H: 'Altura máx. H', R: 'Alcance R', v: 'Rapidez |v|',
        slides: 'se desliza', stays: 'en reposo (la fricción estática equilibra)', noSlide: 'La fricción lo sostiene: no se desliza', slideNote: (m: number) => `parte del reposo y recorre ${+m.toFixed(2)} m por el plano`, slideT: (m: number) => `Tiempo en ${+m.toFixed(2)} m`, vNow: 'Rapidez actual v', ideal: 'g = 9.81 m/s² · sin resistencia del aire', muNote: ' · fricción estática = cinética', projNote: 'g = 9.81 m/s² · sin resistencia del aire · lanzamiento y caída a 0 m · misma escala en ambos ejes',
        collision: 'Colisión', before: 'Antes', after: 'Después', still: 'en reposo', m1: 'Masa m₁', m2: 'Masa m₂', v1: 'Velocidad v₁', v2: 'Velocidad v₂', e: 'Restitución e',
        elastic: 'Colisión elástica', inelastic: 'Colisión inelástica', perfectly_inelastic: 'Perfectamente inelástica', noHit: 'Se alejan — no hay colisión',
        pBefore: 'Momento (antes)', pAfter: 'Momento (después)', keLoss: 'Energía cinética perdida', after1: 'Después v₁′', after2: 'Después v₂′', afterV: 'Después, juntos V',
        motion: 'Movimiento (choque en t = 0)', colNote: '1-D · derecha es + · longitud de flecha ∝ rapidez · movimiento: de 1 s antes a 1 s después del choque, tamaño y distancia sin escala', hintCol: 'Cambia la masa y la velocidad con los controles',
        freeBody: 'Diagrama de cuerpo libre', net: 'Fuerza neta', balanced: 'Equilibrio (fuerza neta 0)', showNet: 'Mostrar fuerza neta', fbNote: 'Ángulos: 0° = derecha, 90° = arriba',
        fbNoteRel: 'Sin magnitudes — flechas de igual longitud', dir: 'dirección', solvedN: 'por equilibrio de fuerzas', liftOff: 'Las otras fuerzas lo separan de la superficie — sin fuerza normal', forceCount: (n: number) => `${n} fuerzas`,
        desc: {
            weight: 'Peso — masa × g, siempre hacia abajo.', normal: 'Fuerza normal — la superficie empuja, perpendicular a ella, de magnitud mg cosθ.',
            friction: 'Fricción — se opone al deslizamiento (hacia arriba del plano).', parallel: 'Componente del peso a lo largo del plano — parte de mg, no otra fuerza.',
            perpendicular: 'Componente del peso hacia la superficie — igual y opuesta a N.', velocity: 'Velocidad instantánea. Sin aire, la parte horizontal es constante.',
            gravity: 'Aceleración de la gravedad 9.81 m/s² — siempre hacia abajo, constante.', v0: 'Velocidad inicial — en la dirección θ, magnitud v₀.',
            tension: 'Tensión — tira a lo largo de la cuerda.', buoyancy: 'Empuje — el peso del fluido desplazado, hacia arriba.', drag: 'Arrastre — se opone al movimiento en un fluido.',
            applied: 'Fuerza aplicada — un empuje o tirón externo.', spring: 'Fuerza elástica — opuesta al estiramiento o compresión.', other: 'Fuerza dada en el problema.', net: 'Fuerza neta — suma vectorial de todas las fuerzas; misma dirección que la aceleración.',
        } as Record<string, string>,
    },
    fr: {
        incline: 'Objet sur un plan incliné', projectile: 'Mouvement parabolique', formula: 'Calculs et explications', reset: 'Réinitialiser', download: 'Enregistrer l’image', assume: 'Hypothèses', hint: 'Touchez une flèche pour voir ce que représente cette force', hintMotion: 'Touchez une flèche pour voir l’explication',
        forces: 'Forces', components: 'Composantes du poids', noFriction: 'Plan sans frottement', scale: 'La longueur des flèches est proportionnelle à la force',
        angle: 'Angle θ', mass: 'Masse m', mu: 'Frottement μ', launch: 'Angle θ', speed: 'Vitesse v₀', time: 'Temps t', play: 'Lecture', pause: 'Pause',
        weight: 'Poids mg', normalF: 'Réaction N', parallel: 'Composante mg sinθ', accel: 'Accélération a', T: 'Durée du vol T', H: 'Hauteur max. H', R: 'Portée R', v: 'Vitesse |v|',
        slides: 'glisse', stays: 'immobile (le frottement statique équilibre)', noSlide: 'Le frottement le retient : il ne glisse pas', slideNote: (m: number) => `part du repos et glisse de ${+m.toFixed(2)} m le long du plan`, slideT: (m: number) => `Durée pour ${+m.toFixed(2)} m`, vNow: 'Vitesse actuelle v', ideal: 'g = 9.81 m/s² · sans frottement de l’air', muNote: ' · frottement statique = dynamique', projNote: 'g = 9.81 m/s² · sans frottement de l’air · départ et arrivée à 0 m · même échelle sur les deux axes',
        collision: 'Collision', before: 'Avant', after: 'Après', still: 'au repos', m1: 'Masse m₁', m2: 'Masse m₂', v1: 'Vitesse v₁', v2: 'Vitesse v₂', e: 'Restitution e',
        elastic: 'Collision élastique', inelastic: 'Collision inélastique', perfectly_inelastic: 'Parfaitement inélastique', noHit: 'Ils s’éloignent — pas de collision',
        pBefore: 'Quantité de mvt (avant)', pAfter: 'Quantité de mvt (après)', keLoss: 'Énergie cinétique perdue', after1: 'Après v₁′', after2: 'Après v₂′', afterV: 'Après, ensemble V',
        motion: 'Mouvement (choc à t = 0)', colNote: '1-D · la droite est + · longueur des flèches ∝ vitesse · mouvement : de 1 s avant à 1 s après le choc, taille et distance hors échelle', hintCol: 'Modifiez la masse et la vitesse avec les curseurs',
        freeBody: 'Diagramme des forces', net: 'Force résultante', balanced: 'Équilibre (résultante 0)', showNet: 'Afficher la résultante', fbNote: 'Angles : 0° = droite, 90° = haut',
        fbNoteRel: 'Intensités non données — flèches de même longueur', dir: 'direction', solvedN: 'par équilibre des forces', liftOff: 'Les autres forces le soulèvent de la surface — pas de force normale', forceCount: (n: number) => `${n} forces`,
        desc: {
            weight: 'Poids — masse × g, toujours vers le bas.', normal: 'Réaction normale — la surface repousse, perpendiculaire à elle, d’intensité mg cosθ.',
            friction: 'Frottement — s’oppose au glissement (vers le haut du plan).', parallel: 'Composante du poids le long du plan — une partie de mg, pas une autre force.',
            perpendicular: 'Composante du poids vers la surface — égale et opposée à N.', velocity: 'Vitesse instantanée. Sans air, la composante horizontale est constante.',
            gravity: 'Accélération de la pesanteur 9.81 m/s² — toujours vers le bas, constante.', v0: 'Vitesse initiale — dans la direction θ, intensité v₀.',
            tension: 'Tension — tire le long du fil.', buoyancy: 'Poussée d’Archimède — le poids du fluide déplacé, vers le haut.', drag: 'Traînée — s’oppose au mouvement dans un fluide.',
            applied: 'Force appliquée — une poussée ou traction extérieure.', spring: 'Force de rappel — opposée à l’allongement ou à la compression.', other: 'Force donnée dans l’énoncé.', net: 'Force résultante — somme vectorielle des forces ; même direction que l’accélération.',
        } as Record<string, string>,
    },
};
type T = typeof I18N.ko;
// 평형 합의 부동소수 찌꺼기(−1e-15)가 "-0.00" 으로 찍히지 않게 — 반올림해서 0 이면 부호를 뗀다
const f2 = (n: number) => { const s = n.toFixed(2); return Number(s) === 0 ? '0.00' : s; };

// 폰 폭에선 viewBox 여백을 잘라 도해를 키운다 — 760 폭을 340px 에 넣으면 0.45배라 라벨이 읽히지 않는다
const useNarrow = () => {
    const [narrow, setNarrow] = useState(false);
    useEffect(() => {
        const q = window.matchMedia('(max-width: 640px)');
        const on = () => setNarrow(q.matches);
        on();
        q.addEventListener('change', on);
        return () => q.removeEventListener('change', on);
    }, []);
    return narrow;
};

const Arrow: React.FC<{ id: string; from: Vec; to: Vec; dashed?: boolean; sel: string | null; onSel: (id: string) => void; t: T;
    label?: { x: number; y: number; text: string; fontSize: number } }> = ({ id, from, to, dashed, sel, onSel, t, label }) => {
    const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy);
    if (len < 4) return null;
    const ux = dx / len, uy = dy / len, hl = 12, color = COLOR[id];
    const head = `${to.x},${to.y} ${to.x - hl * ux + 6 * uy},${to.y - hl * uy - 6 * ux} ${to.x - hl * ux - 6 * uy},${to.y - hl * uy + 6 * ux}`;
    const on = sel === id;
    return (
        <g role="button" tabIndex={0} aria-label={`${LABEL[id]}: ${t.desc[id]}`} aria-pressed={on} opacity={sel !== null && !on ? 0.3 : 1}
            className="cursor-pointer transition-opacity [-webkit-tap-highlight-color:transparent] focus:outline-none focus-visible:outline-2 focus-visible:outline-orange-500" onClick={() => onSel(id)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSel(id); } }}>
            <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="transparent" strokeWidth={22} />
            <line x1={from.x} y1={from.y} x2={to.x - ux * hl * 0.6} y2={to.y - uy * hl * 0.6} stroke={color} strokeWidth={on ? 4.5 : 3}
                strokeDasharray={dashed ? '6 5' : undefined} strokeLinecap="round" />
            <polygon points={head} fill={color} />
            <text x={label?.x ?? to.x + ux * 18} y={label?.y ?? to.y + uy * 18} fill={color} fontSize={label?.fontSize ?? 15} fontWeight={700}
                textAnchor="middle" dominantBaseline="middle" className="[paint-order:stroke] stroke-white dark:stroke-slate-900 [stroke-width:4px]">
                {label?.text ?? LABEL[id]}</text>
        </g>
    );
};

const Slider: React.FC<{ label: string; value: number; range: readonly [number, number]; step: number; unit: string; onChange: (n: number) => void }> =
    ({ label, value, range, step, unit, onChange }) => (
    <label className="grid grid-cols-[4.75rem_minmax(0,1fr)_3.5rem] sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:gap-2.5 text-[11px] sm:text-[13px] min-h-9 sm:min-h-11 min-w-0">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <input type="range" min={range[0]} max={range[1]} step={step} value={value} aria-label={label} onChange={e => onChange(Number(e.target.value))}
            className="w-full min-w-0 accent-indigo-500" />
        <b className="tabular-nums text-right text-[11px] sm:text-[13px] text-slate-800 dark:text-slate-100">{step < 1 ? value.toFixed(2) : value}{unit}</b>
    </label>
);

// 힘 기호의 아래첨자(F_b) — 밑줄을 그대로 보이면 기호로 읽히지 않는다
const Sym: React.FC<{ s: string }> = ({ s }) => { const [a, b] = s.split('_'); return b ? <>{a}<sub>{b}</sub></> : <>{s}</>; };
const SvgSym: React.FC<{ s: string }> = ({ s }) => { const [a, b] = s.split('_'); return b ? <><tspan>{a}</tspan><tspan dy="0.3em" fontSize="0.7em">{b}</tspan></> : <>{s}</>; };

const Metrics: React.FC<{ items: [string, string][] }> = ({ items }) => (
    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 mt-2">
        {items.map(([k, v], i) => (
            <div key={i} className="rounded-xl bg-slate-50 dark:bg-white/[0.05] px-2 sm:px-3 py-1 sm:py-2 min-w-0">
                <dt className="text-[9px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate"><Sym s={k} /></dt>
                <dd className="text-xs sm:text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">{v}</dd>
            </div>))}
    </dl>
);

const Card: React.FC<{ title: string; sub: string; t: T; hint?: string; children: React.ReactNode; formula: string[]; note: string; caution?: string;
    file: string; onReset?: () => void; detail: string | null }> =
    ({ title, sub, t, hint, children, formula, note, caution, file, onReset, detail }) => {
    const [open, setOpen] = useState(false);
    const fig = useRef<HTMLElement>(null);
    // 계산 가정은 하단 고정 문구가 아니라 "계산 및 해석" 안에 둔다 — 매번 보이는 각주가 카드 밀도만 높였다
    const save = () => {
        const svg = fig.current?.querySelector<SVGSVGElement>('svg[role=img]');
        if (svg) downloadPhysicsPng(svg, { title, sub, filename: `physics-${file}.png` }).catch(e => console.error('[PhysicsDiagram] PNG 저장 실패', e));
    };
    return (
        <figure ref={fig} className="w-full my-4 sm:my-6 rounded-[2rem] border border-slate-200/50 dark:border-white/5 bg-white dark:bg-white/[0.07] shadow-2xl shadow-slate-200/30 dark:shadow-none px-4 sm:px-6 py-4">
            <header className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="break-keep text-[13px] sm:text-[15px] font-bold text-slate-800 dark:text-slate-100">{title}</h3>
                    <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400">{sub}</p>
                </div>
                <button onClick={save} title={t.download} aria-label={t.download}
                    className="text-slate-400 hover:text-indigo-500 transition-colors p-1 flex-shrink-0">
                    <i className="fa-solid fa-download text-xs" aria-hidden />
                </button>
            </header>
            {children}
            {caution && <p className="mt-1 text-[10px] sm:text-[11px] text-amber-600 dark:text-amber-400 break-keep">{caution}</p>}
            <p className="text-[11px] sm:text-[13px] text-slate-600 dark:text-slate-300 mt-2 min-h-5" aria-live="polite">{detail ?? hint ?? t.hint}</p>
            <div className="mt-2 flex items-center justify-between gap-3">
                <button className="text-[11px] sm:text-[13px] text-slate-700 dark:text-slate-200" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? '▾' : '▸'} {t.formula}</button>
                {/* 조절할 값이 없는 카드(자유물체도)는 되돌릴 것이 없다 — 강조·알짜힘은 같은 버튼을 다시 누르면 풀린다 */}
                {onReset && <button onClick={onReset} className="flex-shrink-0 rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">↺ {t.reset}</button>}
            </div>
            {open && <pre className="mt-1 text-xs leading-relaxed whitespace-pre-wrap rounded-xl bg-slate-50 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 p-3">{[...formula, '', `${t.assume}: ${note}`].join('\n')}</pre>}
        </figure>
    );
};

const InclineView: React.FC<{ init: { angleDeg: number; massKg: number; mu?: number; lengthM?: number }; title?: string; t: T }> = ({ init, title, t }) => {
    const [angle, setAngle] = useState(init.angleDeg), [mass, setMass] = useState(init.massKg), [mu, setMu] = useState(init.mu ?? 0), [frac, setFrac] = useState(INCLINE_REST_FRAC);
    const [tab, setTab] = useState<'forces' | 'components'>('forces');
    const [sel, setSel] = useState<string | null>(null);
    const narrow = useNarrow();
    const hasMu = init.mu !== undefined;
    const r = incline({ angleDeg: angle, massKg: mass, mu });
    const sc = inclineScene({ angleDeg: angle, massKg: mass, mu }, { tab, narrow, frac });
    const lengthM = init.lengthM ?? SLIDE_DEFAULT_M, slide = inclineSlide(r.accel, lengthM), T = slide?.T ?? 0, now = slide?.at(T * frac);
    const { playing, toggle: togglePlay, seek, reset } = useSimClock(playDurationMs(T), frac, setFrac);
    // 조건을 바꾸면 재생 중인 운동이 달라지므로 멈추고 처음으로
    const change = (set: (n: number) => void) => (n: number) => { if (playing) reset(0); set(n); };
    const vb = sc.viewBox, [o, top, foot] = sc.wedge, rad = (angle * Math.PI) / 180;
    return (
        <Card title={title ?? t.incline} t={t} sub={`${angle}° · ${+mass.toFixed(2)} kg · ${hasMu ? `μ ${mu.toFixed(2)}` : t.noFriction}`}
            detail={sel ? `${LABEL[sel]} — ${t.desc[sel]}` : null}
            onReset={() => { reset(INCLINE_REST_FRAC); setAngle(init.angleDeg); setMass(init.massKg); setMu(init.mu ?? 0); setSel(null); }}
            note={`${t.ideal}${hasMu ? t.muNote : ''}${slide ? ` · ${t.slideNote(lengthM)}` : ''}`} file={`inclined-plane-${angle}deg-${+mass.toFixed(2)}kg`}
            formula={[
                `mg = ${f2(mass)} × 9.81 = ${f2(r.weight)} N`,
                `N = mg cosθ = ${f2(r.normalForce)} N`,
                `mg sinθ = ${f2(r.parallel)} N`,
                ...(hasMu ? [`μN = ${f2(mu * r.normalForce)} N → ${r.moves ? t.slides : t.stays}`] : []),
                `a = ${hasMu ? '(mg sinθ − f) / m' : 'g sinθ'} = ${f2(r.accel)} m/s²`,
                ...(slide && now ? [`T = √(2L / a) = ${f2(T)} s (L = ${+lengthM.toFixed(2)} m)`, `s(t) = ½at² = ${f2(now.s)} m`, `v(t) = at = ${f2(now.v)} m/s`] : []),
            ]}>
            <div className="grid grid-cols-2 gap-1.5 mt-3" role="tablist">
                {(['forces', 'components'] as const).map(id => (
                    <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setSel(null); }}
                        className={`rounded-xl border border-slate-200 dark:border-white/10 py-1.5 sm:py-2 text-[11px] sm:text-[13px] ${tab === id ? 'bg-slate-100 dark:bg-white/10 font-bold text-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-300'}`}>
                        {t[id]}</button>))}
            </div>
            <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label={`θ ${angle}°, m ${mass} kg`} className="w-full h-auto block mt-2 text-slate-400 dark:text-slate-500">
                <line x1={vb.x} y1={sc.floorY} x2={vb.x + vb.w} y2={sc.floorY} stroke="currentColor" />
                <polygon points={`${o.x},${o.y} ${top.x},${top.y} ${foot.x},${foot.y}`} className="fill-slate-100 dark:fill-white/[0.06]" stroke="currentColor" strokeWidth={1.5} />
                <path d={`M ${o.x + 60} ${o.y} A 60 60 0 0 0 ${o.x + 60 * Math.cos(rad)} ${o.y - 60 * Math.sin(rad)}`} fill="none" stroke="currentColor" />
                <text x={sc.angleLabel.x} y={sc.angleLabel.y} fontSize={narrow ? 24 : 14} className="fill-slate-700 dark:fill-slate-200">θ = {angle}°</text>
                <rect x={sc.block.c.x - sc.block.w / 2} y={sc.block.c.y - sc.block.h / 2} width={sc.block.w} height={sc.block.h} rx={8}
                    fill="#8b7cf0" fillOpacity={0.75} stroke="#c9c0ff" strokeWidth={2} transform={`rotate(${sc.block.rot} ${sc.block.c.x} ${sc.block.c.y})`} />
                {sc.arrows.map(a => (
                    <Arrow key={a.id} id={a.id} from={a.from} to={a.to} dashed={a.dashed} sel={sel} t={t}
                        onSel={id => setSel(s => (s === id ? null : id))} label={sc.labels.find(l => l.id === a.id)} />))}
            </svg>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">{t.scale}{narrow && tab === 'components' ? ' · mg∥ = mg sinθ, mg⊥ = mg cosθ' : ''}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 mt-2">
                <Slider label={t.angle} value={angle} range={RANGE.angleDeg} step={1} unit="°" onChange={change(setAngle)} />
                <Slider label={t.mass} value={mass} range={sliderRange(SLIDER.massKg, init.massKg)} step={init.massKg > 100 ? 1 : 0.5} unit=" kg" onChange={change(setMass)} />
                {hasMu && <Slider label={t.mu} value={mu} range={RANGE.mu} step={0.05} unit="" onChange={change(setMu)} />}
            </div>
            {/* 정지 판정이면 같은 높이의 한 줄로 바꾼다 — 마찰 슬라이더로 경계를 넘을 때 아래 칸이 밀리지 않게 */}
            <div className="flex items-center gap-2 min-w-0 min-h-9 sm:min-h-11">
                {slide ? <>
                    <div className="flex-1 min-w-0">
                        <Slider label={t.time} value={Number((T * frac).toFixed(2))} range={[0, Number(T.toFixed(2))]} step={0.01} unit=" s" onChange={n => seek(Math.min(1, n / T))} />
                    </div>
                    <PlaybackButton playing={playing} onToggle={togglePlay} playLabel={t.play} pauseLabel={t.pause} />
                </> : <p className="text-[11px] sm:text-[13px] text-slate-600 dark:text-slate-300 break-keep">{t.noSlide}</p>}
            </div>
            <Metrics items={[[t.weight, `${f2(r.weight)} N`], [t.normalF, `${f2(r.normalForce)} N`], [t.parallel, `${f2(r.parallel)} N`], [t.accel, `${f2(r.accel)} m/s²`],
                ...(slide && now ? [[t.slideT(lengthM), `${f2(T)} s`], [t.vNow, `${f2(now.v)} m/s`]] as [string, string][] : [])]} />
        </Card>
    );
};

const ProjectileView: React.FC<{ init: { launchDeg: number; speed: number }; title?: string; t: T }> = ({ init, title, t }) => {
    const [deg, setDeg] = useState(init.launchDeg), [speed, setSpeed] = useState(init.speed), [frac, setFrac] = useState(0.5);
    const [sel, setSel] = useState<string | null>(null);
    const narrow = useNarrow();
    const sc = projectileScene({ launchDeg: deg, speed }, { frac, narrow });
    const p = sc.model, now = sc.now, vb = sc.viewBox, o = sc.origin;
    // 재생은 frac 만 움직인다 — 궤적·T·H·R 은 그대로, 공·속도 화살표·|v| 만 따라 바뀐다
    const { playing, toggle: togglePlay, seek, reset } = useSimClock(playDurationMs(p.T), frac, setFrac);
    // 조건을 바꾸면 재생 중인 궤적이 달라지므로 멈추고 처음으로
    const changeLaunch = (set: (n: number) => void) => (n: number) => { if (playing) reset(0); set(n); };
    const lab = (id: string) => sc.labels.find(l => l.id === id)!;
    const pick = (id: string) => setSel(s => (s === id ? null : id));
    const muted = 'fill-slate-500 dark:fill-slate-400';
    return (
        <Card title={title ?? t.projectile} t={t} hint={t.hintMotion} sub={`${deg}° · ${speed} m/s`} note={t.projNote} file={`projectile-${deg}deg-${speed}mps`}
            detail={sel ? `${LABEL[sel]} — ${t.desc[sel]}${sel === 'velocity' ? ` vₓ=${f2(now.vel.x)}, vᵧ=${f2(now.vel.y)} m/s` : ''}` : null}
            onReset={() => { reset(0.5); setDeg(init.launchDeg); setSpeed(init.speed); setSel(null); }}
            formula={[`x(t) = v₀ cosθ · t = ${f2(now.pos.x)} m`, `y(t) = v₀ sinθ · t − ½gt² = ${f2(now.pos.y)} m`,
                `T = 2v₀ sinθ / g = ${f2(p.T)} s`, `H = (v₀ sinθ)² / 2g = ${f2(p.H)} m`, `R = v₀² sin2θ / g = ${f2(p.R)} m`]}>
            <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label={`θ ${deg}°, v₀ ${speed} m/s`} className="w-full h-auto block mt-2 text-slate-400 dark:text-slate-500">
                <line x1={vb.x} y1={sc.floorY} x2={vb.x + vb.w} y2={sc.floorY} stroke="currentColor" />
                <polyline points={sc.path.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')} fill="none" stroke="#9b87f5" strokeWidth={2.5} strokeDasharray="7 6" />
                <path d={`M ${o.x + 40} ${o.y} A 40 40 0 0 0 ${o.x + 40 * Math.cos(sc.rad)} ${o.y - 40 * Math.sin(sc.rad)}`} fill="none" stroke="currentColor" />
                <line x1={sc.hx} y1={sc.floorY} x2={sc.hx} y2={sc.peak.y} stroke="currentColor" />
                <line x1={sc.hx - 5} y1={sc.peak.y} x2={sc.hx + 5} y2={sc.peak.y} stroke="currentColor" />
                <line x1={sc.hx} y1={sc.peak.y} x2={sc.peak.x} y2={sc.peak.y} stroke="currentColor" strokeDasharray="4 4" />
                {(['H', 'R', 'theta'] as const).map(id => { const l = lab(id); return (
                    <text key={id} x={l.x} y={l.y} fontSize={l.fontSize} textAnchor="middle" dominantBaseline="middle" className={muted}>{l.text}</text>); })}
                <Arrow id="v0" from={o} to={sc.arrows[0].to} sel={sel} onSel={pick} t={t} label={lab('v0')} />
                <circle cx={sc.ball.x} cy={sc.ball.y} r={9} fill={COLOR.weight} stroke="#fff" strokeWidth={2} />
                <Arrow id="velocity" from={sc.ball} to={sc.arrows[1].to} sel={sel} onSel={pick} t={t} label={lab('velocity')} />
                <Arrow id="gravity" from={sc.ball} to={sc.arrows[2].to} sel={sel} onSel={pick} t={t} label={lab('gravity')} />
            </svg>
            {/* 넓은 화면 3칸이면 시간 칸에 버튼까지 들어가 막대가 30px 남짓으로 눌린다 — 발사각·속력 2칸, 시간+재생은 한 줄 전체 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 mt-2">
                <Slider label={t.launch} value={deg} range={RANGE.launchDeg} step={1} unit="°" onChange={changeLaunch(setDeg)} />
                <Slider label={t.speed} value={speed} range={sliderRange(SLIDER.speed, init.speed)} step={1} unit=" m/s" onChange={changeLaunch(setSpeed)} />
                <div className="flex items-center gap-2 min-w-0 sm:col-span-2">
                    <div className="flex-1 min-w-0">
                        <Slider label={t.time} value={Number((p.T * frac).toFixed(2))} range={[0, Number(p.T.toFixed(2))]} step={0.01} unit=" s" onChange={n => seek(n / p.T)} />
                    </div>
                    <PlaybackButton playing={playing} onToggle={togglePlay} playLabel={t.play} pauseLabel={t.pause} />
                </div>
            </div>
            <Metrics items={[[t.T, `${f2(p.T)} s`], [t.H, `${f2(p.H)} m`], [t.R, `${f2(p.R)} m`], [t.v, `${f2(Math.hypot(now.vel.x, now.vel.y))} m/s`]]} />
        </Card>
    );
};

const CollisionView: React.FC<{ init: CollisionParams; title?: string; t: T }> = ({ init, title, t }) => {
    const [m1, setM1] = useState(init.m1), [m2, setM2] = useState(init.m2), [v1, setV1] = useState(init.v1), [v2, setV2] = useState(init.v2);
    const [e, setE] = useState(init.e ?? 0.5), [frac, setFrac] = useState(0);
    const narrow = useNarrow();
    const sc = collisionScene({ m1, v1, m2, v2, kind: init.kind, e }, { narrow, rowBefore: t.before, rowAfter: t.after, rowMotion: t.motion, still: t.still, frac });
    const r = sc.model, vb = sc.viewBox, lane = sc.lane, S = COLLISION_SPAN_S;
    const { playing, toggle: togglePlay, seek, reset } = useSimClock(2 * S * 1000, frac, setFrac);
    // 조건을 바꾸면 재생 중인 운동이 달라지므로 멈추고 처음으로
    const change = (set: (n: number) => void) => (n: number) => { if (playing) reset(0); set(n); };
    const sv = (v: number) => `${v > 0 ? '+' : ''}${f2(v)} m/s`;
    return (
        <Card title={title ?? t[init.kind]} t={t} hint={t.hintCol} detail={null}
            sub={`${t[init.kind]}${init.kind === 'inelastic' ? ` · e ${e.toFixed(2)}` : ''}`} note={t.colNote} file={`collision-${init.kind.replace(/_/g, '-')}`}
            onReset={() => { reset(0); setM1(init.m1); setM2(init.m2); setV1(init.v1); setV2(init.v2); setE(init.e ?? 0.5); }}
            formula={[
                `p = m₁v₁ + m₂v₂ = ${f2(m1)}·${f2(v1)} + ${f2(m2)}·${f2(v2)} = ${f2(r.pBefore)} kg·m/s`,
                ...(r.collides ? [
                    `e = ${f2(r.e)}  (v₂′ − v₁′ = e (v₁ − v₂))`,
                    r.merged ? `V = p / (m₁ + m₂) = ${f2(r.u1)} m/s` : `v₁′ = ${f2(r.u1)} m/s,  v₂′ = ${f2(r.u2)} m/s`,
                ] : [t.noHit]),
                `KE = ${f2(r.keBefore)} J → ${f2(r.keAfter)} J (−${f2(r.keLoss)} J)`,
            ]}>
            <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label={`m₁ ${m1} kg ${sv(v1)}, m₂ ${m2} kg ${sv(v2)}`} className="w-full h-auto block mt-2 text-slate-400 dark:text-slate-500">
                <line x1={lane.x0} y1={lane.y} x2={lane.x1} y2={lane.y} stroke="currentColor" strokeOpacity={0.5} />
                {lane.hitX !== null && <line x1={lane.hitX} y1={lane.y - 36} x2={lane.hitX} y2={lane.y + 36} stroke="currentColor" strokeDasharray="4 4" />}
                {lane.balls.map(b => <circle key={b.id} cx={b.c.x} cy={b.c.y} r={b.r} fill={b.color} fillOpacity={r.collides ? 1 : 0.3} stroke="#fff" strokeOpacity={0.7} strokeWidth={2} />)}
                {sc.balls.map(b => <circle key={b.id} cx={b.c.x} cy={b.c.y} r={b.r} fill={b.color} fillOpacity={0.8} stroke="#fff" strokeOpacity={0.7} strokeWidth={2} />)}
                {sc.arrows.map(a => {
                    const s = Math.sign(a.to.x - a.from.x), hl = 12;
                    return (<g key={a.id}>
                        <line x1={a.from.x} y1={a.from.y} x2={a.to.x - s * hl * 0.6} y2={a.to.y} stroke={a.color} strokeWidth={3} strokeLinecap="round" />
                        <polygon points={`${a.to.x},${a.to.y} ${a.to.x - s * hl},${a.to.y - 6} ${a.to.x - s * hl},${a.to.y + 6}`} fill={a.color} />
                    </g>);
                })}
                {sc.labels.map(l => (
                    <text key={l.id} x={l.kind === 'row' ? l.rect.x + 3 : l.x} y={l.y} fontSize={l.fontSize} textAnchor={l.kind === 'row' ? 'start' : 'middle'} dominantBaseline="middle" fontWeight={l.kind === 'm' ? 400 : 700}
                        className={l.kind === 'row' ? 'fill-slate-700 dark:fill-slate-200' : l.kind === 'm' ? 'fill-slate-500 dark:fill-slate-400' : 'fill-slate-800 dark:fill-slate-100'}>{l.text}</text>))}
            </svg>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 mt-2">
                <Slider label={t.m1} value={m1} range={sliderRange(SLIDER.massKg, init.m1)} step={0.5} unit=" kg" onChange={change(setM1)} />
                <Slider label={t.m2} value={m2} range={sliderRange(SLIDER.massKg, init.m2)} step={0.5} unit=" kg" onChange={change(setM2)} />
                <Slider label={t.v1} value={v1} range={sliderRange(SLIDER.velocity, init.v1)} step={0.5} unit=" m/s" onChange={change(setV1)} />
                <Slider label={t.v2} value={v2} range={sliderRange(SLIDER.velocity, init.v2)} step={0.5} unit=" m/s" onChange={change(setV2)} />
                {init.kind === 'inelastic' && <Slider label={t.e} value={e} range={RANGE.mu} step={0.05} unit="" onChange={change(setE)} />}
            </div>
            {/* 부딪히지 않으면 같은 높이의 한 줄로 바꾼다 — 속도 슬라이더로 경계를 넘을 때 아래 칸이 밀리지 않게 */}
            <div className="flex items-center gap-2 min-w-0 min-h-9 sm:min-h-11">
                {r.collides ? <>
                    <div className="flex-1 min-w-0">
                        <Slider label={t.time} value={Number(((2 * frac - 1) * S).toFixed(2))} range={[-S, S]} step={0.01} unit=" s" onChange={n => seek((n / S + 1) / 2)} />
                    </div>
                    <PlaybackButton playing={playing} onToggle={togglePlay} playLabel={t.play} pauseLabel={t.pause} />
                </> : <p className="text-[11px] sm:text-[13px] text-slate-600 dark:text-slate-300 break-keep">{t.noHit}</p>}
            </div>
            <Metrics items={[
                ...(r.merged ? [[t.afterV, sv(r.u1)] as [string, string]] : [[t.after1, sv(r.u1)] as [string, string], [t.after2, sv(r.u2)] as [string, string]]),
                [t.pBefore, `${f2(r.pBefore)} kg·m/s`], [t.keLoss, `${f2(r.keLoss)} J`],
                ...(r.merged ? [[t.pAfter, `${f2(r.pAfter)} kg·m/s`] as [string, string]] : []),
            ]} />
        </Card>
    );
};

const FB_COLOR: Record<string, string> = { gravity: '#e8963c', normal: '#2fb58a', friction: '#e0558b', tension: '#5aa9f0', buoyancy: '#22b8cf',
    drag: '#a78bfa', applied: '#f43f5e', spring: '#84cc16', other: '#94a3b8', net: '#f59e0b' };

const FreeBodyView: React.FC<{ init: FreeBodyParams; title?: string; t: T }> = ({ init, title, t }) => {
    const [sel, setSel] = useState<string | null>(null);
    const [showNet, setShowNet] = useState(false);
    const narrow = useNarrow();
    const sc = freeBodyScene(init.forces, { narrow, shape: init.object.shape, showNet });
    const fb = sc.model, vb = sc.viewBox;
    const lab = (id: string) => sc.labels.find(l => l.id === id)!;
    const name = (i: number) => (i < 0 ? 'ΣF' : lab(`f${i}`).text);
    const descOf = (id: string) => {
        if (id === 'net') return `ΣF — ${t.desc.net}`;
        const f = init.forces[Number(id.slice(1))];
        return `${name(Number(id.slice(1)))} — ${t.desc[f.kind === 'gravity' ? 'weight' : f.kind]}${f.magnitudeN !== undefined ? ` ${f2(f.magnitudeN)} N` : ''}`;
    };
    const netText = fb.known ? (fb.balanced ? t.balanced : `${f2(fb.netMag!)} N · ${Math.round(((fb.netDeg! % 360) + 360) % 360)}°`) : null;
    return (
        <Card title={title ?? t.freeBody} t={t} sub={`${init.object.label ? `${init.object.label} · ` : ''}${t.forceCount(init.forces.length)}`}
            note={t.fbNote} caution={init.normal === 'lift_off' ? t.liftOff : fb.known ? undefined : t.fbNoteRel} file="free-body" detail={sel ? descOf(sel) : null}
            formula={[
                // 크기가 없으면 방향만 — `mg = ? @ 270°` 의 `?` 가 빠진 값(오류)처럼 읽혔다. 크기가 없다는 건 위 노란 안내가 말한다
                ...init.forces.map((f, i) => f.magnitudeN !== undefined
                    ? `${name(i)} = ${f2(f.magnitudeN)} N @ ${f.angleDeg}°${init.normal === 'solved' && f.kind === 'normal' ? ` (${t.solvedN})` : ''}`
                    : `${name(i)} — ${t.dir} ${f.angleDeg}°`),
                ...(fb.known && fb.net ? [`ΣF = (${f2(fb.net.x)}, ${f2(fb.net.y)}) N → ${netText}`] : []),
            ]}>
            {fb.known && !fb.balanced && (
                <label className="mt-3 flex items-center gap-2 text-[11px] sm:text-[13px] text-slate-600 dark:text-slate-300">
                    <input type="checkbox" checked={showNet} onChange={e => setShowNet(e.target.checked)} className="accent-amber-500" />{t.showNet}
                </label>)}
            <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label={init.forces.map((_, i) => name(i)).join(', ')} className="w-full h-auto block mt-2 text-slate-400 dark:text-slate-500">
                {init.object.shape === 'circle'
                    ? <circle cx={sc.c.x} cy={sc.c.y} r={sc.body.w / 2} fill="#8b7cf0" fillOpacity={0.75} stroke="#c9c0ff" strokeWidth={2} />
                    : <rect x={sc.body.x} y={sc.body.y} width={sc.body.w} height={sc.body.h} rx={8} fill="#8b7cf0" fillOpacity={0.75} stroke="#c9c0ff" strokeWidth={2} />}
                {sc.arrows.map(a => {
                    const dx = a.to.x - a.from.x, dy = a.to.y - a.from.y, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, hl = 12, col = FB_COLOR[a.kind];
                    // 화살표가 물체 가운데에서 나가므로 이름은 화살표 위에 테두리 글자로 얹는다(아래 별도 레이어)
                    const on = sel === a.id, l = lab(a.id);
                    return (
                        <g key={a.id} role="button" tabIndex={0} aria-label={descOf(a.id)} aria-pressed={on} opacity={sel !== null && !on ? 0.3 : 1}
                            className="cursor-pointer transition-opacity [-webkit-tap-highlight-color:transparent] focus:outline-none focus-visible:outline-2 focus-visible:outline-orange-500" onClick={() => setSel(s => (s === a.id ? null : a.id))}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(s => (s === a.id ? null : a.id)); } }}>
                            <line x1={a.from.x} y1={a.from.y} x2={a.to.x} y2={a.to.y} stroke="transparent" strokeWidth={22} />
                            <line x1={a.from.x} y1={a.from.y} x2={a.to.x - ux * hl * 0.6} y2={a.to.y - uy * hl * 0.6} stroke={col} strokeWidth={on ? 4.5 : 3}
                                strokeDasharray={a.net ? '7 5' : undefined} strokeLinecap="round" />
                            <polygon points={`${a.to.x},${a.to.y} ${a.to.x - hl * ux + 6 * uy},${a.to.y - hl * uy - 6 * ux} ${a.to.x - hl * ux - 6 * uy},${a.to.y - hl * uy + 6 * ux}`} fill={col} />
                            <text x={l.x} y={l.y} fill={col} fontSize={l.fontSize} fontWeight={700} textAnchor="middle" dominantBaseline="middle"
                                className="[paint-order:stroke] stroke-white dark:stroke-slate-900 [stroke-width:4px]"><SvgSym s={l.text} /></text>
                        </g>);
                })}
                {init.object.label && <text x={sc.c.x} y={sc.c.y} fontSize={narrow ? 22 : 13} textAnchor="middle" dominantBaseline="middle" fontWeight={600}
                    fill="#fff" stroke="#6d5fd6" strokeWidth={4} style={{ paintOrder: 'stroke' }} pointerEvents="none">{init.object.label}</text>}
            </svg>
            {fb.known && <Metrics items={[
                ...init.forces.slice(0, 7).map((f, i) => [name(i), f.magnitudeN !== undefined ? `${f2(f.magnitudeN)} N` : `${f.angleDeg}°`] as [string, string]),
                ...(netText ? [[t.net, fb.balanced ? '0 N' : `${f2(fb.netMag!)} N`] as [string, string]] : []),
            ]} />}
        </Card>
    );
};

export const PhysicsDiagram: React.FC<{ data: PhysicsData; language?: Lang }> = ({ data, language = 'ko' }) => {
    const t: T = I18N[language] ?? I18N.ko;
    if (data.type === 'collision') return <CollisionView init={data.parameters} title={data.title} t={t} />;
    if (data.type === 'free_body') return <FreeBodyView init={data.parameters} title={data.title} t={t} />;
    return data.type === 'projectile'
        ? <ProjectileView init={data.parameters} title={data.title} t={t} />
        : <InclineView init={data.parameters} title={data.title} t={t} />;
};

// 옛 형식 도해(canvas 시절 forces·before/after) — 질량·마찰계수가 없어 새 도해로 옮길 수 없다. 운영 잔량 11건(11-04)
const LEGACY: Record<string, string> = {
    ko: '이전 형식의 도해라 표시할 수 없습니다. 같은 질문을 다시 하면 새 도해로 보여 드립니다.',
    en: 'This diagram uses an older format and can’t be shown. Ask again to get the new diagram.',
    es: 'Este diagrama usa un formato antiguo. Vuelve a preguntar para ver el nuevo.',
    fr: 'Ce schéma utilise un ancien format. Repose la question pour obtenir le nouveau.',
};
export const LegacyDiagramNotice: React.FC<{ language?: Lang }> = ({ language = 'ko' }) => (
    <div className="w-full my-4 rounded-2xl border border-dashed border-slate-300 dark:border-white/10 px-4 py-3 text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
        <i className="fa-solid fa-diagram-project mr-2" aria-hidden />{LEGACY[language] ?? LEGACY.ko}
    </div>
);

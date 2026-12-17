import React, { lazy, Suspense } from 'react';
import ErrorBoundary from '../ErrorBoundary';
import type { Language } from '../../types';
import type { CardPartType } from '../../lib/chat-blocks';
import { normalizePhysics } from '../../lib/physics/params';
import { normalizeBioSim, MAX_BIOSIM_CARDS } from '../../lib/biosim/params';
import { normalizeMathPlot } from '../../lib/mathplot/params';

// 렌더러는 지연 로드 — 카드가 없는 답의 초기 번들을 키우지 않는다
const ChartRenderer = lazy(() => import('../ChartRenderer'));
const ChemicalRenderer = lazy(() => import('../ChemicalRenderer'));
const BioRenderer = lazy(() => import('../BioRenderer'));
const CrystalRenderer = lazy(() => import('../CrystalRenderer'));
const BioSimRenderer = lazy(() => import('../BioSimRenderer'));
const MathPlotRenderer = lazy(() => import('../MathPlotRenderer'));
const MathPlotUnsupportedNotice = lazy(() => import('../MathPlotRenderer').then(module => ({ default: module.MathPlotUnsupportedNotice })));
const BioSimUnsupportedNotice = lazy(() => import('../BioSimRenderer').then(module => ({ default: module.BioSimUnsupportedNotice })));
const BioSimLimitNotice = lazy(() => import('../BioSimRenderer').then(module => ({ default: module.BioSimLimitNotice })));
const PhysicsDiagram = lazy(() => import('../PhysicsDiagram').then(module => ({ default: module.PhysicsDiagram })));
const LegacyDiagramNotice = lazy(() => import('../PhysicsDiagram').then(module => ({ default: module.LegacyDiagramNotice })));
const ConstellationRenderer = lazy(() => import('../ConstellationRenderer'));
const DrugRenderer = lazy(() => import('../DrugRenderer').then(module => ({ default: module.DrugRenderer })));
const PharmacyRenderer = lazy(() => import('../PharmacyRenderer').then(module => ({ default: module.PharmacyRenderer })));
const HospitalRenderer = lazy(() => import('../HospitalRenderer').then(module => ({ default: module.HospitalRenderer })));
const VetRenderer = lazy(() => import('../VetRenderer').then(module => ({ default: module.VetRenderer })));
const LawRenderer = lazy(() => import('../LawRenderer').then(module => ({ default: module.LawRenderer })));
const MovieRenderer = lazy(() => import('../MovieRenderer').then(module => ({ default: module.MovieRenderer })));
const PaperRenderer = lazy(() => import('../PaperRenderer').then(module => ({ default: module.PaperRenderer })));
const WeatherRenderer = lazy(() => import('../WeatherRenderer').then(module => ({ default: module.WeatherRenderer })));

const LoadingFallback = () => (
  <div className="w-full my-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-white/5 animate-pulse">
    <div className="h-[280px] flex flex-col items-center justify-center gap-3 text-slate-400">
      <i className="fa-solid fa-spinner fa-spin text-2xl"></i>
      <span className="text-sm font-medium">Loading...</span>
    </div>
  </div>
);

/**
 * 카드 파트 → 렌더러. 새 블록은 lib/chat-blocks.ts `BLOCK_TYPES` 와 여기 한 줄씩.
 * 정규화가 렌더 직전에 있는 셋(diagram·mathplot·biosim)은 실패하면 빈자리 대신 안내 한 줄 — 좌표·수치는
 * 모델이 아니라 lib/ 가 계산하므로 형식이 맞아야만 그린다.
 */
const CARD_VIEWS: Record<CardPartType, (data: any, language: Language) => React.ReactNode> = {
  chart: (data, language) => <ChartRenderer chartData={data} language={language} />,
  chemical: (data, language) => <ChemicalRenderer smiles={data.smiles} name={data.text || data.name} lookupName={data.name} language={language} />,
  crystal: (data, language) => <CrystalRenderer data={data} language={language} />,
  bio: (data, language) => <BioRenderer bioData={data} language={language} />,
  constellation: (data, language) => <ConstellationRenderer data={data} language={language} />,
  // parameters 형식만 그린다 — 옛 형식(forces·before/after)은 안내로(DEV_261103 4-C)
  diagram: (data, language) => {
    const physics = normalizePhysics(data);
    return physics ? <PhysicsDiagram data={physics} language={language} /> : <LegacyDiagramNotice language={language} />;
  },
  // 식을 못 읽으면 한 줄 안내(PLAN_MATHPLOT_261213)
  mathplot: (data, language) => {
    const plot = normalizeMathPlot(data);
    return plot ? <MathPlotRenderer data={plot} language={language} /> : <MathPlotUnsupportedNotice language={language} />;
  },
  // 모르는 type 은 지원 범위를 알린다
  biosim: (data, language) => {
    const biosim = normalizeBioSim(data);
    return biosim ? <BioSimRenderer data={biosim} language={language} /> : <BioSimUnsupportedNotice language={language} />;
  },
  drug: (data, language) => <DrugRenderer data={data} language={language} />,
  pharmacy: (data, language) => <PharmacyRenderer data={data} language={language} />,
  hospital: (data, language) => <HospitalRenderer data={data} language={language} />,
  vet: (data, language) => <VetRenderer data={data} language={language} />,
  law: (data, language) => <LawRenderer data={data} language={language} />,
  paper: (data, language) => <PaperRenderer data={data} language={language} />,
  movie: (data, language) => <MovieRenderer data={data} language={language} />,
  weather: (data, language) => <WeatherRenderer data={data} language={language} />,
};

/**
 * 카드 하나. biosimOrdinal 은 이 답에서 앞선 biosim 카드 수 — 프롬프트의 "최대 3개"를 모델이 자주 넘긴다(A/B 실측).
 * 넘친 카드는 그리지 않고 상한 자리에만 한 줄 알린다.
 */
export const CardPart: React.FC<{ type: CardPartType; data: any; language: Language; biosimOrdinal?: number }> = ({ type, data, language, biosimOrdinal = 0 }) => {
  if (type === 'biosim' && biosimOrdinal > MAX_BIOSIM_CARDS) return null;
  if (type === 'biosim' && biosimOrdinal === MAX_BIOSIM_CARDS) {
    return (
      <Suspense fallback={null}>
        <BioSimLimitNotice language={language} />
      </Suspense>
    );
  }
  return (
    <ErrorBoundary>
      <Suspense fallback={<LoadingFallback />}>
        {CARD_VIEWS[type](data, language)}
      </Suspense>
    </ErrorBoundary>
  );
};

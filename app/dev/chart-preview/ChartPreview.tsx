'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import dynamic from 'next/dynamic';

const ApexChart = dynamic(() => import('../../../components/ChartRenderer'), { ssr: false });

type ChartData = ComponentProps<typeof ApexChart>['chartData'];
const monthly = Array.from({ length: 30 }, (_, i) => `${i + 1}일`);
const regions = ['서울', '부산', '제주'];
const distribution = { categories: regions, series: [{ name: '응답', data: [52, 31, 17] }] };
const samples: { label: string; expected: string; chart: ChartData }[] = [
    { label: '선 · 불규칙 x축', expected: '1→2보다 2→10 간격이 8배 넓고, 값이 없는 x=11에서 선이 끊깁니다.',
        chart: { type: 'line', title: '관측값', yAxis: { unit: '명' }, data: { series: [{ name: '관측', data: [
            { x: 1, y: 10000 }, { x: 2, y: 24000 }, { x: 10, y: 16000 }, { x: 11, y: null }, { x: 12, y: 0 }, { x: 14, y: 9000 },
        ] }] } } },
    { label: '히트맵 · 행 순서', expected: '서울 → 부산 → 제주 순서로 표시되고, 서울의 수요일은 빈 칸입니다.',
        chart: { type: 'heatmap', title: '요일별 관측값', data: { categories: ['월', '화', '수', '목'], series: [
            { name: '서울', data: [10, 20, null, 40] }, { name: '부산', data: [14, 28, 32, 18] }, { name: '제주', data: [5, 16, 11, 8] },
        ] } } },
    { label: '막대 · 30개 범주', expected: '카드 안에서 가로로 스크롤해 30일까지 볼 수 있습니다.',
        chart: { type: 'bar', title: '일별 방문', data: { categories: monthly, series: [
            { name: '방문', data: monthly.map((_, i) => 20 + (i * 13) % 35) },
        ] } } },
    { label: '영역', expected: '값이 없는 구간에서 선과 채움이 끊깁니다.',
        chart: { type: 'area', title: '월별 이용량', data: { categories: ['1월', '2월', '3월', '4월', '5월', '6월'], series: [
            { name: '이용량', data: [5, 7, null, 8, 0, 12] },
        ] } } },
    ...(['pie', 'donut', 'treemap'] as const).map((type, i) => ({
        label: ['원', '도넛', '트리맵'][i], expected: '서울 52, 부산 31, 제주 17이 각 영역에 대응합니다.',
        chart: { type, title: '지역별 응답', data: distribution },
    })),
    { label: '산점도', expected: '점의 위치는 실제 숫자 좌표를 따릅니다.',
        chart: { type: 'scatter', title: '거리와 관측값', data: { series: [{ name: '관측', data: [
            { x: 1, y: 4 }, { x: 2, y: 9 }, { x: 7, y: 6 }, { x: 12, y: 11 },
        ] }] } } },
    { label: '레이더', expected: '같은 네 지표 위에서 두 집단의 값을 비교할 수 있습니다.',
        chart: { type: 'radar', title: '항목별 점수', data: { categories: ['속도', '정확도', '안정성', '편의성'], series: [
            { name: 'A', data: [6, 9, 7, 4] }, { name: 'B', data: [8, 6, 5, 9] },
        ] } } },
];

export default function ChartPreview() {
    const [index, setIndex] = useState(0);
    const [dark, setDark] = useState(false);
    const sample = samples[index];

    useEffect(() => {
        const root = document.documentElement;
        const original = root.classList.contains('dark');
        root.classList.toggle('dark', dark);
        return () => {
            root.classList.toggle('dark', original);
        };
    }, [dark]);

    return (
        <main lang="ko" className="min-h-screen bg-slate-50 px-3 py-8 text-slate-900 dark:bg-slate-950 dark:text-slate-100 sm:px-8">
            <div className="mx-auto max-w-3xl">
                <h1 className="mb-4 text-2xl font-semibold">ApexCharts 4.7.0 미리보기</h1>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                    <label className="flex items-center gap-2">샘플
                        <select value={index} onChange={event => setIndex(Number(event.target.value))}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                            {samples.map((item, i) => <option key={item.chart.type} value={i}>{item.label}</option>)}
                        </select>
                    </label>
                    <button type="button" aria-pressed={dark} onClick={() => setDark(!dark)}
                        className="rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700">다크 테마</button>
                </div>
                <p className="my-3 text-sm text-slate-600 dark:text-slate-300">{sample.expected}</p>
                <ApexChart key={sample.chart.type} chartData={sample.chart} />
            </div>
        </main>
    );
}

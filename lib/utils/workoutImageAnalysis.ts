import type { WorkoutType } from '@/types';

/** AI 이미지 분석 결과를 앱 단위(초, 미터)로 정규화한 운동 기록 */
export interface ExtractedWorkout {
    workout_type: WorkoutType | null;
    workout_date: string | null; // YYYY-MM-DD
    duration_seconds: number | null;
    distance_meters: number | null;
    avg_heart_rate: number | null;
    cadence: number | null;
    swolf: number | null;
    avg_power: number | null;
}

const VALID_TYPES: WorkoutType[] = ['running', 'swimming', 'cycling', 'hiking'];

const toNumber = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
};

/** "1:30:00", "45:00", "45:12.3" → 초 */
export const parseDurationToSeconds = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return v > 0 ? Math.round(v) : null;
    const parts = String(v).trim().split(':').map(Number);
    if (parts.length === 0 || parts.some((p) => !Number.isFinite(p))) return null;
    let h = 0, m = 0, s = 0;
    if (parts.length === 3) [h, m, s] = parts;
    else if (parts.length === 2) [m, s] = parts;
    else return null;
    const total = Math.round(h * 3600 + m * 60 + s);
    return total > 0 ? total : null;
};

const toMeters = (distance: unknown, unit: unknown, type: WorkoutType | null): number | null => {
    const d = toNumber(distance);
    if (d === null) return null;
    const u = typeof unit === 'string' ? unit.toLowerCase() : null;
    if (u === 'm') return Math.round(d);
    if (u === 'mi') return Math.round(d * 1609.344);
    if (u === 'km') return Math.round(d * 1000);
    // 단위가 없으면 종목 기준 추정 (수영은 m, 그 외 km)
    return type === 'swimming' ? Math.round(d) : Math.round(d * 1000);
};

/** API 응답 → 정규화된 기록. 운동 기록 이미지가 아니면 null */
export const normalizeExtraction = (raw: any): ExtractedWorkout | null => {
    if (!raw || typeof raw !== 'object') return null;
    const type = VALID_TYPES.includes(raw.workout_type) ? (raw.workout_type as WorkoutType) : null;
    const date = typeof raw.workout_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.workout_date)
        ? raw.workout_date
        : null;

    const result: ExtractedWorkout = {
        workout_type: type,
        workout_date: date,
        duration_seconds: parseDurationToSeconds(raw.duration),
        distance_meters: toMeters(raw.distance, raw.distance_unit, type),
        avg_heart_rate: toNumber(raw.avg_heart_rate),
        cadence: toNumber(raw.cadence),
        swolf: toNumber(raw.swolf),
        avg_power: toNumber(raw.avg_power),
    };

    // 명시적으로 기록이 아니라고 했거나, 핵심 지표가 하나도 없으면 기록 이미지가 아님
    if (raw.is_workout_record === false) return null;
    if (result.duration_seconds === null && result.distance_meters === null) return null;
    return result;
};

/** weight 기준 가중 평균. 가중치가 없으면 단순 평균 */
const weightedAverage = (items: { value: number | null; weight: number | null }[]): number | null => {
    const valid = items.filter((i) => i.value !== null) as { value: number; weight: number | null }[];
    if (valid.length === 0) return null;
    const allWeighted = valid.every((i) => i.weight !== null && i.weight > 0);
    if (allWeighted) {
        const totalW = valid.reduce((s, i) => s + (i.weight as number), 0);
        return Math.round(valid.reduce((s, i) => s + i.value * (i.weight as number), 0) / totalW);
    }
    return Math.round(valid.reduce((s, i) => s + i.value, 0) / valid.length);
};

const sumOrNull = (values: (number | null)[]): number | null => {
    const valid = values.filter((v): v is number => v !== null);
    return valid.length > 0 ? valid.reduce((s, v) => s + v, 0) : null;
};

/**
 * 여러 기록 합산.
 * - 시간·거리: 합계
 * - 심박·케이던스·파워: 운동 시간 가중 평균
 * - SWOLF: 거리 가중 평균
 * - 날짜: 가장 이른 날짜
 */
export const mergeWorkouts = (list: ExtractedWorkout[]): ExtractedWorkout => {
    if (list.length === 1) return list[0];
    const dates = list.map((w) => w.workout_date).filter((d): d is string => !!d).sort();
    const byTime = (key: 'avg_heart_rate' | 'cadence' | 'avg_power') =>
        weightedAverage(list.map((w) => ({ value: w[key], weight: w.duration_seconds })));

    return {
        workout_type: list[0].workout_type,
        workout_date: dates[0] ?? null,
        duration_seconds: sumOrNull(list.map((w) => w.duration_seconds)),
        distance_meters: sumOrNull(list.map((w) => w.distance_meters)),
        avg_heart_rate: byTime('avg_heart_rate'),
        cadence: byTime('cadence'),
        avg_power: byTime('avg_power'),
        swolf: weightedAverage(list.map((w) => ({ value: w.swolf, weight: w.distance_meters }))),
    };
};

/** 서로 다른 날짜가 섞여 있는지 */
export const hasMixedDates = (list: ExtractedWorkout[]): boolean =>
    new Set(list.map((w) => w.workout_date).filter(Boolean)).size > 1;

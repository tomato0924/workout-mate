'use client';

import Link from 'next/link';
import { Button, Group, Progress, Stack, Text } from '@mantine/core';
import { IconSparkles } from '@tabler/icons-react';
import { selectEffectiveGoals } from '@/lib/goals';
import { TYPE_EMOJI, TYPE_LABELS } from '@/lib/recap/compute';
import type { PersonalGoal, Workout, WorkoutType } from '@/types';

/** 지난 연도의 종목별 연간 실적과 연간 목표 달성률 */
export function PastYearGoals({ year, workouts, goals }: { year: number; workouts: Workout[]; goals: PersonalGoal[] }) {
    const yearWorkouts = workouts.filter(w => Number(w.workout_date.slice(0, 4)) === year);
    const yearlyGoals = selectEffectiveGoals(goals, year)
        .filter(g => g.period_type === 'yearly' && g.metric_type === 'distance' && g.target_value > 0);

    const rows = (Object.keys(TYPE_LABELS) as WorkoutType[]).map(type => {
        const list = yearWorkouts.filter(w => w.workout_type === type);
        const meters = list.reduce((sum, w) => sum + w.distance_meters, 0);
        return {
            type,
            count: list.length,
            actual: Math.round((type === 'swimming' ? meters : meters / 1000) * 10) / 10,
            unit: type === 'swimming' ? 'm' : 'km',
            target: yearlyGoals.find(g => g.activity_type === type)?.target_value ?? null,
        };
    }).filter(r => r.count > 0 || r.target !== null);

    return (
        <Stack gap="md">
            {rows.length === 0 && (
                <Text size="sm" c="dimmed" ta="center" py="lg">{year}년에는 기록과 목표가 없어요.</Text>
            )}
            {rows.map(r => {
                const pct = r.target ? Math.round((r.actual / r.target) * 100) : null;
                return (
                    <div key={r.type}>
                        <Group justify="space-between" mb={4}>
                            <Text size="sm" fw={600}>
                                {TYPE_EMOJI[r.type]} {TYPE_LABELS[r.type]} <Text span size="xs" c="dimmed">{r.count}회</Text>
                            </Text>
                            <Text size="sm">
                                <Text span fw={700}>{r.actual.toLocaleString()}</Text>
                                {r.target !== null && <Text span c="dimmed"> / {r.target.toLocaleString()}</Text>} {r.unit}
                                {pct !== null && <Text span c={pct >= 100 ? 'teal' : 'blue'} ml="xs">({pct}%)</Text>}
                            </Text>
                        </Group>
                        {pct !== null
                            ? <Progress value={Math.min(100, pct)} color={pct >= 100 ? 'teal' : 'yellow'} />
                            : <Text size="xs" c="dimmed">연간 목표 없음</Text>}
                    </div>
                );
            })}
            <Button component={Link} href={`/dashboard/recap?year=${year}`} variant="light" leftSection={<IconSparkles size={16} />}>
                {year}년 결산 보기
            </Button>
        </Stack>
    );
}

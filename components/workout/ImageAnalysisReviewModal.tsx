'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    Modal,
    Stack,
    Group,
    Text,
    Button,
    Checkbox,
    SegmentedControl,
    SimpleGrid,
    Paper,
    Image,
    Badge,
    Alert,
    Divider,
} from '@mantine/core';
import { IconSum, IconInfoCircle, IconAlertTriangle } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { WORKOUT_TYPES } from '@/lib/utils/constants';
import { formatWorkoutDuration, formatWorkoutDistance, formatWorkoutMetric } from '@/lib/utils/format';
import { mergeWorkouts, hasMixedDates, type ExtractedWorkout } from '@/lib/utils/workoutImageAnalysis';
import type { WorkoutType } from '@/types';

export interface AnalyzedRecord {
    /** 업로드 사진 순번 (0부터) */
    imageIndex: number;
    preview: string;
    data: ExtractedWorkout;
}

interface Props {
    opened: boolean;
    records: AnalyzedRecord[];
    onClose: () => void;
    onApply: (data: ExtractedWorkout, sourceCount: number) => void;
}

const typeLabel = (t: WorkoutType | null) => WORKOUT_TYPES.find((w) => w.value === t)?.label ?? '종목 미확인';
const UNKNOWN = '__unknown__';

/** 기록 하나의 지표를 같은 레이아웃으로 표시 (개별 기록·합산 결과 공통) */
export function WorkoutMetricsGrid({ data, type }: { data: ExtractedWorkout; type: WorkoutType | null }) {
    const effectiveType = type ?? 'running';
    const metric = data.distance_meters && data.duration_seconds
        ? formatWorkoutMetric(data.distance_meters, data.duration_seconds, effectiveType)
        : null;

    const items: { label: string; value: string }[] = [
        { label: '날짜', value: data.workout_date ? dayjs(data.workout_date).format('M월 D일') : '-' },
        { label: '시간', value: data.duration_seconds ? formatWorkoutDuration(data.duration_seconds) : '-' },
        { label: '거리', value: data.distance_meters ? formatWorkoutDistance(data.distance_meters, effectiveType) : '-' },
        { label: metric?.label ?? (effectiveType === 'running' ? '1km 페이스' : effectiveType === 'swimming' ? '100m 페이스' : '평균 속도'), value: metric?.value ?? '-' },
        { label: '평균 심박', value: data.avg_heart_rate ? `${data.avg_heart_rate} bpm` : '-' },
    ];
    if (effectiveType === 'running') items.push({ label: '케이던스', value: data.cadence ? `${data.cadence} spm` : '-' });
    if (effectiveType === 'cycling') {
        items.push({ label: '케이던스', value: data.cadence ? `${data.cadence} rpm` : '-' });
        items.push({ label: '평균 파워', value: data.avg_power ? `${data.avg_power} W` : '-' });
    }
    if (effectiveType === 'swimming') items.push({ label: 'SWOLF', value: data.swolf ? `${data.swolf}` : '-' });

    return (
        <SimpleGrid cols={3} spacing="xs" verticalSpacing={6}>
            {items.map((item) => (
                <div key={item.label}>
                    <Text size="xs" c="dimmed" lh={1.2} style={{ whiteSpace: 'nowrap' }}>{item.label}</Text>
                    <Text size="sm" fw={600} lh={1.3} style={{ whiteSpace: 'nowrap' }}>{item.value}</Text>
                </div>
            ))}
        </SimpleGrid>
    );
}

export default function ImageAnalysisReviewModal({ opened, records, onClose, onApply }: Props) {
    // 종목별 그룹 (종목을 인식하지 못한 기록은 별도 그룹)
    const typeGroups = useMemo(() => {
        const map = new Map<string, AnalyzedRecord[]>();
        records.forEach((r) => {
            const key = r.data.workout_type ?? UNKNOWN;
            map.set(key, [...(map.get(key) ?? []), r]);
        });
        // 기록이 많은 종목 우선
        return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
    }, [records]);

    const [selectedType, setSelectedType] = useState<string>('');
    const [checked, setChecked] = useState<number[]>([]);

    // 모달이 열릴 때 / 결과가 바뀔 때 초기화
    useEffect(() => {
        if (!opened || typeGroups.length === 0) return;
        setSelectedType(typeGroups[0][0]);
        setChecked(typeGroups[0][1].map((r) => r.imageIndex));
    }, [opened, typeGroups]);

    const handleTypeChange = (key: string) => {
        setSelectedType(key);
        setChecked((typeGroups.find(([k]) => k === key)?.[1] ?? []).map((r) => r.imageIndex));
    };

    const toggle = (imageIndex: number) => {
        setChecked((prev) => prev.includes(imageIndex) ? prev.filter((i) => i !== imageIndex) : [...prev, imageIndex]);
    };

    const currentRecords = typeGroups.find(([k]) => k === selectedType)?.[1] ?? [];
    const selectedRecords = currentRecords.filter((r) => checked.includes(r.imageIndex));
    const merged = selectedRecords.length > 0 ? mergeWorkouts(selectedRecords.map((r) => r.data)) : null;
    const mixedDates = hasMixedDates(selectedRecords.map((r) => r.data));
    const currentType = selectedType === UNKNOWN ? null : (selectedType as WorkoutType);
    const multipleTypes = typeGroups.length > 1;
    const canMerge = currentRecords.length > 1;

    const handleApply = () => {
        if (!merged) return;
        onApply(merged, selectedRecords.length);
    };

    const applyLabel = selectedRecords.length === 0
        ? '입력할 기록을 선택하세요'
        : selectedRecords.length === 1
            ? '이 기록으로 입력'
            : `${selectedRecords.length}개 기록 합산해서 입력`;

    let step = 0;
    const stepLabel = (text: string) => {
        step += 1;
        return (
            <Text size="sm" fw={700}>
                {step}. {text}
            </Text>
        );
    };

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            title={<Text fw={700}>AI 추출 결과 확인</Text>}
            size="lg"
            centered
        >
            <Stack gap="md">
                <Text size="sm" c="dimmed">
                    사진 {records.length}장에서 운동 기록을 찾았어요.
                    {multipleTypes ? ' 기록할 종목을 고르고, ' : ' '}
                    입력할 기록을 확인해주세요.
                </Text>

                {multipleTypes && (
                    <Stack gap={6}>
                        {stepLabel('기록할 종목 선택')}
                        <SegmentedControl
                            fullWidth
                            value={selectedType}
                            onChange={handleTypeChange}
                            data={typeGroups.map(([key, list]) => ({
                                value: key,
                                label: `${typeLabel(key === UNKNOWN ? null : (key as WorkoutType))} · ${list.length}장`,
                            }))}
                        />
                        <Text size="xs" c="dimmed">
                            한 번에 한 종목만 저장할 수 있어요. 다른 종목은 저장 후 따로 등록해주세요.
                        </Text>
                    </Stack>
                )}

                <Stack gap={6}>
                    {stepLabel(canMerge ? '합산할 기록 선택' : '추출된 기록')}
                    {canMerge && (
                        <Text size="xs" c="dimmed">
                            합산하지 않으려면 입력할 기록 하나만 선택하세요.
                        </Text>
                    )}
                    {currentRecords.map((r) => {
                        const isChecked = checked.includes(r.imageIndex);
                        return (
                            <Paper
                                key={r.imageIndex}
                                withBorder
                                p="sm"
                                radius="md"
                                onClick={canMerge ? () => toggle(r.imageIndex) : undefined}
                                style={{
                                    cursor: canMerge ? 'pointer' : 'default',
                                    borderColor: isChecked && canMerge ? 'var(--mantine-color-blue-5)' : undefined,
                                    opacity: canMerge && !isChecked ? 0.55 : 1,
                                }}
                            >
                                <Group wrap="nowrap" gap="sm" mb={8}>
                                    {canMerge && (
                                        <Checkbox
                                            checked={isChecked}
                                            onChange={() => toggle(r.imageIndex)}
                                            onClick={(e) => e.stopPropagation()}
                                            aria-label={`사진 ${r.imageIndex + 1} 선택`}
                                        />
                                    )}
                                    <Image src={r.preview} alt={`사진 ${r.imageIndex + 1}`} w={40} h={40} radius="sm" fit="cover" />
                                    <Group gap={6}>
                                        <Badge size="sm" variant="light" color="gray">사진 {r.imageIndex + 1}</Badge>
                                        <Badge size="sm" variant="light">{typeLabel(r.data.workout_type)}</Badge>
                                    </Group>
                                </Group>
                                <WorkoutMetricsGrid data={r.data} type={currentType} />
                            </Paper>
                        );
                    })}
                </Stack>

                {merged && selectedRecords.length > 1 && (
                    <>
                        <Divider />
                        <Stack gap={6}>
                            {stepLabel('합산 결과')}
                            <Paper p="sm" radius="md" bg="var(--mantine-color-blue-light)">
                                <Group gap={6} mb={8}>
                                    <IconSum size={16} color="var(--mantine-color-blue-6)" />
                                    <Text size="sm" fw={600} c="blue">
                                        {selectedRecords.map((r) => `사진 ${r.imageIndex + 1}`).join(' + ')}
                                    </Text>
                                </Group>
                                <WorkoutMetricsGrid data={merged} type={currentType} />
                            </Paper>
                            <Text size="xs" c="dimmed">
                                시간·거리는 더하고, 심박·케이던스 등 평균 지표는 운동 시간 비율로 계산해요.
                            </Text>
                            {mixedDates && merged.workout_date && (
                                <Alert variant="light" color="orange" icon={<IconAlertTriangle size={16} />} p="xs">
                                    <Text size="xs">
                                        기록 날짜가 서로 달라요. 가장 이른 날짜({dayjs(merged.workout_date).format('M월 D일')})로 입력됩니다.
                                    </Text>
                                </Alert>
                            )}
                        </Stack>
                    </>
                )}

                {currentType === null && (
                    <Alert variant="light" color="gray" icon={<IconInfoCircle size={16} />} p="xs">
                        <Text size="xs">종목을 인식하지 못했어요. 입력 후 운동 종목을 직접 선택해주세요.</Text>
                    </Alert>
                )}

                <Group justify="flex-end" gap="xs">
                    <Button variant="subtle" onClick={onClose}>취소</Button>
                    <Button onClick={handleApply} disabled={selectedRecords.length === 0}>
                        {applyLabel}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}

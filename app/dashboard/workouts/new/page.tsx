'use client';

import { useState, useEffect, Suspense, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    Container,
    Title,
    Paper,
    Stack,
    Select,
    NumberInput,
    Button,
    Group,
    FileButton,
    Image,
    Text,
    Grid,
    ActionIcon,
    Alert,
    Badge,
    Loader,
} from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconX, IconUpload, IconWand, IconAlertCircle } from '@tabler/icons-react';
import { createClient } from '@/lib/supabase/client';
import { WORKOUT_TYPES, SHARING_TYPES, MAX_WORKOUT_IMAGES } from '@/lib/utils/constants';
import type { WorkoutType } from '@/types';
import dayjs from 'dayjs';
import ImageAnalysisReviewModal, { type AnalyzedRecord } from '@/components/workout/ImageAnalysisReviewModal';
import { normalizeExtraction, type ExtractedWorkout } from '@/lib/utils/workoutImageAnalysis';

/** 사진별 AI 분석 상태 */
type ImageAnalysis =
    | { status: 'idle' }
    | { status: 'analyzing' }
    | { status: 'record'; data: ExtractedWorkout }
    | { status: 'none' }
    | { status: 'error'; message: string };

const typeLabelOf = (t: WorkoutType | null) => WORKOUT_TYPES.find((w) => w.value === t)?.label ?? '운동';

function NewWorkoutContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const defaultType = searchParams.get('type') as WorkoutType || 'running';

    const [loading, setLoading] = useState(false);
    const [analyses, setAnalyses] = useState<ImageAnalysis[]>([]);
    const [analyzing, setAnalyzing] = useState(false);
    const [reviewRecords, setReviewRecords] = useState<AnalyzedRecord[]>([]);
    const [reviewOpened, setReviewOpened] = useState(false);
    /** AI로 채운 경우, 몇 장의 기록을 반영했는지 (0이면 미적용) */
    const [aiFilledCount, setAiFilledCount] = useState(0);
    const [images, setImages] = useState<File[]>([]);
    const [imagePreviews, setImagePreviews] = useState<string[]>([]);
    const supabase = createClient();

    // Local state for time inputs (H:M:S) to calculate total seconds later
    // We use granular state here instead of one form field for easier UI handling
    const [timeState, setTimeState] = useState({ hours: 0, minutes: 0, seconds: 0 });
    const imageSectionRef = useRef<HTMLDivElement>(null);

    const form = useForm({
        initialValues: {
            workout_type: defaultType,
            workout_date: new Date(),
            distance_input: 0, // This is either km or m based on type
            avg_heart_rate: undefined as number | undefined,
            cadence: undefined as number | undefined,
            swolf: undefined as number | undefined,
            avg_power: undefined as number | undefined, // for cycling
            sharing_type: 'public',
            shared_group_id: null,
        },
        validate: {
            distance_input: (value) => (value > 0 ? null : '거리를 입력해주세요'),
        },
    });

    // Reset fields when type changes
    useEffect(() => {
        // Optional: Reset specific fields if needed when type changes
        // For now we keep distance input but user might need to adjust value
        form.setFieldValue('workout_type', defaultType);
    }, [defaultType]);

    const handleImageSelect = (files: File[]) => {
        const newImages = [...images, ...files].slice(0, MAX_WORKOUT_IMAGES);
        setImages(newImages);
        const previews = newImages.map(file => URL.createObjectURL(file));
        setImagePreviews(previews);
        // 기존 사진의 분석 결과는 유지하고, 새 사진은 미분석 상태로 추가
        setAnalyses(prev => newImages.map((_, i) => prev[i] ?? { status: 'idle' }));

        // Scroll to image section to show AI button
        setTimeout(() => {
            imageSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
    };

    const removeImage = (index: number) => {
        const newImages = images.filter((_, i) => i !== index);
        const newPreviews = imagePreviews.filter((_, i) => i !== index);
        setImages(newImages);
        setImagePreviews(newPreviews);
        setAnalyses(prev => prev.filter((_, i) => i !== index));
    };

    /** 추출된(또는 합산된) 기록을 입력 항목에 반영 */
    const applyExtracted = (data: ExtractedWorkout, sourceCount: number) => {
        const type = data.workout_type ?? form.values.workout_type;
        if (data.workout_type) form.setFieldValue('workout_type', data.workout_type);
        if (data.workout_date) form.setFieldValue('workout_date', new Date(data.workout_date));
        if (data.distance_meters) {
            // 수영은 m, 그 외 종목은 km 단위로 입력
            form.setFieldValue(
                'distance_input',
                type === 'swimming' ? data.distance_meters : Math.round(data.distance_meters / 10) / 100,
            );
        }
        // 평균 지표는 이전 추출값이 남지 않도록 항상 덮어씀
        form.setFieldValue('avg_heart_rate', data.avg_heart_rate ?? undefined);
        form.setFieldValue('cadence', data.cadence ?? undefined);
        form.setFieldValue('swolf', data.swolf ?? undefined);
        form.setFieldValue('avg_power', data.avg_power ?? undefined);
        if (data.duration_seconds) {
            const total = data.duration_seconds;
            setTimeState({
                hours: Math.floor(total / 3600),
                minutes: Math.floor((total % 3600) / 60),
                seconds: total % 60,
            });
        }

        setAiFilledCount(sourceCount);
        setReviewOpened(false);
        notifications.show({
            title: '입력 완료',
            message: sourceCount > 1
                ? `사진 ${sourceCount}장의 기록을 합산해 입력했습니다. 내용을 확인해주세요.`
                : '이미지에서 데이터를 추출했습니다. 내용을 확인해주세요.',
            color: 'blue',
        });
        // Scroll to top to show alert
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const analyzeOne = async (file: File): Promise<ImageAnalysis> => {
        try {
            const formData = new FormData();
            formData.append('file', file);
            const response = await fetch('/api/analyze-workout-image', { method: 'POST', body: formData });
            if (!response.ok) {
                return { status: 'error', message: response.status === 429 ? '사용량 초과' : '분석 실패' };
            }
            const data = normalizeExtraction(await response.json());
            return data ? { status: 'record', data } : { status: 'none' };
        } catch {
            return { status: 'error', message: '분석 실패' };
        }
    };

    const toRecords = (list: ImageAnalysis[]): AnalyzedRecord[] =>
        list.flatMap((a, i) => a.status === 'record' ? [{ imageIndex: i, preview: imagePreviews[i], data: a.data }] : []);

    /** 업로드한 모든 사진을 분석 (이미 분석된 사진은 결과 재사용) */
    const handleAnalyzeAll = async () => {
        if (images.length === 0) return;
        setAnalyzing(true);
        setAiFilledCount(0);

        const current: ImageAnalysis[] = images.map((_, i) => analyses[i] ?? { status: 'idle' });
        const needsWork = (a: ImageAnalysis) => a.status !== 'record' && a.status !== 'none';
        setAnalyses(current.map(a => needsWork(a) ? { status: 'analyzing' } : a));

        const results = await Promise.all(
            images.map((file, i) => needsWork(current[i]) ? analyzeOne(file) : Promise.resolve(current[i])),
        );
        setAnalyses(results);
        setAnalyzing(false);

        const records = toRecords(results);
        const failed = results.filter((r): r is { status: 'error'; message: string } => r.status === 'error');

        if (records.length === 0) {
            notifications.show({
                title: '분석 실패',
                message: failed.length === 0
                    ? '운동 기록이 담긴 사진을 찾지 못했습니다. 운동 결과 화면 캡처를 올려주세요.'
                    : failed.some(f => f.message === '사용량 초과')
                        ? 'AI 사용량이 초과되었습니다. 30초 후 다시 시도해주세요.'
                        : '이미지 분석에 실패했습니다. 다시 시도해주세요.',
                color: 'red',
            });
            return;
        }

        if (failed.length > 0) {
            notifications.show({
                title: '일부 사진 분석 실패',
                message: `사진 ${failed.length}장은 분석하지 못했습니다. 다시 누르면 실패한 사진만 재시도합니다.`,
                color: 'orange',
            });
        }

        if (records.length === 1) {
            applyExtracted(records[0].data, 1);
            return;
        }

        // 기록 사진이 2장 이상이면 개별 결과를 보여주고 합산 여부/종목을 선택
        setReviewRecords(records);
        setReviewOpened(true);
    };

    const renderAnalysisBadge = (a: ImageAnalysis | undefined) => {
        if (!a || a.status === 'idle') return null;
        const style = { position: 'absolute' as const, left: 5, top: 5 };
        switch (a.status) {
            case 'analyzing':
                return <Badge size="sm" variant="filled" style={style} color="grape" leftSection={<Loader size={10} color="white" />}>분석 중</Badge>;
            case 'record':
                return <Badge size="sm" variant="filled" style={style} color="teal">{typeLabelOf(a.data.workout_type)} 기록</Badge>;
            case 'none':
                return <Badge size="sm" variant="filled" style={style} color="gray">기록 없음</Badge>;
            case 'error':
                return <Badge size="sm" variant="filled" style={style} color="red">{a.message}</Badge>;
        }
    };

    const recordCount = analyses.filter(a => a.status === 'record').length;

    const handleSubmit = async (values: typeof form.values) => {
        setLoading(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('로그인이 필요합니다.');

            // Calculate duration in seconds
            const durationSeconds = (timeState.hours * 3600) + (timeState.minutes * 60) + timeState.seconds;
            if (durationSeconds <= 0) {
                throw new Error('운동 시간을 입력해주세요.');
            }

            // Calculate distance in meters
            // Swimming: input is meters. Others: input is km -> convert to meters.
            let distanceMeters = values.distance_input;
            if (values.workout_type !== 'swimming') {
                distanceMeters = Math.round(values.distance_input * 1000);
            }

            const payload = {
                user_id: user.id,
                workout_type: values.workout_type,
                // Fix: Use dayjs to format date as YYYY-MM-DD in local time to avoid timezone shifts
                workout_date: dayjs(values.workout_date).format('YYYY-MM-DD'),
                duration_seconds: durationSeconds,
                distance_meters: distanceMeters,
                avg_heart_rate: values.avg_heart_rate || null,
                cadence: values.cadence || null,  // Clean inputs
                swolf: values.swolf || null,      // Clean inputs
                avg_power: values.avg_power || null, // for cycling
                sharing_type: values.sharing_type,
                shared_group_id: values.shared_group_id || null,
            };

            // Insert workout
            const { data: workout, error: workoutError } = await supabase
                .from('workouts')
                .insert(payload)
                .select()
                .single();

            if (workoutError) throw workoutError;

            // Upload images
            if (images.length > 0) {
                for (const image of images) {
                    const fileExt = image.name.split('.').pop();
                    const fileName = `${user.id}/${workout.id}/${Date.now()}.${fileExt}`;
                    const { error: uploadError } = await supabase.storage
                        .from('workout-images')
                        .upload(fileName, image);
                    if (uploadError) throw uploadError;
                    const { data: { publicUrl } } = supabase.storage
                        .from('workout-images')
                        .getPublicUrl(fileName);
                    await supabase.from('workout_images').insert({
                        workout_id: workout.id,
                        image_url: publicUrl,
                    });
                }
            }

            notifications.show({ title: '성공', message: '운동 기록이 저장되었습니다', color: 'green' });
            router.push('/dashboard');
        } catch (error: any) {
            console.error('Create workout error:', error);
            let errorMessage = '운동 기록 저장에 실패했습니다';
            if (error.code === '42501') errorMessage = '저장 권한이 없습니다. 승인된 사용자만 기록할 수 있습니다.';
            else if (error.message) errorMessage = error.message;
            notifications.show({ title: '오류', message: errorMessage, color: 'red' });
        } finally {
            setLoading(false);
        }
    };

    const isSwimming = form.values.workout_type === 'swimming';
    const isCycling = form.values.workout_type === 'cycling';
    const isRunning = form.values.workout_type === 'running';
    const distanceUnit = isSwimming ? 'm' : 'km';
    const showCadence = isRunning || isCycling;
    const showSwolf = isSwimming;
    const showPower = isCycling;

    return (
        <Paper withBorder shadow="sm" p="lg">
            <form onSubmit={form.onSubmit(handleSubmit)}>
                <Stack>
                    {/* Image Upload Section - Moved to Top */}
                    <div>
                        <Group align="baseline" mb="xs">
                            <Text size="sm" fw={500}>
                                운동 인증 사진 (최대 {MAX_WORKOUT_IMAGES}장)
                            </Text>
                            <Text size="xs" c="dimmed">
                                💡 운동 결과 화면을 올리고 "AI 데이터 추출"을 누르면 자동 입력돼요. 기록이 여러 장으로 나뉘어 있으면 합산할 수 있어요
                            </Text>
                        </Group>
                        <FileButton
                            onChange={handleImageSelect}
                            accept="image/*"
                            multiple
                            disabled={images.length >= MAX_WORKOUT_IMAGES || analyzing}
                        >
                            {(props) => (
                                <Button
                                    {...props}
                                    variant="light"
                                    leftSection={<IconUpload size={16} />}
                                    disabled={images.length >= MAX_WORKOUT_IMAGES || analyzing}
                                >
                                    사진 추가
                                </Button>
                            )}
                        </FileButton>
                        <Text size="xs" c="dimmed" mt="xs">
                            {images.length} / {MAX_WORKOUT_IMAGES} 장 선택됨
                        </Text>
                    </div>

                    {imagePreviews.length > 0 && (
                        <div ref={imageSectionRef}>
                            <Grid>
                                {imagePreviews.map((preview, index) => (
                                    <Grid.Col key={index} span={4}>
                                        <div style={{ position: 'relative' }}>
                                            <Image
                                                src={preview}
                                                alt={`사진 ${index + 1}`}
                                                radius="sm"
                                                style={{ opacity: analyses[index]?.status === 'none' ? 0.6 : 1 }}
                                            />
                                            {renderAnalysisBadge(analyses[index])}
                                            <ActionIcon
                                                color="red"
                                                variant="filled"
                                                size="sm"
                                                style={{ position: 'absolute', top: 5, right: 5 }}
                                                onClick={() => removeImage(index)}
                                                disabled={analyzing}
                                                aria-label={`사진 ${index + 1} 삭제`}
                                            >
                                                <IconX size={14} />
                                            </ActionIcon>
                                        </div>
                                    </Grid.Col>
                                ))}
                            </Grid>

                            <Button
                                variant="light"
                                color="grape"
                                fullWidth
                                mt="sm"
                                leftSection={<IconWand size={16} />}
                                loading={analyzing}
                                onClick={handleAnalyzeAll}
                            >
                                AI 데이터 추출{images.length > 1 ? ` (사진 ${images.length}장)` : ''}
                            </Button>
                            {recordCount > 1 && !analyzing && (
                                <Button
                                    variant="subtle"
                                    color="grape"
                                    size="xs"
                                    fullWidth
                                    mt={4}
                                    onClick={() => {
                                        setReviewRecords(toRecords(analyses));
                                        setReviewOpened(true);
                                    }}
                                >
                                    추출 결과 다시 보기 (합산·종목 다시 선택)
                                </Button>
                            )}
                        </div>
                    )}

                    {aiFilledCount > 0 && (
                        <Alert variant="light" color="yellow" title="AI 데이터 자동 입력" icon={<IconAlertCircle />}>
                            {aiFilledCount > 1
                                ? `AI가 사진 ${aiFilledCount}장의 기록을 합산하여 입력했습니다. `
                                : 'AI가 이미지에서 데이터를 추출하여 입력했습니다. '}
                            저장하기 전에 내용이 정확한지 반드시 확인해주세요.
                        </Alert>
                    )}

                    <Select
                        label="운동 종목"
                        required
                        data={WORKOUT_TYPES}
                        {...form.getInputProps('workout_type')}
                    />

                    <DatePickerInput
                        label="운동 일자"
                        required
                        {...form.getInputProps('workout_date')}
                    />


                    <Grid>
                        <Grid.Col span={12}>
                            <Text size="sm" fw={500} mb={4}>운동 시간 (필수)</Text>
                            <Group gap="xs" grow>
                                <NumberInput
                                    placeholder="시"
                                    suffix="시간"
                                    min={0}
                                    value={timeState.hours}
                                    onChange={(v) => setTimeState(p => ({ ...p, hours: Number(v) }))}
                                    allowNegative={false}
                                />
                                <NumberInput
                                    placeholder="분"
                                    suffix="분"
                                    min={0}
                                    max={59}
                                    value={timeState.minutes}
                                    onChange={(v) => setTimeState(p => ({ ...p, minutes: Number(v) }))}
                                    allowNegative={false}
                                />
                                <NumberInput
                                    placeholder="초"
                                    suffix="초"
                                    min={0}
                                    max={59}
                                    value={timeState.seconds}
                                    onChange={(v) => setTimeState(p => ({ ...p, seconds: Number(v) }))}
                                    allowNegative={false}
                                />
                            </Group>
                        </Grid.Col>
                    </Grid>

                    <Grid>
                        <Grid.Col span={{ base: 12, sm: 6 }}>
                            <NumberInput
                                label={`거리 (${distanceUnit})`}
                                required
                                min={0}
                                step={isSwimming ? 10 : 0.1}
                                decimalScale={isSwimming ? 0 : 2}
                                {...form.getInputProps('distance_input')}
                            />
                        </Grid.Col>
                        <Grid.Col span={{ base: 12, sm: 6 }}>
                            <NumberInput
                                label="평균 심박수 (bpm) (선택)"
                                min={0}
                                max={250}
                                {...form.getInputProps('avg_heart_rate')}
                            />
                        </Grid.Col>
                    </Grid>

                    {showCadence && (
                        <NumberInput
                            label={isCycling ? "평균 케이던스 (rpm) (선택)" : "케이던스 (spm) (선택)"}
                            min={0}
                            {...form.getInputProps('cadence')}
                        />
                    )}

                    {showPower && (
                        <NumberInput
                            label="평균 파워 (W) (선택)"
                            min={0}
                            {...form.getInputProps('avg_power')}
                        />
                    )}

                    {showSwolf && (
                        <NumberInput
                            label="SWOLF (선택)"
                            min={0}
                            {...form.getInputProps('swolf')}
                        />
                    )}

                    <Select
                        label="공유 설정"
                        required
                        data={SHARING_TYPES}
                        {...form.getInputProps('sharing_type')}
                    />

                    <Group justify="flex-end" mt="md">
                        <Button variant="subtle" onClick={() => router.back()}>
                            취소
                        </Button>
                        <Button type="submit" loading={loading}>
                            저장
                        </Button>
                    </Group>
                </Stack>
            </form>

            <ImageAnalysisReviewModal
                opened={reviewOpened}
                records={reviewRecords}
                onClose={() => setReviewOpened(false)}
                onApply={applyExtracted}
            />
        </Paper>
    );
}

export default function NewWorkoutPage() {
    return (
        <Container size="md">
            <Title order={2} mb="md">운동 기록하기</Title>
            <Suspense fallback={<div>Loading...</div>}>
                <NewWorkoutContent />
            </Suspense>
        </Container>
    );
}

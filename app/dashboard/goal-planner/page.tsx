'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
    ActionIcon,
    Alert,
    Badge,
    Button,
    Checkbox,
    Group,
    Loader,
    NumberInput,
    Paper,
    Stack,
    Text,
    Textarea,
    Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft, IconRefresh, IconSend, IconSparkles, IconTargetArrow } from '@tabler/icons-react';
import { createClient } from '@/lib/supabase/client';
import { getRecapYear, TYPE_EMOJI, TYPE_LABELS } from '@/lib/recap/compute';
import {
    PERIOD_LABELS,
    PLANNER_MAX_MESSAGE_LENGTH,
    PLANNER_MAX_USER_TURNS,
    goalUnit,
    type PlannerMessage,
    type PlannerProposal,
    type PlannerResponse,
} from '@/lib/goal-planner';
import type { PersonalGoal } from '@/types';
import { currentGoalYear } from '@/lib/goals';

type SavedState = { messages: PlannerMessage[]; proposal: PlannerProposal | null };

const QUICK_REPLIES = ['올해보다 조금 더 꾸준히 하고 싶어요', '첫 대회에 도전해 보고 싶어요', '부상 없이 즐겁게 운동하고 싶어요'];

export default function GoalPlannerPage() {
    const supabase = createClient();
    const nextYear = getRecapYear() + 1;
    const [userId, setUserId] = useState<string | null>(null);
    const [messages, setMessages] = useState<PlannerMessage[]>([]);
    const [proposal, setProposal] = useState<PlannerProposal | null>(null);
    const [input, setInput] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const bottomRef = useRef<HTMLDivElement>(null);

    const storageKey = userId ? `goal_planner_v1_${userId}_${nextYear}` : null;
    const userTurns = messages.filter(m => m.role === 'user').length;
    const turnsLeft = PLANNER_MAX_USER_TURNS - userTurns;

    const ask = async (history: PlannerMessage[]) => {
        setSending(true);
        setError(null);
        try {
            const res = await fetch('/api/goal-planner', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: history }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '응답을 받지 못했어요.');
            const { reply, proposal: next } = data as PlannerResponse;
            setMessages([...history, { role: 'model', text: reply }]);
            if (next) setProposal(next);
        } catch (e) {
            setMessages(history);
            setError((e as Error).message);
        } finally {
            setSending(false);
        }
    };

    // 사용자 확인 후 저장된 대화 복원, 없으면 AI가 첫 인사
    useEffect(() => {
        (async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;
            setUserId(user.id);
            try {
                const saved = localStorage.getItem(`goal_planner_v1_${user.id}_${nextYear}`);
                if (saved) {
                    const parsed: SavedState = JSON.parse(saved);
                    if (parsed.messages?.length) {
                        setMessages(parsed.messages);
                        setProposal(parsed.proposal);
                        return;
                    }
                }
            } catch { /* localStorage 사용 불가 */ }
            ask([]);
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 대화 내용을 기기에 저장 (새로고침해도 이어서 대화)
    useEffect(() => {
        if (!storageKey || messages.length === 0) return;
        try { localStorage.setItem(storageKey, JSON.stringify({ messages, proposal })); } catch { /* 무시 */ }
    }, [storageKey, messages, proposal]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages, sending, proposal]);

    const send = (text: string) => {
        const trimmed = text.trim();
        if (!trimmed || sending || turnsLeft <= 0) return;
        setInput('');
        const history: PlannerMessage[] = [...messages, { role: 'user', text: trimmed }];
        setMessages(history);
        ask(history);
    };

    const restart = () => {
        if (!confirm('대화를 처음부터 다시 시작할까요?')) return;
        if (storageKey) try { localStorage.removeItem(storageKey); } catch { /* 무시 */ }
        setMessages([]);
        setProposal(null);
        ask([]);
    };

    return (
        <Stack gap="md" py="md" style={{ maxWidth: 640, margin: '0 auto' }}>
            <Group justify="space-between" wrap="nowrap">
                <Group gap="xs" wrap="nowrap">
                    <ActionIcon component={Link} href="/dashboard" variant="subtle" aria-label="뒤로">
                        <IconArrowLeft size={20} />
                    </ActionIcon>
                    <Title order={3}>AI와 {nextYear} 목표 세우기</Title>
                </Group>
                <Button variant="subtle" size="xs" leftSection={<IconRefresh size={14} />} onClick={restart} disabled={sending}>
                    새로 시작
                </Button>
            </Group>

            <Text size="sm" c="dimmed">
                올해 운동 기록을 바탕으로 AI 코치와 이야기하며 내년 목표를 정해요. 마음에 드는 제안이 나오면 내년 목표로 예약할 수 있어요.
            </Text>

            <Stack gap="sm">
                {messages.map((m, i) => (
                    <Bubble key={i} message={m} />
                ))}
                {sending && (
                    <Group gap="xs">
                        <Loader size="xs" type="dots" />
                        <Text size="sm" c="dimmed">AI 코치가 생각하는 중이에요…</Text>
                    </Group>
                )}
                {error && (
                    <Alert color="red" variant="light">
                        <Group justify="space-between" wrap="nowrap">
                            <Text size="sm">{error}</Text>
                            <Button size="xs" variant="light" color="red" onClick={() => ask(messages)}>다시 시도</Button>
                        </Group>
                    </Alert>
                )}
            </Stack>

            {proposal && userId && (
                <ProposalCard key={JSON.stringify(proposal)} proposal={proposal} userId={userId} nextYear={nextYear} />
            )}

            {userTurns === 0 && messages.length > 0 && !sending && (
                <Group gap="xs">
                    {QUICK_REPLIES.map(q => (
                        <Badge key={q} variant="light" size="lg" radius="xl" style={{ cursor: 'pointer', textTransform: 'none' }} onClick={() => send(q)}>
                            {q}
                        </Badge>
                    ))}
                </Group>
            )}

            {turnsLeft > 0 ? (
                <Paper withBorder radius="md" p="xs" style={{ position: 'sticky', bottom: 8, background: 'var(--mantine-color-body)' }}>
                    <Group gap="xs" align="flex-end" wrap="nowrap">
                        <Textarea
                            style={{ flex: 1 }}
                            autosize
                            minRows={1}
                            maxRows={4}
                            maxLength={PLANNER_MAX_MESSAGE_LENGTH}
                            placeholder={proposal ? '수정하고 싶은 점을 말해 주세요' : '메시지를 입력하세요'}
                            value={input}
                            onChange={e => setInput(e.currentTarget.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    send(input);
                                }
                            }}
                            disabled={sending}
                        />
                        <ActionIcon size="lg" onClick={() => send(input)} disabled={sending || !input.trim()} aria-label="보내기">
                            <IconSend size={18} />
                        </ActionIcon>
                    </Group>
                    <Text size="xs" c="dimmed" mt={4}>남은 대화 {turnsLeft}회</Text>
                </Paper>
            ) : (
                <Alert variant="light" color="gray">
                    대화 횟수를 모두 사용했어요. 제안된 목표를 적용하거나 &lsquo;새로 시작&rsquo;으로 다시 대화할 수 있어요.
                </Alert>
            )}
            <div ref={bottomRef} />
        </Stack>
    );
}

function Bubble({ message }: { message: PlannerMessage }) {
    const isUser = message.role === 'user';
    return (
        <Group justify={isUser ? 'flex-end' : 'flex-start'} align="flex-start" gap="xs" wrap="nowrap">
            {!isUser && (
                <ActionIcon variant="light" radius="xl" color="violet" component="div" aria-hidden>
                    <IconSparkles size={16} />
                </ActionIcon>
            )}
            <Paper
                radius="lg"
                px="md"
                py="xs"
                maw="85%"
                bg={isUser ? 'blue.6' : 'gray.1'}
                c={isUser ? 'white' : undefined}
            >
                <Text size="sm" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{message.text}</Text>
            </Paper>
        </Group>
    );
}

type DraftGoal = PlannerProposal['goals'][number] & { selected: boolean };

function ProposalCard({ proposal, userId, nextYear }: { proposal: PlannerProposal; userId: string; nextYear: number }) {
    const supabase = createClient();
    const [drafts, setDrafts] = useState<DraftGoal[]>(proposal.goals.map(g => ({ ...g, selected: true })));
    const [overallGoal, setOverallGoal] = useState(proposal.overall_goal);
    // 종합 목표(user_profiles.overall_goal)는 연도 구분이 없어 저장하면 바로 AI 코칭에 반영됨 → 12월(예약)에는 기본 해제
    const [applyOverall, setApplyOverall] = useState(!!proposal.overall_goal && !(nextYear > currentGoalYear()));
    const [current, setCurrent] = useState<PersonalGoal[]>([]);
    const [saving, setSaving] = useState(false);
    const [applied, setApplied] = useState(false);

    useEffect(() => {
        supabase.from('personal_goals').select('*').eq('user_id', userId).then(({ data }) => setCurrent(data ?? []));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId]);

    const update = (i: number, patch: Partial<DraftGoal>) =>
        setDrafts(prev => prev.map((d, idx) => (idx === i ? { ...d, ...patch } : d)));

    const selected = drafts.filter(d => d.selected && d.target_value > 0);
    // 12월에는 예약(새해부터 적용), 1월에 세우면 바로 적용
    const isReservation = nextYear > currentGoalYear();

    const apply = async () => {
        if (selected.length === 0 && !applyOverall) return;
        setSaving(true);
        try {
            for (const g of selected) {
                // 내년(nextYear) 목표로 저장: 올해 목표는 그대로 두고, 새해부터 적용됨
                const existing = current.find(c => c.activity_type === g.activity_type && c.period_type === g.period_type && c.goal_year === nextYear);
                const values = { target_value: g.target_value, metric_type: 'distance' as const, is_active: true };
                const { error } = existing
                    ? await supabase.from('personal_goals').update(values).eq('id', existing.id)
                    : await supabase.from('personal_goals').insert({ user_id: userId, activity_type: g.activity_type, period_type: g.period_type, goal_year: nextYear, ...values });
                if (error) throw error;
            }
            if (applyOverall && overallGoal.trim()) {
                const { error } = await supabase.from('user_profiles').update({ overall_goal: overallGoal.trim() }).eq('id', userId);
                if (error) throw error;
            }
            setApplied(true);
            notifications.show({
                message: isReservation ? `${nextYear}년 목표를 예약했어요! 1월 1일부터 적용돼요 💪` : `${nextYear}년 목표를 적용했어요! 💪`,
                color: 'green',
            });
            const { data } = await supabase.from('personal_goals').select('*').eq('user_id', userId);
            setCurrent(data ?? []);
        } catch (e) {
            console.error('Goal apply error:', e);
            notifications.show({ message: '목표 저장에 실패했어요. 다시 시도해 주세요.', color: 'red' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Paper withBorder radius="lg" p="md" style={{ borderColor: 'var(--mantine-color-violet-4)' }}>
            <Stack gap="sm">
                <Group gap="xs">
                    <IconTargetArrow size={20} color="var(--mantine-color-violet-6)" />
                    <Text fw={700}>AI 코치의 {nextYear}년 목표 제안</Text>
                </Group>

                {drafts.map((g, i) => {
                    // 그 해에 적용될 기존 목표 (그 해 예약 목표, 없으면 이어지는 이전 연도 목표)
                    const existing = current
                        .filter(c => c.activity_type === g.activity_type && c.period_type === g.period_type && c.goal_year <= nextYear)
                        .sort((a, b) => b.goal_year - a.goal_year)[0];
                    const unit = goalUnit(g.activity_type);
                    return (
                        <Paper key={`${g.activity_type}-${g.period_type}`} withBorder radius="md" p="sm">
                            <Group justify="space-between" wrap="nowrap" align="flex-start">
                                <Checkbox
                                    checked={g.selected}
                                    onChange={e => update(i, { selected: e.currentTarget.checked })}
                                    label={
                                        <Text size="sm" fw={600}>
                                            {TYPE_EMOJI[g.activity_type]} {TYPE_LABELS[g.activity_type]} · {PERIOD_LABELS[g.period_type]}
                                        </Text>
                                    }
                                    description={g.reason || undefined}
                                />
                                <NumberInput
                                    w={130}
                                    size="xs"
                                    min={0}
                                    decimalScale={1}
                                    rightSection={<Text size="xs" c="dimmed" pr={6}>{unit}</Text>}
                                    value={g.target_value}
                                    onChange={v => update(i, { target_value: Number(v) || 0 })}
                                    disabled={!g.selected}
                                />
                            </Group>
                            {existing && (
                                <Text size="xs" c="dimmed" mt={4}>
                                    {existing.goal_year === nextYear ? `이미 예약한 ${nextYear}년 목표` : `${existing.goal_year}년 목표`} {existing.target_value}{unit}{existing.is_active ? '' : ' (꺼짐)'}
                                    {existing.goal_year === nextYear ? ' → 적용 시 변경돼요' : ` → ${nextYear}년부터 새 목표로 바뀌어요`}
                                </Text>
                            )}
                        </Paper>
                    );
                })}

                {proposal.overall_goal && (
                    <Stack gap={4}>
                        <Checkbox
                            checked={applyOverall}
                            onChange={e => setApplyOverall(e.currentTarget.checked)}
                            label={<Text size="sm" fw={600}>종합 목표로도 저장</Text>}
                            description={isReservation ? '종합 목표는 저장하면 지금 바로 바뀌고 AI 코칭에도 반영돼요' : undefined}
                        />
                        <Textarea autosize minRows={2} maxLength={200} value={overallGoal} onChange={e => setOverallGoal(e.currentTarget.value)} disabled={!applyOverall} />
                    </Stack>
                )}

                <Text size="xs" c="dimmed">
                    {isReservation
                        ? `올해 목표는 그대로 두고, ${nextYear}년 1월 1일부터 이 목표가 적용돼요. 예약한 목표는 내 정보 > 운동 목표 설정의 '${nextYear}년 (예약)'에서 고치거나 취소할 수 있어요.`
                        : '적용하면 지금 바로 대시보드 목표에 반영돼요.'}
                </Text>

                <Group grow>
                    <Button
                        leftSection={<IconTargetArrow size={16} />}
                        variant="gradient"
                        gradient={{ from: '#6d28d9', to: '#db2777', deg: 120 }}
                        onClick={apply}
                        loading={saving}
                        disabled={selected.length === 0 && !(applyOverall && overallGoal.trim())}
                    >
                        {isReservation
                            ? (applied ? '다시 예약하기' : `${nextYear}년 목표로 예약하기`)
                            : (applied ? '다시 적용하기' : '내 목표로 적용하기')}
                    </Button>
                    {applied && (
                        <Button component={Link} href={isReservation ? `/dashboard/profile?tab=goals&activity=${selected[0]?.activity_type ?? 'running'}&year=${nextYear}` : '/dashboard'} variant="light">
                            {isReservation ? '예약한 목표 보기' : '대시보드에서 보기'}
                        </Button>
                    )}
                </Group>
            </Stack>
        </Paper>
    );
}

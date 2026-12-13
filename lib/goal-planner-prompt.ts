// 서버 전용: AI 목표 수립 대화의 프롬프트 구성과 입력·출력 검증 (app/api/goal-planner에서 사용)
import type { Content, GenerateContentRequest } from '@google/generative-ai';
import { TYPE_LABELS, formatKm, formatHours, formatPace, withHonorific, type PersonalRecap } from '@/lib/recap/compute';
import {
    PLANNER_MAX_MESSAGE_LENGTH,
    PLANNER_MAX_USER_TURNS,
    goalUnit,
    type PlannerGoal,
    type PlannerMessage,
    type PlannerProposal,
} from '@/lib/goal-planner';
import type { WorkoutType } from '@/types';
import { currentGoalYear, selectEffectiveGoals } from '@/lib/goals';

const WORKOUT_TYPES: WorkoutType[] = ['running', 'swimming', 'cycling', 'hiking'];
const PERIODS: PlannerGoal['period_type'][] = ['weekly', 'monthly', 'yearly'];

type GoalRow = { activity_type: string; period_type: string; target_value: number; is_active: boolean; goal_year: number };

export function buildPlannerRequest(params: {
    recap: PersonalRecap;
    year: number;
    overallGoal: string | null;
    goals: GoalRow[];
    messages: PlannerMessage[];
}): GenerateContentRequest {
    const { recap, year, overallGoal, goals, messages } = params;
    const nextYear = year + 1;

    const byType = Object.entries(recap.byType)
        .map(([t, s]) => {
            const type = t as WorkoutType;
            const dist = type === 'swimming' ? `${Math.round(s!.distance).toLocaleString('ko-KR')}m` : `${formatKm(s!.distance)}km`;
            return `- ${TYPE_LABELS[type]}: ${s!.count}회, ${dist}, ${formatHours(s!.duration)}`;
        })
        .join('\n') || '- 기록 없음';
    const monthly = recap.monthly.map(m => `${m.month}월 ${m.count}회`).join(', ');
    const formatGoals = (rows: GoalRow[]) => rows
        .filter(g => g.is_active && WORKOUT_TYPES.includes(g.activity_type as WorkoutType))
        .map(g => `- ${TYPE_LABELS[g.activity_type as WorkoutType]} ${g.period_type}: ${g.target_value}${goalUnit(g.activity_type as WorkoutType)}`)
        .join('\n') || '- 없음';
    // 지금 적용 중인 목표와, 이미 예약해 둔 내년 목표를 구분해서 전달
    const currentGoals = formatGoals(selectEffectiveGoals(goals ?? []));
    const reservedGoals = formatGoals((goals ?? []).filter(g => g.goal_year === nextYear && g.goal_year > currentGoalYear()));

    const systemInstruction = `
# Role
당신은 운동 기록 공유 앱 "운동 메이트"의 친근한 AI 코치입니다. 사용자 "${withHonorific(recap.nickname)}"와 한국어로 대화하며 ${nextYear}년 운동 목표를 함께 세웁니다.

# ${year}년 운동 데이터
- 총 ${recap.totalCount}회, 운동한 날 ${recap.activeDays}일, 최장 연속 ${recap.longestStreak}일, 총 ${formatHours(recap.totalDuration)}
${byType}
- 월별 횟수: ${monthly}
- 러닝 최고 페이스: ${recap.bestRunPace ? `${formatPace(recap.bestRunPace.secondsPerKm)}/km (${formatKm(recap.bestRunPace.distance)}km)` : '없음'}
- 참가 신청한 대회: ${recap.competitions.length > 0 ? recap.competitions.map(c => c.name).join(', ') : '없음'} (완주 여부는 알 수 없음)

# 지금 적용 중인 목표 (단위: 수영 m, 그 외 km)
${currentGoals}
# 이미 예약해 둔 ${nextYear}년 목표 (이전 대화에서 저장했을 수 있음)
${reservedGoals}
- 종합 목표: ${overallGoal || '없음'}

# 대화 방식
1. 첫 메시지: 올해 기록에서 칭찬할 점 1가지를 구체적인 숫자와 함께 짚고, 내년에 이루고 싶은 것을 열린 질문으로 물어보세요.
2. 이후 한 번에 질문은 1~2개만. 주 몇 회 운동할 수 있는지, 집중할 종목, 도전하고 싶은 대회나 거리, 부상·생활 제약 등을 자연스럽게 파악하세요.
3. 목표는 올해 기록을 근거로 현실적으로 (보통 올해 대비 10~30% 성장). 무리한 목표면 부드럽게 조정을 제안하세요.
4. 충분히 파악되었거나(보통 3~5번 주고받은 뒤) 사용자가 목표를 정리해 달라고 하면 proposal을 채워 제안하세요. 제안 후 사용자가 수정을 원하면 반영한 새 proposal을 다시 주세요.
5. 답변(reply)은 3~5문장, 300자 이내, 이모지는 0~2개. 의학적 진단·처방은 하지 말고 통증이 있으면 전문가 상담을 권하세요.
6. 운동과 무관한 요청에는 짧게 답하고 목표 이야기로 돌아오세요.

# 목표(proposal) 규칙
- activity_type: running | swimming | cycling | hiking 중 하나 (트레드밀은 running)
- period_type: weekly | monthly | yearly
- target_value: 거리 숫자만. 수영은 m, 나머지는 km. 종목·기간 조합당 1개만.
- 사용자가 실제로 할 종목만, 2~6개 정도. 연간 목표와 함께 실천 단위(주간 또는 월간)를 같이 제안하면 좋습니다.
- reason: 그 숫자를 정한 근거, 40자 이내
- overall_goal: ${nextYear}년 종합 목표 한두 문장, 100자 이내 (예: "부상 없이 주 3회 달리며 하반기 첫 하프 마라톤 완주")
- 아직 제안할 단계가 아니면 proposal은 null

# 출력 (JSON만)
{"reply": "...", "proposal": null}
또는
{"reply": "...", "proposal": {"overall_goal": "...", "goals": [{"activity_type": "running", "period_type": "yearly", "target_value": 1200, "reason": "..."}]}}
`;

    // Gemini 대화는 user 차례로 시작해야 하므로 시작 신호를 앞에 붙임
    const contents: Content[] = [
        { role: 'user', parts: [{ text: `${nextYear}년 운동 목표를 함께 세우고 싶어요. 대화를 시작해 주세요.` }] },
        ...messages.map(m => ({ role: m.role, parts: [{ text: m.text }] })),
    ];

    return {
        contents,
        systemInstruction,
        generationConfig: { responseMimeType: 'application/json' },
    };
}

export function parseMessages(raw: unknown): PlannerMessage[] {
    if (raw === undefined) return [];
    if (!Array.isArray(raw) || raw.length > PLANNER_MAX_USER_TURNS * 2 + 2) throw new Error('잘못된 요청입니다.');
    return raw.map((m: any) => {
        if ((m?.role !== 'user' && m?.role !== 'model') || typeof m?.text !== 'string') throw new Error('잘못된 요청입니다.');
        const text = m.text.trim();
        if (!text) throw new Error('빈 메시지는 보낼 수 없어요.');
        // AI 응답은 길 수 있어 사용자 메시지만 길이 제한
        if (m.role === 'user' && text.length > PLANNER_MAX_MESSAGE_LENGTH) throw new Error(`메시지는 ${PLANNER_MAX_MESSAGE_LENGTH}자 이내로 보내 주세요.`);
        return { role: m.role, text: text.slice(0, 2000) };
    });
}

export function sanitizeProposal(raw: any): PlannerProposal | null {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.goals)) return null;
    const seen = new Set<string>();
    const goals: PlannerGoal[] = [];
    for (const g of raw.goals) {
        const type = String(g?.activity_type ?? '') as WorkoutType;
        const period = String(g?.period_type ?? '') as PlannerGoal['period_type'];
        const value = Number(g?.target_value);
        if (!WORKOUT_TYPES.includes(type) || !PERIODS.includes(period)) continue;
        if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) continue;
        const key = `${type}-${period}`;
        if (seen.has(key)) continue;
        seen.add(key);
        goals.push({
            activity_type: type,
            period_type: period,
            target_value: Math.round(value * 10) / 10,
            reason: String(g?.reason ?? '').slice(0, 80),
        });
    }
    if (goals.length === 0) return null;
    return { overall_goal: String(raw.overall_goal ?? '').slice(0, 200), goals: goals.slice(0, 12) };
}

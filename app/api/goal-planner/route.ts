import { NextRequest, NextResponse } from 'next/server';
import { generateContent } from '@/lib/ai/gemini';
import { createClient } from '@/lib/supabase/server';
import { getPersonalRecap } from '@/lib/recap/data';
import { getRecapYear } from '@/lib/recap/compute';
import { PLANNER_MAX_USER_TURNS, type PlannerMessage } from '@/lib/goal-planner';
import { buildPlannerRequest, parseMessages, sanitizeProposal } from '@/lib/goal-planner-prompt';

export const dynamic = 'force-dynamic';

// 내년 운동 목표를 AI와 대화하며 함께 세우는 엔드포인트 (연말 특집 2탄)
// body: { messages: PlannerMessage[] } — 빈 배열이면 AI가 첫 인사로 대화를 시작
export async function POST(req: NextRequest) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    let messages: PlannerMessage[];
    try {
        messages = parseMessages((await req.json())?.messages);
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
    if (messages.filter(m => m.role === 'user').length > PLANNER_MAX_USER_TURNS) {
        return NextResponse.json({ error: '대화 횟수를 모두 사용했어요.' }, { status: 400 });
    }

    const year = getRecapYear();

    try {
        const [recap, { data: profile }, { data: goals }] = await Promise.all([
            getPersonalRecap(user.id, year),
            supabase.from('user_profiles').select('overall_goal').eq('id', user.id).single(),
            supabase.from('personal_goals').select('activity_type, period_type, target_value, is_active, goal_year').eq('user_id', user.id),
        ]);

        const request = buildPlannerRequest({
            recap,
            year,
            overallGoal: profile?.overall_goal ?? null,
            goals: goals ?? [],
            messages,
        });
        const result = await generateContent(request);

        const text = result.response.text();
        const match = text.match(/{[\s\S]*}/);
        if (!match) throw new Error('JSON parsing failed');
        const parsed = JSON.parse(match[0]);

        const reply = String(parsed.reply ?? '').trim();
        if (!reply) throw new Error('Empty reply');

        return NextResponse.json({ reply, proposal: sanitizeProposal(parsed.proposal) });
    } catch (error) {
        console.error('Goal planner error:', error);
        return NextResponse.json({ error: 'AI 코치가 잠시 답하지 못했어요. 잠시 후 다시 시도해 주세요.' }, { status: 500 });
    }
}

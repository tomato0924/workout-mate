import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { sendPushNotification } from '@/lib/firebase/admin';
import { createClient } from '@supabase/supabase-js';

// 이 API는 클라이언트가 아닌 DB Webhook 등에 의해 호출되므로 Service Role 키를 통해 우회 권한으로 조회합니다.
const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const WEBHOOK_SECRET_HEADER = 'x-webhook-secret';

/**
 * Supabase Database Webhook에 설정한 비밀 헤더(x-webhook-secret)가
 * 환경 변수 PUSH_WEBHOOK_SECRET과 일치하는지 확인합니다.
 * 환경 변수가 없으면 모든 요청을 거부합니다(fail closed).
 */
function isAuthorizedWebhook(request: Request): boolean {
    const expected = process.env.PUSH_WEBHOOK_SECRET;
    if (!expected) {
        console.error('[Push Webhook API] PUSH_WEBHOOK_SECRET is not configured; rejecting request');
        return false;
    }

    const received = request.headers.get(WEBHOOK_SECRET_HEADER);
    if (!received) return false;

    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * [POST] /api/notifications/push
 * Supabase Database Webhook으로 notifications 테이블 INSERT 감지 시 호출됩니다.
 */
export async function POST(request: Request) {
    if (!isAuthorizedWebhook(request)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();

        // Supabase Webhook payload 구조
        // { type: 'INSERT', table: 'notifications', record: { id, user_id, actor_id, type, workout_id, content... }, ... }
        const { record, type } = body;

        if (type !== 'INSERT' || !record) {
            return NextResponse.json({ error: 'Invalid payload or not an INSERT event' }, { status: 400 });
        }

        // 1. 알림 수신자의 FCM 토큰 조회
        const { data: userProfile, error: profileError } = await supabase
            .from('user_profiles')
            .select('fcm_token')
            .eq('id', record.user_id)
            .single();

        if (profileError || !userProfile?.fcm_token) {
            // 토큰이 없거나 알림 수신 거부(또는 권한 미부여) 상태
            return NextResponse.json({ success: true, message: 'No FCM token found for user' });
        }

        // 2. 알림 발생자(Actor)의 이름 조회
        const { data: actorProfile } = await supabase
            .from('user_profiles')
            .select('nickname')
            .eq('id', record.actor_id)
            .single();

        const actorName = actorProfile?.nickname || '누군가';

        // 2.5 알림 대상 운동 기록 조회하여 요약 생성
        const { data: workoutData } = await supabase
            .from('workouts')
            .select('activity_type, content')
            .eq('id', record.workout_id)
            .single();

        let workoutSummary = '';
        if (workoutData) {
            const typeMapping: Record<string, string> = {
                running: '러닝',
                swimming: '수영',
                cycling: '사이클',
                hiking: '등산'
            };
            const typeLabel = typeMapping[workoutData.activity_type] || '운동';
            
            const contentPreview = workoutData.content 
                ? (workoutData.content.length > 20 ? workoutData.content.substring(0, 20) + '...' : workoutData.content)
                : '';
                
            if (contentPreview) {
                workoutSummary = `\n[${typeLabel} 기록] ${contentPreview}`;
            } else {
                workoutSummary = `\n[${typeLabel} 기록]`;
            }
        }

        // 3. 알림 내용 구성
        let title = 'Workout Mate';
        let pushBody = '새로운 알림이 있습니다.';

        if (record.type === 'reaction') {
            title = '새로운 반응 👏';
            pushBody = `${actorName}님이 회원님의 운동 기록에 반응을 남겼습니다: ${record.content}${workoutSummary}`;
        } else if (record.type === 'comment') {
            title = '새로운 댓글 💬';
            pushBody = `${actorName}님이 댓글을 남겼습니다: "${record.content}"${workoutSummary}`;
        } else if (record.type === 'new_competition' && record.content) {
            title = '새 대회 등록 🏅';
            pushBody = record.content;
        }

        // 운동과 무관한 알림(대회·공지)은 workout_id가 없음
        const url = record.workout_id
            ? `/dashboard/workouts/${record.workout_id}?from=feed`
            : record.competition_id
                ? `/dashboard/competitions?id=${record.competition_id}`
                : '/dashboard';

        // 4. 푸시 발송
        // 클릭 시 해당 상세 페이지로 이동할 수 있도록 data 항목 포함
        await sendPushNotification(
            userProfile.fcm_token,
            title,
            pushBody,
            {
                url, // 클릭 시 이동 경로
                workout_id: record.workout_id ? String(record.workout_id) : '',
                type: record.type
            }
        );

        return NextResponse.json({ success: true, message: 'Push notification queued' });
    } catch (error) {
        console.error('[Push Webhook API] Error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

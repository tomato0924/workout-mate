// 개인 목표의 연도(goal_year) 처리 공용 헬퍼 (클라이언트·서버 공용)
// 규칙: 종목·기간별로 "기준 연도 이하 중 가장 최근 goal_year" 목표를 사용한다.
//  - 내년 목표를 미리 저장해도 올해에는 올해 목표가 계속 적용됨
//  - 새해 목표를 따로 세우지 않은 종목은 이전 연도 목표가 이어짐
//  - 비활성(is_active=false) 목표도 선택 대상: 새해에 끈 목표가 지난해 목표를 되살리지 않도록, 고른 뒤에 활성 여부를 거름

type GoalLike = { activity_type: string; period_type: string; goal_year: number; is_active?: boolean };

/** 한국 시간 기준 현재 연도 (서버가 UTC여도 1월 1일 0~9시에 어긋나지 않도록) */
export function currentGoalYear(now: Date = new Date()): number {
    return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

/** 기준 연도에 적용되는 목표 (종목·기간별 1개). 비활성 목표는 제외 */
export function selectEffectiveGoals<T extends GoalLike>(goals: T[], year: number = currentGoalYear()): T[] {
    const picked = new Map<string, T>();
    for (const g of goals) {
        if (g.goal_year > year) continue;
        const key = `${g.activity_type}-${g.period_type}`;
        const prev = picked.get(key);
        if (!prev || g.goal_year > prev.goal_year) picked.set(key, g);
    }
    return Array.from(picked.values()).filter(g => g.is_active !== false);
}

/** 기준 연도 이후에 적용될 예약 목표 (연도 오름차순) */
export function selectUpcomingGoals<T extends GoalLike>(goals: T[], year: number = currentGoalYear()): T[] {
    return goals.filter(g => g.goal_year > year).sort((a, b) => a.goal_year - b.goal_year);
}

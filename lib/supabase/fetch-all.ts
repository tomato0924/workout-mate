// Supabase는 한 번에 최대 1000행만 돌려주므로, 그보다 많을 수 있는 조회는 나눠서 모두 가져온다. (클라이언트·서버 공용)
const PAGE = 1000;

/**
 * 결과를 페이지 단위로 끝까지 가져온다.
 * 페이지 사이에 행이 겹치거나 빠지지 않도록 build 쿼리에는 고유한 정렬 기준(id 등)을 포함할 것.
 */
export async function fetchAllRows<T>(
    build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await build(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE) break;
    }
    return rows;
}

import * as XLSX from 'xlsx';

export type ImportRow = Record<string, unknown>;

// CSV는 UTF-8(BOM 유무 무관)을 우선하고, 아니면 한국어 엑셀이 저장하는 CP949로 읽는다
function decodeCsv(buffer: Uint8Array): string {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
        return new TextDecoder('euc-kr').decode(buffer);
    }
}

// 업로드한 CSV/Excel의 첫 시트를 행 목록으로 읽는다
export function readImportRows(buffer: Uint8Array, isCsv: boolean): ImportRow[] {
    // raw: true — xlsx가 CSV의 "2027-03-21" 같은 값을 날짜 일련번호(숫자)로 바꾸지 않게 한다
    const workbook = isCsv
        ? XLSX.read(decodeCsv(buffer), { type: 'string', raw: true })
        : XLSX.read(buffer, { type: 'buffer' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    return XLSX.utils.sheet_to_json<ImportRow>(sheet, { defval: '' });
}

export function cellText(value: unknown): string {
    return value === null || value === undefined ? '' : String(value).trim();
}

const pad = (n: number) => String(n).padStart(2, '0');

// 날짜 셀 → YYYY-MM-DD. 엑셀 날짜(숫자)와 2027-3-21, 2027/3/21, 2027. 3. 21. 표기를 지원하며, 잘못된 날짜는 null
export function parseImportDate(value: unknown): string | null {
    let year: number, month: number, day: number;

    if (typeof value === 'number') {
        const parsed = XLSX.SSF.parse_date_code(value);
        if (!parsed) return null;
        ({ y: year, m: month, d: day } = parsed);
    } else {
        const match = cellText(value).match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/);
        if (!match) return null;
        [year, month, day] = match.slice(1).map(Number);
    }

    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 2000 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return `${year}-${pad(month)}-${pad(day)}`;
}

// 시간 셀 → HH:MM. 엑셀 시간(하루 기준 소수)과 H:MM, HH:MM:SS 표기를 지원하며, 잘못된 시간은 null
export function parseImportTime(value: unknown): string | null {
    if (typeof value === 'number') {
        if (value < 0 || value >= 1) return null;
        const minutes = Math.round(value * 24 * 60) % (24 * 60);
        return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    }
    const match = cellText(value).match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
    return `${pad(Number(match[1]))}:${match[2]}`;
}

/**
 * 期間（今日 / 1週間以内 / 全期間）× 習得状況（未習得 / 習得済み）フィルタ
 *
 * 【期間の定義（日本時間 0:00 基準）】
 * - 今日: registered_at === 本日
 * - 1週間以内: 本日 - 6日 <= registered_at <= 本日（当日含む計7日間）
 * - 全期間: すべて
 *
 * 【習得状況】
 * - すべて手動仕分けのみで変更（自動降格なし）
 */

function getJstDateString(offsetDays = 0) {
  const now = new Date();
  const jstMs = now.getTime() + 9 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  const d = new Date(jstMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDateBoundaries() {
  return {
    today: getJstDateString(0),
    sixDaysAgo: getJstDateString(-6)
  };
}

/**
 * 登録順で100語ブロックに分割するための安定ソート
 */
export function sortByRegistrationOrder(words) {
  return words
    .filter((w) => !w.is_deleted)
    .slice()
    .sort((a, b) => {
      const da = String(a.registered_at || '');
      const db = String(b.registered_at || '');
      if (da !== db) return da < db ? -1 : 1;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
}

/**
 * 全期間・ブロック指定のみで抽出した単語一覧（習得状況フィルタ前）
 */
export function getBlockScopedWords(words, selectedBlocks) {
  const ordered = sortByRegistrationOrder(words);
  if (!selectedBlocks || selectedBlocks.size === 0) return ordered;
  return ordered.filter((_, idx) => selectedBlocks.has(Math.floor(idx / 100)));
}

/**
 * @param {Array} words
 * @param {{ range: 'today'|'week'|'all', includeUnmastered: boolean, includeMastered: boolean, selectedBlocks?: Set<number> }} filter
 */
export function filterWords(words, filter) {
  const { today, sixDaysAgo } = getDateBoundaries();

  const baseList =
    filter.range === 'all'
      ? getBlockScopedWords(words, filter.selectedBlocks)
      : words.filter((w) => !w.is_deleted);

  return baseList.filter((w) => {
    if (w.is_deleted) return false;

    // 1. 期間フィルタ
    const reg = String(w.registered_at || '').slice(0, 10);
    if (filter.range === 'today') {
      if (reg !== today) return false;
    } else if (filter.range === 'week') {
      if (reg < sixDaysAgo || reg > today) return false;
    }

    // 2. 習得状況フィルタ
    const isMastered = w.status === 'mastered';
    if (isMastered && !filter.includeMastered) return false;
    if (!isMastered && !filter.includeUnmastered) return false;

    return true;
  });
}

export function getFilterLabel(filter) {
  const rangeMap = {
    today: '今日',
    week: '1週間以内',
    all: '全期間'
  };
  const rangeText = rangeMap[filter.range] || '全期間';

  let statusText = '対象なし';
  if (filter.includeUnmastered && filter.includeMastered) {
    statusText = 'すべて';
  } else if (filter.includeUnmastered) {
    statusText = '未習得';
  } else if (filter.includeMastered) {
    statusText = '習得済み';
  }

  return `${rangeText} ・ ${statusText}`;
}

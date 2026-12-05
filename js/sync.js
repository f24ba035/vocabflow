/**
 * GAS 差分同期エンジン（sync_push / sync_pull）
 */

import {
  getMeta,
  setMeta,
  clearAllWords,
  putWords,
  getDirtyWords,
  clearDirtyIds
} from './db.js';

export async function getConnectionConfig() {
  const gasUrl = (await getMeta('gas_url')) || '';
  const apiToken = (await getMeta('api_token')) || '';
  return { gasUrl, apiToken };
}

export async function saveConnectionConfig(gasUrl, apiToken) {
  await setMeta('gas_url', gasUrl.trim());
  await setMeta('api_token', apiToken.trim());
}

/**
 * 未送信の学習結果をGASへバッチ送信
 */
export async function pushDirtyUpdates() {
  if (!navigator.onLine) return { pushed: 0, offline: true };
  const { gasUrl, apiToken } = await getConnectionConfig();
  if (!gasUrl || !apiToken) return { pushed: 0, unconfigured: true };

  const dirtyWords = await getDirtyWords();
  if (dirtyWords.length === 0) return { pushed: 0 };

  const updates = dirtyWords.map((w) => ({
    id: w.id,
    status: w.status,
    review_count: w.review_count,
    last_reviewed_at: w.last_reviewed_at,
    updated_at: w.updated_at,
    is_deleted: Boolean(w.is_deleted)
  }));

  const res = await fetch(gasUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'sync_push',
      token: apiToken,
      updates
    })
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'sync_push failed');

  await clearDirtyIds(dirtyWords.map((w) => w.id));
  if (data.server_time) {
    await setMeta('last_sync_at', data.server_time);
  }
  return { pushed: data.updated || dirtyWords.length };
}

/**
 * GASから前回同期以降の差分のみ取得してIndexedDBへマージ
 */
export async function pullDiffUpdates(forceFull = false) {
  if (!navigator.onLine) return { pulled: 0, offline: true };
  const { gasUrl, apiToken } = await getConnectionConfig();
  if (!gasUrl || !apiToken) return { pulled: 0, unconfigured: true };

  const since = forceFull ? '' : ((await getMeta('last_sync_at')) || '');
  const url = `${gasUrl}?action=sync_pull&token=${encodeURIComponent(apiToken)}&since=${encodeURIComponent(since)}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'sync_pull failed');

  if (forceFull) {
    await clearAllWords();
  }
  if (Array.isArray(data.items) && data.items.length > 0) {
    await putWords(data.items);
  }
  if (data.server_time) {
    await setMeta('last_sync_at', data.server_time);
  }

  return { pulled: data.count || 0 };
}

/**
 * 双方向差分同期（Pull -> Push）
 * 先にPullで他端末の更新を取り込み、続いてPushしてlast_sync_atを進めることで
 * 自分の学習結果が次回Pull時に重複カウントされるのを防ぐ
 */
export async function syncAll(forceFull = false) {
  const pullRes = await pullDiffUpdates(forceFull);
  if (pullRes.offline || pullRes.unconfigured) return pullRes;
  const pushRes = await pushDirtyUpdates();
  return {
    pushed: pushRes.pushed || 0,
    pulled: pullRes.pulled || 0
  };
}

import { getAllWords, updateWordLocal } from './db.js';
import { filterWords, getBlockScopedWords } from './filter.js';
import {
  speakEnglish,
  getAvailableEnglishVoices,
  getSelectedVoiceUri,
  setSelectedVoiceUri,
  onVoicesReady
} from './audio.js';
import { syncAll, pushDirtyUpdates, getConnectionConfig, saveConnectionConfig } from './sync.js';

// Service Worker 登録
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// 状態管理
let allWords = [];
let sessionPool = [];    // 1周分のシャッフル済み全単語
let sessionCursor = 0;   // sessionPool 内の現在位置
let studyQueue = [];     // 現在のセット（例: 10問）
let setResults = [];     // 現在のセットの仕分け結果（出題順）
let currentIndex = 0;
const SPEECH_RATES = [0.5, 0.8, 1.0, 1.2];
let isRevealed = false;
let speechRate = (() => {
  const saved = Number(localStorage.getItem('vocabflow_speech_rate'));
  return SPEECH_RATES.includes(saved) ? saved : 1.0;
})();
let autoSpeak = localStorage.getItem('vocabflow_auto_speak') === 'true';
let questionLimit = (() => {
  const saved = Number(localStorage.getItem('vocabflow_question_limit'));
  return saved > 0 ? saved : 0;
})();

const filterState = {
  range: 'week',
  includeUnmastered: true,
  includeMastered: false,
  selectedBlocks: new Set()
};

// DOM要素
const menuBtn = document.getElementById('menuBtn');
const dropdownMenu = document.getElementById('dropdownMenu');
const chkUnmastered = document.getElementById('chkUnmastered');
const chkMastered = document.getElementById('chkMastered');
const rangeRadios = document.querySelectorAll('input[name="rangeFilter"]');
const limitMinusBtn = document.getElementById('limitMinusBtn');
const limitPlusBtn = document.getElementById('limitPlusBtn');
const limitValueText = document.getElementById('limitValueText');
const blockSection = document.getElementById('blockSection');
const blockStatsText = document.getElementById('blockStatsText');
const blockGrid = document.getElementById('blockGrid');
const syncBadge = document.getElementById('syncBadge');
const syncBtn = document.getElementById('syncBtn');

const startView = document.getElementById('startView');
const studyView = document.getElementById('studyView');
const completeView = document.getElementById('completeView');

const targetCountEl = document.getElementById('targetCount');
const startStudyBtn = document.getElementById('startStudyBtn');
const wordListCount = document.getElementById('wordListCount');
const wordListContainer = document.getElementById('wordListContainer');

const backToStartBtn = document.getElementById('backToStartBtn');
const progressText = document.getElementById('progressText');
const autoSpeakBtn = document.getElementById('autoSpeakBtn');
const rateToggleBtn = document.getElementById('rateToggleBtn');
const flashcard = document.getElementById('flashcard');
const cardWord = document.getElementById('cardWord');
const revealBtn = document.getElementById('revealBtn');
const speakBtn = document.getElementById('speakBtn');
const meaningArea = document.getElementById('meaningArea');
const cardMeaning = document.getElementById('cardMeaning');
const btnUnknown = document.getElementById('btnUnknown');
const btnKnown = document.getElementById('btnKnown');

const nextSetBtn = document.getElementById('nextSetBtn');
const finishHomeBtn = document.getElementById('finishHomeBtn');
const resultListContainer = document.getElementById('resultListContainer');

const settingsModal = document.getElementById('settingsModal');
const settingsHomePane = document.getElementById('settingsHomePane');
const settingsVoicePane = document.getElementById('settingsVoicePane');
const settingsGasPane = document.getElementById('settingsGasPane');
const openSettingsBtn = document.getElementById('openSettingsBtn');
const openVoiceSettingsBtn = document.getElementById('openVoiceSettingsBtn');
const openGasSettingsBtn = document.getElementById('openGasSettingsBtn');
const backSettingsHomeVoiceBtn = document.getElementById('backSettingsHomeVoiceBtn');
const backSettingsHomeBtn = document.getElementById('backSettingsHomeBtn');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const closeSettingsVoiceBtn = document.getElementById('closeSettingsVoiceBtn');
const closeSettingsGasBtn = document.getElementById('closeSettingsGasBtn');
const inputGasUrl = document.getElementById('inputGasUrl');
const inputApiToken = document.getElementById('inputApiToken');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const forceFullSyncBtn = document.getElementById('forceFullSyncBtn');
const voiceSelect = document.getElementById('voiceSelect');
const testVoiceBtn = document.getElementById('testVoiceBtn');

function switchView(viewEl) {
  [startView, studyView, completeView].forEach((v) => v.classList.remove('active'));
  viewEl.classList.add('active');
}

function setSyncStatus(text) {
  syncBadge.textContent = text;
}

function renderBlockSelector() {
  const isAllRange = filterState.range === 'all';
  blockSection.classList.toggle('disabled', !isAllRange);

  const totalActive = allWords.length;
  const blockCount = Math.max(1, Math.ceil(totalActive / 100));

  // 存在しなくなったブロック選択をクリーンアップ
  for (const b of Array.from(filterState.selectedBlocks)) {
    if (b >= blockCount) filterState.selectedBlocks.delete(b);
  }

  // 選択範囲の対象数（習得状況フィルタ反映） / 選択範囲の総数（未選択時は 0 / 0）
  const scoped = getBlockScopedWords(allWords, filterState.selectedBlocks);
  const matchedCount = scoped.filter((w) => {
    const isMastered = w.status === 'mastered';
    return isMastered ? filterState.includeMastered : filterState.includeUnmastered;
  }).length;
  blockStatsText.textContent = `${matchedCount} / ${scoped.length}`;

  blockGrid.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (let i = 0; i < blockCount; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `block-btn${filterState.selectedBlocks.has(i) ? ' active' : ''}`;
    btn.textContent = String((i + 1) * 100);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (filterState.selectedBlocks.has(i)) {
        filterState.selectedBlocks.delete(i);
      } else {
        filterState.selectedBlocks.add(i);
      }
      renderStartScreen();
    });
    frag.appendChild(btn);
  }
  blockGrid.appendChild(frag);
}

function renderStartScreen() {
  renderBlockSelector();
  const filtered = filterWords(allWords, filterState);
  targetCountEl.textContent = String(filtered.length);
  startStudyBtn.disabled = filtered.length === 0;

  // 対象単語の一覧描画
  wordListCount.textContent = `${filtered.length}件`;
  wordListContainer.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'word-list-empty';
    empty.textContent = 'この条件に該当する単語はありません';
    wordListContainer.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of filtered) {
    const row = document.createElement('div');
    row.className = 'word-row';

    const main = document.createElement('div');
    main.className = 'word-row-main';

    const en = document.createElement('div');
    en.className = 'word-row-en';
    en.textContent = item.word;

    main.appendChild(en);

    const actions = document.createElement('div');
    actions.className = 'word-row-actions';

    const isMastered = item.status === 'mastered';

    const unmasteredIcon = document.createElement('span');
    unmasteredIcon.className = `word-status-icon unmastered${!isMastered ? ' lit' : ''}`;
    unmasteredIcon.textContent = '!';
    unmasteredIcon.setAttribute('aria-label', '未習得');

    const masteredIcon = document.createElement('span');
    masteredIcon.className = `word-status-icon mastered${isMastered ? ' lit' : ''}`;
    masteredIcon.textContent = '✓';
    masteredIcon.setAttribute('aria-label', '習得済み');

    const playBtn = document.createElement('button');
    playBtn.className = 'word-row-play';
    playBtn.type = 'button';
    playBtn.setAttribute('aria-label', `${item.word} を発音`);
    playBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4" /></svg>';
    playBtn.addEventListener('click', () => speakEnglish(item.word, speechRate));

    actions.appendChild(unmasteredIcon);
    actions.appendChild(masteredIcon);
    actions.appendChild(playBtn);

    row.appendChild(main);
    row.appendChild(actions);
    frag.appendChild(row);
  }
  wordListContainer.appendChild(frag);
}

async function refreshFromLocal() {
  allWords = await getAllWords();
  renderStartScreen();
}

async function runSync(forceFull = false) {
  setSyncStatus('同期中...');
  try {
    const res = await syncAll(forceFull);
    if (res.unconfigured) {
      setSyncStatus('未設定');
      return;
    }
    if (res.offline) {
      setSyncStatus('オフライン');
      return;
    }
    await refreshFromLocal();
    setSyncStatus(res.pulled > 0 ? `+${res.pulled}件同期` : '最新');
  } catch (err) {
    console.error(err);
    setSyncStatus('同期エラー');
  }
}

// ハンバーガーメニュー制御
menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const isHidden = dropdownMenu.classList.toggle('hidden');
  menuBtn.setAttribute('aria-expanded', String(!isHidden));
});

document.addEventListener('click', (e) => {
  if (!dropdownMenu.contains(e.target) && !menuBtn.contains(e.target)) {
    dropdownMenu.classList.add('hidden');
    menuBtn.setAttribute('aria-expanded', 'false');
  }
});

// フィルタ変更
chkUnmastered.addEventListener('change', () => {
  filterState.includeUnmastered = chkUnmastered.checked;
  renderStartScreen();
});

chkMastered.addEventListener('change', () => {
  filterState.includeMastered = chkMastered.checked;
  renderStartScreen();
});

rangeRadios.forEach((radio) => {
  radio.addEventListener('change', () => {
    if (radio.checked) {
      filterState.range = radio.value;
      renderStartScreen();
    }
  });
});

function updateLimitUI() {
  limitValueText.textContent = questionLimit > 0 ? `${questionLimit}問` : '全問';
  limitMinusBtn.disabled = questionLimit === 0;
}
updateLimitUI();

function saveQuestionLimit(val) {
  questionLimit = val;
  if (val > 0) {
    localStorage.setItem('vocabflow_question_limit', String(val));
  } else {
    localStorage.removeItem('vocabflow_question_limit');
  }
  updateLimitUI();
  renderStartScreen();
}

limitPlusBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (questionLimit === 0) {
    saveQuestionLimit(5);
  } else if (questionLimit === 5) {
    saveQuestionLimit(10);
  } else {
    saveQuestionLimit(questionLimit + 10);
  }
});

limitMinusBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (questionLimit <= 5) {
    saveQuestionLimit(0);
  } else if (questionLimit === 10) {
    saveQuestionLimit(5);
  } else {
    saveQuestionLimit(questionLimit - 10);
  }
});

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function startNextSet() {
  const step = questionLimit > 0 ? questionLimit : sessionPool.length;
  studyQueue = sessionPool.slice(sessionCursor, sessionCursor + step);
  sessionCursor += studyQueue.length;
  setResults = [];
  currentIndex = 0;
  switchView(studyView);
  renderCurrentCard();
}

// 学習開始（対象全単語をシャッフルして1周分のプールを作成）
startStudyBtn.addEventListener('click', () => {
  sessionPool = shuffleArray(filterWords(allWords, filterState));
  if (sessionPool.length === 0) return;
  sessionCursor = 0;
  dropdownMenu.classList.add('hidden');
  startNextSet();
});

function renderCurrentCard() {
  const item = studyQueue[currentIndex];
  if (!item) {
    finishSession();
    return;
  }

  isRevealed = false;
  flashcard.style.transform = '';
  flashcard.style.opacity = '1';

  progressText.textContent = `${currentIndex + 1} / ${studyQueue.length}`;

  cardWord.textContent = item.word;
  cardMeaning.textContent = item.meaning;

  meaningArea.classList.add('is-hidden');

  if (autoSpeak) {
    speakEnglish(item.word, speechRate);
  }
}

function updateAutoSpeakUI() {
  autoSpeakBtn.textContent = autoSpeak ? '自動音声 ON' : '自動音声 OFF';
}
updateAutoSpeakUI();

function updateRateUI() {
  rateToggleBtn.textContent = `${speechRate.toFixed(1)}x`;
}
updateRateUI();

autoSpeakBtn.addEventListener('click', () => {
  autoSpeak = !autoSpeak;
  localStorage.setItem('vocabflow_auto_speak', String(autoSpeak));
  updateAutoSpeakUI();
  if (autoSpeak && studyQueue[currentIndex]) {
    speakEnglish(studyQueue[currentIndex].word, speechRate);
  }
});

revealBtn.addEventListener('click', () => {
  revealMeaning();
});

function revealMeaning() {
  if (isRevealed) return;
  isRevealed = true;
  meaningArea.classList.remove('is-hidden');
}

flashcard.addEventListener('click', () => {
  revealMeaning();
});

speakBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const item = studyQueue[currentIndex];
  if (item) speakEnglish(item.word, speechRate);
});

rateToggleBtn.addEventListener('click', () => {
  const idx = SPEECH_RATES.indexOf(speechRate);
  speechRate = SPEECH_RATES[(idx + 1) % SPEECH_RATES.length];
  localStorage.setItem('vocabflow_speech_rate', String(speechRate));
  updateRateUI();
});

async function judgeCurrent(isKnown) {
  const item = studyQueue[currentIndex];
  if (!item) return;

  const nowIso = new Date().toISOString();
  const updated = {
    ...item,
    status: isKnown ? 'mastered' : 'unmastered',
    review_count: (Number(item.review_count) || 0) + 1,
    last_reviewed_at: nowIso,
    updated_at: nowIso
  };

  await updateWordLocal(updated);
  setResults.push({ word: updated.word, meaning: updated.meaning, isKnown });
  currentIndex++;
  renderCurrentCard();
}

btnKnown.addEventListener('click', () => judgeCurrent(true));
btnUnknown.addEventListener('click', () => judgeCurrent(false));

// タッチスワイプ仕分け
let touchStartX = 0;
let touchDeltaX = 0;
const leftHint = flashcard.querySelector('.swipe-left');
const rightHint = flashcard.querySelector('.swipe-right');

flashcard.addEventListener('touchstart', (e) => {
  touchStartX = e.touches[0].clientX;
  touchDeltaX = 0;
  flashcard.classList.add('dragging');
}, { passive: true });

flashcard.addEventListener('touchmove', (e) => {
  touchDeltaX = e.touches[0].clientX - touchStartX;
  if (Math.abs(touchDeltaX) < 10) return;
  flashcard.style.transform = `translateX(${touchDeltaX}px) rotate(${touchDeltaX * 0.04}deg)`;
  rightHint.style.opacity = touchDeltaX > 20 ? Math.min(1, touchDeltaX / 90) : 0;
  leftHint.style.opacity = touchDeltaX < -20 ? Math.min(1, -touchDeltaX / 90) : 0;
}, { passive: true });

flashcard.addEventListener('touchend', () => {
  flashcard.classList.remove('dragging');
  leftHint.style.opacity = 0;
  rightHint.style.opacity = 0;

  if (touchDeltaX > 90) {
    judgeCurrent(true);
  } else if (touchDeltaX < -90) {
    judgeCurrent(false);
  } else {
    flashcard.style.transform = '';
  }
  touchDeltaX = 0;
});

async function finishSession() {
  const remaining = sessionPool.length - sessionCursor;
  if (remaining > 0) {
    nextSetBtn.classList.remove('hidden');
  } else {
    nextSetBtn.classList.add('hidden');
  }

  // 出題順に結果一覧を描画（単語 + 訳 + 赤! / 緑✓）
  resultListContainer.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const res of setResults) {
    const row = document.createElement('div');
    row.className = 'word-row';

    const main = document.createElement('div');
    main.className = 'word-row-main';

    const en = document.createElement('div');
    en.className = 'word-row-en';
    en.textContent = res.word;

    const ja = document.createElement('div');
    ja.className = 'word-row-ja';
    ja.textContent = res.meaning;

    main.appendChild(en);
    main.appendChild(ja);

    const actions = document.createElement('div');
    actions.className = 'word-row-actions';

    const icon = document.createElement('span');
    icon.className = `word-status-icon ${res.isKnown ? 'mastered lit' : 'unmastered lit'}`;
    icon.textContent = res.isKnown ? '✓' : '!';
    icon.setAttribute('aria-label', res.isKnown ? '習得済み' : '未習得');

    actions.appendChild(icon);
    row.appendChild(main);
    row.appendChild(actions);
    frag.appendChild(row);
  }
  resultListContainer.appendChild(frag);

  switchView(completeView);
  await refreshFromLocal();
  // バックグラウンドで学習結果をバッチ送信
  pushDirtyUpdates()
    .then((r) => {
      if (r.pushed > 0) setSyncStatus('同期完了');
    })
    .catch(() => setSyncStatus('未送信あり'));
}

nextSetBtn.addEventListener('click', () => {
  if (sessionCursor < sessionPool.length) {
    startNextSet();
  }
});

backToStartBtn.addEventListener('click', async () => {
  await refreshFromLocal();
  switchView(startView);
  pushDirtyUpdates().catch(() => {});
});

finishHomeBtn.addEventListener('click', async () => {
  await refreshFromLocal();
  switchView(startView);
});

syncBtn.addEventListener('click', () => runSync(false));

// 音声選択プルダウンの構築
function renderVoiceOptions() {
  if (!voiceSelect) return;
  const current = getSelectedVoiceUri();
  const voices = getAvailableEnglishVoices();

  voiceSelect.innerHTML = '';

  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = '自動（Samantha Enhanced 優先）';
  voiceSelect.appendChild(autoOpt);

  const defaultOpt = document.createElement('option');
  defaultOpt.value = 'default';
  defaultOpt.textContent = 'OSデフォルト';
  voiceSelect.appendChild(defaultOpt);

  for (const v of voices) {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    voiceSelect.appendChild(opt);
  }

  voiceSelect.value = current;
  if (voiceSelect.value !== current) {
    voiceSelect.value = 'auto';
  }
}

onVoicesReady(renderVoiceOptions);

if (voiceSelect) {
  voiceSelect.addEventListener('change', () => {
    setSelectedVoiceUri(voiceSelect.value);
  });
}

if (testVoiceBtn) {
  testVoiceBtn.addEventListener('click', () => {
    speakEnglish('Hello, this is a voice test.', speechRate);
  });
}

// 詳細設定モーダル（包括メニュー ⇔ 音声選択 / GAS接続設定）
function showSettingsHome() {
  settingsHomePane.classList.remove('hidden');
  settingsVoicePane.classList.add('hidden');
  settingsGasPane.classList.add('hidden');
}

function closeSettingsModal() {
  settingsModal.classList.add('hidden');
}

openSettingsBtn.addEventListener('click', () => {
  dropdownMenu.classList.add('hidden');
  showSettingsHome();
  settingsModal.classList.remove('hidden');
});

openVoiceSettingsBtn.addEventListener('click', () => {
  renderVoiceOptions();
  settingsHomePane.classList.add('hidden');
  settingsGasPane.classList.add('hidden');
  settingsVoicePane.classList.remove('hidden');
});

openGasSettingsBtn.addEventListener('click', async () => {
  const { gasUrl, apiToken } = await getConnectionConfig();
  inputGasUrl.value = gasUrl;
  inputApiToken.value = apiToken;
  settingsHomePane.classList.add('hidden');
  settingsVoicePane.classList.add('hidden');
  settingsGasPane.classList.remove('hidden');
});

backSettingsHomeVoiceBtn.addEventListener('click', showSettingsHome);
backSettingsHomeBtn.addEventListener('click', showSettingsHome);
closeSettingsBtn.addEventListener('click', closeSettingsModal);
closeSettingsVoiceBtn.addEventListener('click', closeSettingsModal);
closeSettingsGasBtn.addEventListener('click', closeSettingsModal);

saveSettingsBtn.addEventListener('click', async () => {
  await saveConnectionConfig(inputGasUrl.value, inputApiToken.value);
  setSyncStatus('保存済');
  showSettingsHome();
});

forceFullSyncBtn.addEventListener('click', async () => {
  closeSettingsModal();
  await runSync(true);
});

// オンライン復帰時に自動同期
window.addEventListener('online', () => runSync(false));

// 起動処理：ローカルから即座に描画 -> 裏で差分同期
(async () => {
  await refreshFromLocal();
  const { gasUrl, apiToken } = await getConnectionConfig();
  if (!gasUrl || !apiToken) {
    setSyncStatus('未設定');
  } else {
    runSync(false);
  }
})();

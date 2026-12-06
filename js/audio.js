/**
 * ブラウザ標準TTS（Web Speech API）による音声再生モジュール
 * - 初期状態は OS デフォルト（utter.voice 未指定）
 * - 詳細設定から取得できた英語ボイスを選択可能
 * - SpeechSynthesisVoice オブジェクトをキャッシュせず毎回 getVoices() から引き直す
 */

const VOICE_STORAGE_KEY = 'vocabflow_voice_uri';
let currentUtterance = null;
let speakTimerId = null;

export function getSelectedVoiceUri() {
  const saved = localStorage.getItem(VOICE_STORAGE_KEY);
  if (!saved || saved === 'auto') return 'default';
  return saved;
}

export function setSelectedVoiceUri(uri) {
  localStorage.setItem(VOICE_STORAGE_KEY, uri || 'default');
}

export function getAvailableEnglishVoices() {
  if (!('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  return voices
    .filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'))
    .sort((a, b) => {
      const aUs = a.lang === 'en-US' || a.lang === 'en_US' ? 0 : 1;
      const bUs = b.lang === 'en-US' || b.lang === 'en_US' ? 0 : 1;
      return aUs - bUs || (a.name || '').localeCompare(b.name || '');
    });
}

function resolveVoice() {
  if (!('speechSynthesis' in window)) return null;
  const selectedUri = getSelectedVoiceUri();
  if (!selectedUri || selectedUri === 'default') {
    return null;
  }

  const voices = window.speechSynthesis.getVoices() || [];
  return (
    voices.find((v) => v.voiceURI === selectedUri) ||
    voices.find((v) => v.name === selectedUri) ||
    null
  );
}

export function onVoicesReady(callback) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.addEventListener('voiceschanged', callback);
}

export function speakEnglish(text, rate = 1.0) {
  if (!('speechSynthesis' in window) || !text) return;

  if (speakTimerId) {
    clearTimeout(speakTimerId);
    speakTimerId = null;
  }

  const synth = window.speechSynthesis;
  const needsCancel = synth.speaking || synth.pending;

  const doSpeak = () => {
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = rate;

    const voice = resolveVoice();
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    } else {
      utter.lang = 'en-US';
    }

    currentUtterance = utter;
    utter.onend = () => {
      if (currentUtterance === utter) currentUtterance = null;
    };
    utter.onerror = () => {
      if (currentUtterance === utter) currentUtterance = null;
    };

    if (synth.paused) {
      synth.resume();
    }
    synth.speak(utter);
  };

  if (needsCancel) {
    synth.cancel();
    speakTimerId = setTimeout(() => {
      speakTimerId = null;
      doSpeak();
    }, 60);
  } else {
    doSpeak();
  }
}

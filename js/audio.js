/**
 * ブラウザ標準TTS（Web Speech API）による音声再生モジュール
 * - 音声は OS デフォルト（utter.voice 未指定・en-US）を使用
 * - 発話中のみ cancel() 後に短い待機を挟み、GC 防止のため utterance を保持
 */

let currentUtterance = null;
let speakTimerId = null;

function sanitizeForSpeech(text) {
  return String(text || '')
    .replace(/[～〜~…]+/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speakEnglish(text, rate = 1.0) {
  const cleanText = sanitizeForSpeech(text);
  if (!('speechSynthesis' in window) || !cleanText) return;

  if (speakTimerId) {
    clearTimeout(speakTimerId);
    speakTimerId = null;
  }

  const synth = window.speechSynthesis;
  const needsCancel = synth.speaking || synth.pending;

  const doSpeak = () => {
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = 'en-US';
    utter.rate = rate;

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

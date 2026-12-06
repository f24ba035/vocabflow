/**
 * ブラウザ標準TTS（Web Speech API）による音声再生モジュール
 * iOS Safari 向け対策:
 * - SpeechSynthesisVoice オブジェクトをキャッシュせず毎回 getVoices() から引き直す
 *   （2単語目以降にデフォルト音声へ戻る iOS Safari のバグ対策）
 * - Samantha (Enhanced) を最優先で自動選択
 * - utter.voice 指定時は utter.lang を voice.lang に揃えて競合を防止
 * - 発話中のみ cancel() 後に短い待機を挟み、GC 防止のため utterance を保持
 */

let currentUtterance = null;
let speakTimerId = null;

function resolveVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  const enUsVoices = voices.filter((v) => v.lang === 'en-US' || v.lang === 'en_US');
  const isSamanthaEnhanced = (v) => {
    const name = (v.name || '').toLowerCase();
    const uri = (v.voiceURI || '').toLowerCase();
    return (
      name.includes('samantha') &&
      (name.includes('enhanced') || uri.includes('enhanced') || name.includes('premium') || uri.includes('premium'))
    );
  };

  return (
    enUsVoices.find(isSamanthaEnhanced) ||
    voices.find(isSamanthaEnhanced) ||
    enUsVoices.find((v) => /samantha/i.test(v.name || '')) ||
    enUsVoices.find((v) => /enhanced|premium/i.test(`${v.name} ${v.voiceURI}`)) ||
    enUsVoices[0] ||
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) ||
    null
  );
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

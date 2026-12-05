/**
 * ブラウザ標準TTS（Web Speech API）一本による音声再生モジュール
 * iOS Safari 向け対策:
 * - 再生前に speechSynthesis.cancel() でキュー詰まり防止
 * - lang = 'en-US' 明示 & 高品質な英語ボイスを自動選択
 */

let cachedVoice = null;

function pickBestEnglishVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  // Zoe（プレミアム）を最優先し、次にその他プレミアム/拡張、標準 en-US の順で選択
  const enUsVoices = voices.filter((v) => v.lang === 'en-US' || v.lang === 'en_US');
  const preferred =
    enUsVoices.find((v) => /zoe/i.test(v.name) && /premium/i.test(v.name)) ||
    enUsVoices.find((v) => /zoe/i.test(v.name)) ||
    enUsVoices.find((v) => /premium/i.test(v.name)) ||
    enUsVoices.find((v) => /enhanced/i.test(v.name)) ||
    enUsVoices[0] ||
    voices.find((v) => v.lang.startsWith('en'));

  cachedVoice = preferred || null;
  return cachedVoice;
}

if ('speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    pickBestEnglishVoice();
  };
}

export function getVoiceDebugInfo() {
  if (!('speechSynthesis' in window)) return { selected: '非対応', enUs: [] };
  const voices = window.speechSynthesis.getVoices() || [];
  const selected = cachedVoice || pickBestEnglishVoice();
  const enUs = voices
    .filter((v) => v.lang === 'en-US' || v.lang === 'en_US')
    .map((v) => `${v.name} (${v.lang})`);
  return {
    selected: selected ? `${selected.name} (${selected.lang})` : 'なし',
    enUs
  };
}

export function speakEnglish(text, rate = 1.0) {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'en-US';
  utter.rate = rate;

  const voice = cachedVoice || pickBestEnglishVoice();
  if (voice) {
    utter.voice = voice;
  }

  window.speechSynthesis.speak(utter);
}

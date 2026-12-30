const CHOSEONG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JAMO_RE = /[ㄱ-ㅎ]/;
const SYLLABLE_RE = /[가-힣]/;

export function charToChoseong(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return CHOSEONG[Math.floor((code - 0xac00) / 588)]!;
  }
  return ch.toLowerCase();
}

export function toChoseong(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSEONG[Math.floor((code - 0xac00) / 588)];
    } else if (code >= 0x3131 && code <= 0x314e) {
      out += text[i];
    } else if ((code >= 0x30 && code <= 0x39) || (code >= 0x61 && code <= 0x7a)) {
      out += text[i];
    } else if (code >= 0x41 && code <= 0x5a) {
      out += text[i].toLowerCase();
    }
  }
  return out;
}

export function isChoseongToken(token: string): boolean {
  return JAMO_RE.test(token) && !SYLLABLE_RE.test(token);
}

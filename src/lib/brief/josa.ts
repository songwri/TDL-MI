/** 받침에 맞는 조사: josa("소터","은","는") → "는". 영문 약어는 읽는 소리 기준(L·M·N·R 로 끝나면 받침 있음) */
export function josa(word: string, withFinal: string, without: string): string {
  const c = word.trim().at(-1) ?? "";
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? withFinal : without;
  if (/[a-z]/i.test(c)) return /[lmnr]/i.test(c) ? withFinal : without;
  if (/\d/.test(c)) return /[013678]/.test(c) ? withFinal : without;
  return without;
}

/**
 * 앱 비밀번호 잠금 (서버 전용 로직, proxy와 API에서 사용)
 *
 * - 비밀번호는 Vercel 환경 변수 APP_PASSWORD에만 있어요. 코드·저장소에는 없어요.
 * - 로그인하면 "만료 시각.서명" 형태의 입장 도장(httpOnly 쿠키)을 줘요.
 *   서명 열쇠는 비밀번호에서 만들어서, 비밀번호를 바꾸면 모든 기기가 바로 로그아웃돼요.
 * - APP_PASSWORD가 없으면 잠금이 꺼져요 (로컬 개발, 또는 각자 배포한 BYOK 사본).
 */

export const SESSION_COOKIE = "ct_session";
export const SESSION_DAYS = 30;
export const MIN_PASSWORD_LENGTH = 12;

const encoder = new TextEncoder();

export function appPassword(): string | undefined {
  const value = process.env.APP_PASSWORD;
  return value && value.length > 0 ? value : undefined;
}

export function lockEnabled(): boolean {
  return Boolean(appPassword());
}

async function hmac(keyMaterial: string, data: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(keyMaterial),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", key, encoder.encode(data));
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 길이와 상관없이 일정한 시간으로 비교 (두 값의 HMAC을 비교) */
async function safeEqual(a: string, b: string): Promise<boolean> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const [ha, hb] = await Promise.all([hmac(salt, a), hmac(salt, b)]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const signingKey = (password: string) => `commandtalk-session-v1:${password}`;

export async function checkPassword(input: string): Promise<boolean> {
  const password = appPassword();
  if (!password) return false;
  return safeEqual(input, password);
}

export async function createSession(): Promise<{ value: string; maxAge: number }> {
  const password = appPassword();
  if (!password) throw new Error("APP_PASSWORD가 설정되지 않았어요.");
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const exp = String(Date.now() + maxAge * 1000);
  const sig = toHex(await hmac(signingKey(password), exp));
  return { value: `${exp}.${sig}`, maxAge };
}

export async function verifySession(value: string | undefined): Promise<boolean> {
  const password = appPassword();
  if (!password) return true; // 잠금 꺼짐
  if (!value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  const expected = toHex(await hmac(signingKey(password), exp));
  return safeEqual(sig, expected);
}

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/** API에서 한 번 더 확인 (proxy가 빠지는 경우 대비). 통과하면 null */
export async function requireSession(request: Request): Promise<Response | null> {
  if (await verifySession(readCookie(request.headers.get("cookie"), SESSION_COOKIE))) return null;
  return Response.json(
    { error: "잠금 시간이 끝났어요. 새로고침해서 비밀번호를 다시 입력해 주세요." },
    { status: 401, headers: { "cache-control": "no-store" } },
  );
}

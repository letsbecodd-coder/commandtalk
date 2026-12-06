import { checkPassword, createSession, lockEnabled, MIN_PASSWORD_LENGTH, appPassword, SESSION_COOKIE } from "@/lib/auth";

// 서버리스라 완벽하진 않지만, 같은 인스턴스에서 연속 실패를 늦춰요
const failures = new Map<string, { count: number; until: number }>();

function clientKey(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

const json = (body: unknown, status: number, headers?: HeadersInit) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

export async function POST(request: Request) {
  if (!lockEnabled()) return json({ ok: true }, 200);
  if ((appPassword()?.length ?? 0) < MIN_PASSWORD_LENGTH) {
    return json({ error: `Vercel에 넣은 APP_PASSWORD가 너무 짧아요. ${MIN_PASSWORD_LENGTH}자 이상으로 바꿔 주세요.` }, 500);
  }

  const key = clientKey(request);
  const state = failures.get(key);
  if (state && state.until > Date.now()) {
    return json({ error: "잠시 후 다시 시도해 주세요." }, 429);
  }

  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password.slice(0, 200) : "";

  if (!(await checkPassword(password))) {
    const count = (state?.count ?? 0) + 1;
    // 5번 틀리면 1분, 그 뒤로는 틀릴 때마다 더 길게
    const until = count >= 5 ? Date.now() + Math.min(60_000 * 2 ** (count - 5), 30 * 60_000) : 0;
    failures.set(key, { count, until });
    await new Promise((r) => setTimeout(r, 800));
    return json({ error: "비밀번호가 맞지 않아요." }, 401);
  }

  failures.delete(key);
  const session = await createSession();
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return json({ ok: true }, 200, {
    "set-cookie": `${SESSION_COOKIE}=${session.value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${session.maxAge}${secure}`,
  });
}

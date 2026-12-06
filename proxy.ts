import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

/**
 * 문지기: 입장 도장(쿠키)이 없으면 화면은 /login으로, API는 401로 돌려보내요.
 * 아이콘·매니페스트·서비스 워커·빌드 파일은 잠금 화면에도 필요해서 통과시켜요.
 */
export async function proxy(request: NextRequest) {
  if (await verifySession(request.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.next();
  }
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "잠금 시간이 끝났어요. 새로고침해서 비밀번호를 다시 입력해 주세요." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  const url = new URL("/login", request.url);
  if (pathname !== "/" || search) url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icons/|login|api/auth/|manifest\.webmanifest|sw\.js|icon\.svg|apple-icon\.png).*)",
  ],
};

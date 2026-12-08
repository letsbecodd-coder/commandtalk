/** 테마 5종 (깔끔·전문가 느낌). 색 값은 app/globals.css의 [data-theme] 블록에 있어요. */
export const THEMES = [
  {
    id: "midnight",
    emoji: "🌙",
    name: "미드나잇",
    desc: "어두운 바탕에 파란 포인트",
    dark: true,
    // 미리보기 색: 배경, 카드, 포인트
    swatch: ["#111114", "#26262d", "#2f6bff"],
  },
  {
    id: "navy",
    emoji: "⚓",
    name: "네이비",
    desc: "하얀 바탕에 남색",
    dark: false,
    swatch: ["#f6f7fb", "#ffffff", "#1b2a5e"],
  },
  {
    id: "rose",
    emoji: "🌷",
    name: "로즈",
    desc: "연분홍 바탕에 장미색",
    dark: false,
    swatch: ["#fff5f6", "#ffffff", "#d6455f"],
  },
  {
    id: "sage",
    emoji: "🌿",
    name: "세이지",
    desc: "차분한 연초록",
    dark: false,
    swatch: ["#f2f4ef", "#f9faf7", "#3d6643"],
  },
  {
    id: "slate",
    emoji: "🪨",
    name: "슬레이트",
    desc: "차분한 회청색",
    dark: false,
    swatch: ["#edf1f7", "#f7f9fc", "#53709c"],
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "midnight";
export const THEME_STORAGE_KEY = "commandtalk:theme";

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

/** <html data-theme>와 브라우저 상단 바 색을 바꿔요. */
export function applyTheme(id: ThemeId) {
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.style.colorScheme = theme.dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.swatch[0]);
}

/**
 * 첫 화면이 그려지기 전에 저장된 테마를 적용하는 스크립트 (깜빡임 방지).
 * 테마 목록에서 만들어진 고정 문자열이라 사용자 입력이 들어가지 않아요.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var m=${JSON.stringify(
  Object.fromEntries(THEMES.map((t) => [t.id, [t.swatch[0], t.dark]])),
)};var t=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})||"null");if(!m[t])t=${JSON.stringify(
  DEFAULT_THEME,
)};var r=document.documentElement;r.dataset.theme=t;r.style.colorScheme=m[t][1]?"dark":"light";var e=document.querySelector('meta[name="theme-color"]');if(e)e.setAttribute("content",m[t][0]);}catch(e){}})();`;

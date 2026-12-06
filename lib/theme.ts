/** 말랑 테마 5종. 색 값은 app/globals.css의 [data-theme] 블록에 있어요. */
export const THEMES = [
  {
    id: "mochi",
    emoji: "🌙",
    name: "말랑 미드나잇",
    desc: "남색 밤하늘에 민트 한 방울",
    dark: true,
    // 미리보기 색: 배경, 말풍선, 포인트
    swatch: ["#161826", "#272b40", "#8be3c1"],
  },
  {
    id: "peach",
    emoji: "🍑",
    name: "복숭아 우유",
    desc: "따뜻한 크림에 코랄 핑크",
    dark: false,
    swatch: ["#fff3ee", "#ffe8df", "#ee6c55"],
  },
  {
    id: "lavender",
    emoji: "🫧",
    name: "라벤더 젤리",
    desc: "몽글몽글 연보라",
    dark: false,
    swatch: ["#f5f2ff", "#ebe5ff", "#8466ee"],
  },
  {
    id: "soda",
    emoji: "🥤",
    name: "민트 소다",
    desc: "톡 쏘는 청량한 민트",
    dark: false,
    swatch: ["#ecf9f5", "#d9f4ea", "#17a982"],
  },
  {
    id: "cocoa",
    emoji: "☕",
    name: "코코아 마시멜로",
    desc: "포근한 밤의 코코아",
    dark: true,
    swatch: ["#1f1917", "#362c28", "#f6b98b"],
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "mochi";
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

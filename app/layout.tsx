import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import PwaRegister from "@/components/pwa/PwaRegister";
import { DEFAULT_THEME, THEME_BOOT_SCRIPT, THEMES } from "@/lib/theme";
import "./globals.css";

// 둥글둥글한 라틴·숫자 글꼴. 한글은 Pretendard/시스템 글꼴로 이어져요.
const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CommandTalk — AI 부대 지휘 본부",
  description: "AI 부대를 톡방처럼 지휘하는 오픈소스 BYOK 지휘 본부",
  applicationName: "CommandTalk",
  appleWebApp: { capable: true, title: "CommandTalk", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: THEMES[0].swatch[0],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      data-theme={DEFAULT_THEME}
      // 저장된 테마를 아래 스크립트가 먼저 바꿔 놓기 때문에 속성 차이는 정상이에요
      suppressHydrationWarning
      className={`${nunito.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="h-full overflow-hidden font-sans">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}

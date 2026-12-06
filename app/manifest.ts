import type { MetadataRoute } from "next";
import { THEMES } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CommandTalk — 나만의 AI 회사",
    short_name: "CommandTalk",
    description: "AI 팀들과 톡방처럼 일하는 오픈소스 BYOK 회사",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: THEMES[0].swatch[0],
    theme_color: THEMES[0].swatch[0],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "프로젝트 보드", short_name: "프로젝트", url: "/?view=ops", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "기획실장", url: "/?unit=chief", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}

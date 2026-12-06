import type { MetadataRoute } from "next";
import { THEMES } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CommandTalk — AI 부대 지휘 본부",
    short_name: "CommandTalk",
    description: "AI 부대를 톡방처럼 지휘하는 오픈소스 BYOK 지휘 본부",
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
      { name: "작전 보드", short_name: "작전", url: "/?view=ops", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "참모장", url: "/?unit=chief", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}

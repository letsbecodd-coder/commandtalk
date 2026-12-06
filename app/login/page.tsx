import type { Metadata } from "next";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "잠금 해제 — CommandTalk" };

export default function LoginPage() {
  return (
    <main className="soft-bg flex h-[100dvh] items-center justify-center px-5">
      <LoginForm />
    </main>
  );
}

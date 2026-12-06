import { requireSession } from "@/lib/auth";
import { UNITS } from "@/lib/units";
import { EFFORT_BY_TIER, getModel } from "@/lib/models";
import { KEY_HEADER, LIMITS, type ChatRequest, type ChatStreamEvent } from "@/lib/chat-protocol";
import { streamAnthropic } from "@/lib/providers/anthropic";
import { streamOpenAI } from "@/lib/providers/openai";
import { streamGemini } from "@/lib/providers/gemini";
import { toSafeErrorMessage } from "@/lib/providers/errors";
import type { ProviderRequest, ProviderStream } from "@/lib/providers/types";
import type { Provider } from "@/lib/types";

// 스트리밍 응답 최대 시간 (초). Vercel Hobby 한도 안에서 설정
// 고성능 모델의 긴 답변(최대 16k 토큰)을 위해 넉넉하게 (Vercel 무료 플랜 상한 300초)
export const maxDuration = 300;

const PROVIDERS: Record<Provider, (req: ProviderRequest) => ProviderStream> = {
  anthropic: streamAnthropic,
  openai: streamOpenAI,
  gemini: streamGemini,
};

function badRequest(message: string, status = 400) {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}

function parseBody(raw: unknown): ChatRequest | string {
  if (!raw || typeof raw !== "object") return "요청 형식이 올바르지 않아요.";
  const body = raw as Partial<ChatRequest>;
  if (typeof body.unitId !== "string" || typeof body.modelId !== "string") {
    return "부대 또는 모델이 지정되지 않았어요.";
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return "보낼 메시지가 없어요.";
  }
  const messages = body.messages
    .slice(-LIMITS.historyMessages)
    .filter(
      (m): m is ChatRequest["messages"][number] =>
        !!m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0,
    )
    .map((m) => ({ role: m.role, content: m.content.slice(0, LIMITS.messageChars) }));

  // 대화는 반드시 사용자 메시지로 시작해야 해요
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return "마지막 메시지는 지휘관의 명령이어야 해요.";
  }

  return {
    unitId: body.unitId,
    modelId: body.modelId,
    messages,
    context: typeof body.context === "string" ? body.context.slice(0, LIMITS.contextChars) : undefined,
    customUnit:
      body.customUnit &&
      typeof body.customUnit.systemPrompt === "string" &&
      ["light", "standard", "heavy"].includes(body.customUnit.tier)
        ? {
            systemPrompt: body.customUnit.systemPrompt.slice(0, LIMITS.customPromptChars),
            tier: body.customUnit.tier,
          }
        : undefined,
  };
}

export async function POST(request: Request) {
  // 앱 잠금: proxy에 더해 여기서도 한 번 더 확인
  const locked = await requireSession(request);
  if (locked) return locked;

  // 키는 이 요청을 처리하는 동안에만 메모리에 있고, 저장하거나 로그로 남기지 않아요
  const apiKey = request.headers.get(KEY_HEADER)?.trim();

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("요청 형식이 올바르지 않아요.");
  }
  const body = parseBody(raw);
  if (typeof body === "string") return badRequest(body);

  // 기본 부대는 서버 설정의 프롬프트를, 참모장이 창설한 부대는 브라우저가 보낸 프롬프트를 써요
  const builtIn = UNITS.find((u) => u.id === body.unitId);
  const unit = builtIn
    ? { systemPrompt: builtIn.systemPrompt, tier: builtIn.defaultTier }
    : body.unitId.startsWith("custom-") && body.customUnit
      ? body.customUnit
      : null;
  if (!unit) return badRequest("존재하지 않는 부대예요.");
  const model = getModel(body.modelId);
  if (!model) return badRequest("지원하지 않는 모델이에요.");
  if (!apiKey) return badRequest("API 키가 없어요. 설정에서 키를 입력하세요.", 401);

  const events = PROVIDERS[model.provider]({
    apiKey,
    model: model.id,
    system: unit.systemPrompt,
    context: body.context,
    messages: body.messages,
    effort: EFFORT_BY_TIER[unit.tier],
    maxTokens: LIMITS.maxOutputTokens,
    signal: request.signal, // 브라우저가 연결을 끊으면 제공자 요청도 취소
  });

  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController, event: ChatStreamEvent) => {
    if (request.signal.aborted) return;
    controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
  };

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of events) send(controller, event);
      } catch (err) {
        if (!request.signal.aborted) {
          send(controller, { type: "error", message: toSafeErrorMessage(err) });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // 브라우저가 먼저 연결을 끊은 경우: 이미 닫힘
        }
      }
    },
    async cancel() {
      await events.return(undefined);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}

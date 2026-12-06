# 💬 CommandTalk — AI 부대 지휘 본부

AI 부대(톡방)를 카카오톡처럼 지휘하는 오픈소스 **BYOK**(Bring Your Own Key) 웹앱이에요.
목표 하나를 던지면 라우팅병이 부대를 배정하고, 부대들이 동시에 일한 뒤 참모장이 검토해서 종합 보고를 올려요.

- 🎬 숏폼 제작소 · 🌐 상황실 · 🎖️ 참모장 · 💰 재무관 · 🕵️ 정찰대 · 🛠️ 공병대 · ⚡ 라우팅병 · 😈 감시관 · 📊 분석관
- 🚩 **작전 보드**: 부대 배정 → 동시 수행 → 참모장 검토(피드백 최대 2회, 출처 없는 보고 자동 반려) → 종합 보고
- 🪖 참모장에게 부탁하면 새 부대(봇·톡방) 창설 (승인 버튼 필요)
- 🍡 말랑 테마 5종, 모바일 우선, 홈 화면에 설치 가능 (PWA)

## 🔐 키와 데이터는 어디에?

- API 키는 **내 브라우저(localStorage)에만** 저장돼요. 요청할 때만 서버를 거쳐 각 AI 제공자로 전달되고, 서버에 저장하거나 로그로 남기지 않아요.
- 대화 기록·작전 기록도 브라우저에 저장돼요. 공유 보드를 켜면 **내 Supabase**에 브라우저가 직접 저장해요.
- GitHub PR은 승인 버튼을 눌러야만 만들어져요.
- 공용 기기에서는 쓰지 마세요 (같은 브라우저의 스크립트는 localStorage를 읽을 수 있어요).

## 필요한 키 (설정 ⚙️에 입력)

| 키 | 받는 곳 | 용도 |
|---|---|---|
| Anthropic | console.anthropic.com → API Keys | Claude 모델 (기본) |
| OpenAI | platform.openai.com → API keys | GPT 모델 (선택) |
| Gemini | aistudio.google.com → Get API key | Gemini 모델 (선택) |
| Tavily | app.tavily.com | 웹 검색 (월 1,000회 무료) |
| GitHub | github.com/settings/personal-access-tokens/new | 공병대 PR (Contents·Pull requests 읽기/쓰기) |

## 로컬 실행

```bash
npm install
npm run dev
# http://localhost:3000
```

## Vercel 배포

1. 이 저장소를 GitHub에 올려요.
2. [vercel.com/new](https://vercel.com/new)에서 GitHub로 로그인 → 저장소 **Import** → **Deploy**.
   - 환경 변수는 필요 없어요 (키는 각자 브라우저에서 입력).
3. 배포된 `https://…vercel.app` 주소를 휴대폰에서 열고 **홈 화면에 추가**하면 앱처럼 써요.

> 서버 함수 시간: 채팅은 최대 300초(Vercel 무료 플랜 상한)로 설정돼 있어요.

## 공유 작전 보드 (선택, Supabase)

여러 기기에서 같은 작전 기록을 보고 싶을 때만 설정해요.

1. [supabase.com](https://supabase.com)에서 무료 프로젝트 생성
2. 앱 설정 → 작전 보드 → 공유 보드 → **보드 비밀키 새로 만들기** → **설치 SQL 복사**
3. Supabase **SQL Editor**에 붙여 넣고 Run
4. Project Settings → API Keys의 **Project URL**과 **Publishable key**를 앱 설정에 입력
5. 다른 기기에도 같은 주소·키·비밀키 입력

테이블은 외부에서 직접 접근할 수 없고, 비밀키(해시로만 저장)를 확인하는 함수로만 읽고 써요.

## 기술 스택

Next.js (App Router) · React · Tailwind CSS · TypeScript · lucide-react

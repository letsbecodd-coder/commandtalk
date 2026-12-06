import { Fragment, type ReactNode } from "react";

/**
 * 가벼운 마크다운 표시기 — AI 답변의 굵게·목록·표·제목·인용·코드·링크를 보기 좋게 그려요.
 * HTML을 직접 넣지 않고 React 요소로만 만들어서, 답변이나 검색 결과에 섞인 스크립트가 실행될 수 없어요.
 * 스트리밍 중 덜 끝난 문법(닫히지 않은 ** 등)은 그냥 글자로 보여요.
 */

function safeHref(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*|__[^_\n]+?__)|(\*[^*\s][^*\n]*?\*)|(~~[^~\n]+?~~)|(\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\))|(https?:\/\/[^\s<>()]+[^\s<>().,!?'"])/g;

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const key = `${keyBase}-${i++}`;
    const [whole, code, bold, italic, strike, link, linkUrl, bare] = m;
    if (code) {
      out.push(
        <code key={key} className="rounded-md bg-void/70 px-1 py-0.5 font-[ui-monospace,Consolas,monospace] text-[0.85em]">
          {code.slice(1, -1)}
        </code>,
      );
    } else if (bold) {
      out.push(<strong key={key} className="font-extrabold">{inline(bold.slice(2, -2), key)}</strong>);
    } else if (italic) {
      out.push(<em key={key}>{inline(italic.slice(1, -1), key)}</em>);
    } else if (strike) {
      out.push(<s key={key} className="opacity-70">{strike.slice(2, -2)}</s>);
    } else if (link && linkUrl) {
      const label = link.slice(1, link.indexOf("]("));
      const href = safeHref(linkUrl);
      out.push(
        href ? (
          <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-signal underline-offset-2 hover:underline">
            {label}
          </a>
        ) : (
          label
        ),
      );
    } else if (bare) {
      const href = safeHref(bare);
      out.push(
        href ? (
          <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="break-all text-signal underline-offset-2 hover:underline">
            {bare}
          </a>
        ) : (
          bare
        ),
      );
    } else {
      out.push(whole);
    }
    last = start + whole.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l: string) =>
  l
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

export default function Markdown({ text, className = "" }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    const key = `b${k++}`;

    // 코드 블록
    if (/^\s*```/.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      i++;
      blocks.push(
        <pre key={key} className="thin-scroll overflow-x-auto rounded-xl bg-void/70 p-3 font-[ui-monospace,Consolas,monospace] text-xs leading-relaxed">
          {body.join("\n")}
        </pre>,
      );
      continue;
    }

    // 빈 줄
    if (!line.trim()) {
      i++;
      continue;
    }

    // 제목
    const h = line.match(/^\s*(#{1,4})\s+(.*)$/);
    if (h) {
      const size = h[1].length <= 2 ? "text-base" : "text-[15px]";
      blocks.push(
        <p key={key} className={`${size} mt-1 font-extrabold`}>
          {inline(h[2].replace(/\s*#+\s*$/, ""), key)}
        </p>,
      );
      i++;
      continue;
    }

    // 구분선
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      blocks.push(<hr key={key} className="border-line" />);
      i++;
      continue;
    }

    // 표
    if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      blocks.push(
        <div key={key} className="thin-scroll overflow-x-auto rounded-xl bg-void/40">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr>
                {head.map((c, j) => (
                  <th key={j} className="border-b border-line px-2.5 py-1.5 font-bold whitespace-nowrap">
                    {inline(c, `${key}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-line/50 last:border-0">
                  {head.map((_, j) => (
                    <td key={j} className="px-2.5 py-1.5 align-top">
                      {inline(r[j] ?? "", `${key}r${ri}c${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // 인용
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push(
        <blockquote key={key} className="border-l-4 border-signal/40 pl-3 text-ink-dim">
          {body.map((b, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(b, `${key}q${j}`)}
            </Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    // 목록 (글머리표 / 번호)
    const bullet = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
    if (bullet.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items: { depth: number; text: string; num?: string }[] = [];
      while (i < lines.length && bullet.test(lines[i])) {
        const m = lines[i].match(bullet)!;
        items.push({ depth: Math.min(2, Math.floor(m[1].replace(/\t/g, "  ").length / 2)), text: m[3], num: ordered ? m[2] : undefined });
        i++;
        // 목록 항목 아래 들여쓴 이어지는 줄
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !bullet.test(lines[i])) {
          items[items.length - 1].text += "\n" + lines[i++].trim();
        }
      }
      blocks.push(
        <ul key={key} className="space-y-1">
          {items.map((it, j) => (
            <li key={j} className="flex gap-2" style={{ paddingLeft: `${it.depth * 1}rem` }}>
              <span className="shrink-0 font-bold text-signal">{it.num ?? "•"}</span>
              <span className="min-w-0 whitespace-pre-wrap">{inline(it.text, `${key}l${j}`)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // 문단 (다음 빈 줄이나 다른 블록까지)
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(```|#{1,4}\s|>)/.test(lines[i]) &&
      !bullet.test(lines[i]) &&
      !(isTableRow(lines[i]) && i + 1 < lines.length && isTableSep(lines[i + 1]))
    ) {
      para.push(lines[i++]);
    }
    if (!para.length) {
      // 어느 규칙에도 안 맞는 한 줄 (안전장치)
      para.push(lines[i++]);
    }
    blocks.push(
      <p key={key}>
        {para.map((p, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(p, `${key}p${j}`)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className={`space-y-2 break-words ${className}`}>{blocks}</div>;
}

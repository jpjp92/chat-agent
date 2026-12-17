import { escapeTableMathPipes, splitInlineDisplayMath, uprightChemFormulas, promoteTexInlineMath } from '../utils/mathNormalize';
import { gateStreamingTables } from '../utils/streamingMarkdown';
import { hasDrawableSmiles } from './pubchem';
import { normalizeCrystal } from './crystal/params';

// 답 본문을 글·카드 파트로 나눈다 — 화면(ChatMessage)과 하니스(test-message-parts)가 같은 함수를 쓰게 순수 함수로 둔다.
export type MessagePart = { type: 'text' | 'chart' | 'chemical' | 'bio' | 'constellation' | 'diagram' | 'biosim' | 'mathplot' | 'crystal' | 'drug' | 'pharmacy' | 'hospital' | 'vet' | 'law' | 'movie' | 'paper' | 'weather' | 'chart_loading'; content?: string; data?: any };

export const splitMessageParts = (content: string, isStreaming: boolean): MessagePart[] => {
  // 시각화 블록 기준으로 나누기
  const parts: MessagePart[] = [];
  const blockRegex = /```json\s*:\s*(chart|treemap|smiles|bio|constellation|diagram|biosim|mathplot|crystal|drug|pharmacy|hospital|vet|law|movie|paper|weather)\s*\n([\s\S]*?)\n```/gi;
  let lastIndex = 0;
  let match;

  while ((match = blockRegex.exec(content)) !== null) {
    const blockType = match[1].toLowerCase();

    // 블록 앞 텍스트 추가
    if (match.index > lastIndex) {
      let textPart = content.substring(lastIndex, match.index);
      // <br> 태그를 구분 기호로 — rehypeRaw 가 없어 표 셀 안의 <br> 이 글자로 보인다
      textPart = escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(textPart))).replace(/<br\s*\/?>/gi, ' · '));
      // 한글 조사 앞 `**` 보정은 remarkCjkFriendly 가 파서 단에서 한다 — 정규식으로 하면 앞 강조의 닫는
      // `**` 와 뒤 강조의 여는 `**` 를 한 쌍으로 오인해 강조가 깨진다 → DEV_260801 §3-4-1
      // 스트리밍 중 닫히지 않은 굵게 표시 닫기
      if ((textPart.match(/\*\*/g) || []).length % 2 !== 0) {
        textPart += '**';
      }
      parts.push({
        type: 'text',
        content: textPart
      });
    }

    // 시각화 블록 추가
    try {
      // 파싱 전에 흔한 AI JSON 실수 보정:
      // 1. 빈 칸 배열 [, , ,] → 빈 자리 제거
      // 2. ] 나 } 앞 끝 쉼표
      const repaired = match[2]
        .replace(/,\s*(?=[,\]\}])/g, '')   // 끝·연속 쉼표
        .replace(/\[\s*,/g, '[')            // 배열 첫 쉼표
        .replace(/,\s*\]/g, ']');           // ] 앞 끝 쉼표
      const jsonData = JSON.parse(repaired);
      if (blockType === 'chart' || blockType === 'treemap') {
        parts.push({ type: 'chart', data: jsonData });
      } else if (blockType === 'smiles') {
        // 빈 SMILES 는 그릴 게 없다 — 배지만 남은 빈 카드를 만들지 않는다(lib/pubchem.ts)
        if (hasDrawableSmiles(jsonData)) parts.push({ type: 'chemical', data: jsonData });
      } else if (blockType === 'bio') {
        parts.push({ type: 'bio', data: jsonData });
      } else if (blockType === 'constellation') {
        parts.push({ type: 'constellation', data: jsonData });
      } else if (blockType === 'diagram') {
        parts.push({ type: 'diagram', data: jsonData });
      } else if (blockType === 'biosim') {
        parts.push({ type: 'biosim', data: jsonData });
      } else if (blockType === 'mathplot') {
        parts.push({ type: 'mathplot', data: jsonData });
      } else if (blockType === 'crystal') {
        // 모르는 type·원소면 그리지 않는다 — 좌표는 코드가 계산하므로 형식이 맞아야만 카드가 된다
        const crystal = normalizeCrystal(jsonData);
        if (crystal) parts.push({ type: 'crystal', data: crystal });
      } else if (blockType === 'drug') {
        parts.push({ type: 'drug', data: jsonData });
      } else if (blockType === 'pharmacy') {
        parts.push({ type: 'pharmacy', data: jsonData });
      } else if (blockType === 'hospital') {
        parts.push({ type: 'hospital', data: jsonData });
      } else if (blockType === 'vet') {
        parts.push({ type: 'vet', data: jsonData });
      } else if (blockType === 'law') {
        parts.push({ type: 'law', data: jsonData });
      } else if (blockType === 'movie') {
        parts.push({ type: 'movie', data: jsonData });
      } else if (blockType === 'paper') {
        parts.push({ type: 'paper', data: jsonData });
      } else if (blockType === 'weather') {
        parts.push({ type: 'weather', data: jsonData });
      }
    } catch (e) {
      // 잘못된 시각화 블록은 조용히 건너뛴다 — 원문 JSON 을 채팅에 쏟지 않는다
    }

    lastIndex = blockRegex.lastIndex;
  }

  // 남은 텍스트 추가
  if (lastIndex < content.length) {
    // 스트리밍 중 작성 중인 마지막 표는 숨겨 한 번에 나타나게 한다 (PLAN §11-1)
    const remainingText = gateStreamingTables(content.substring(lastIndex), isStreaming);

    // 미완성 시각화 블록·닫히지 않은 수식 블록 확인 (스트리밍)
    const hasIncompleteViz = /```json\s*:\s*(chart|treemap|smiles|bio|constellation|diagram|biosim|mathplot|crystal|drug|pharmacy|hospital|vet|law|movie|weather)/i.test(remainingText);
    const hasUnclosedMath = (remainingText.match(/\$\$/g) || []).length % 2 !== 0;

    if (hasIncompleteViz || hasUnclosedMath) {
      let visibleText = remainingText;
      if (hasIncompleteViz) {
        visibleText = visibleText.split(/```json\s*:\s*(chart|treemap|smiles|bio|constellation|diagram|biosim|mathplot|crystal|drug|pharmacy|hospital|vet|law|movie|weather)/i)[0];
      } else if (hasUnclosedMath) {
        visibleText = visibleText.substring(0, visibleText.lastIndexOf('$$'));
      }

      if (visibleText.trim()) {
        let processedVisible = escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(visibleText)))).replace(/<br\s*\/?>/gi, ' · ');
        // (제거됨) 한글 볼드 보정 정규식 — remarkCjkFriendly 로 대체. 사유는 위 동일 지점 주석 참조.

        // 스트리밍 중 닫히지 않은 코드 블록 닫기
        const backticks = processedVisible.match(/```/g);
        if (backticks && backticks.length % 2 !== 0) {
          processedVisible += '\n```';
        }
        // 스트리밍 중 닫히지 않은 굵게 표시 닫기
        if ((processedVisible.match(/\*\*/g) || []).length % 2 !== 0) {
          processedVisible += '**';
        }

        parts.push({
          type: 'text',
          content: processedVisible
        });
      }
      // 스트리밍 중에만 로딩 플레이스홀더 표시 — 스트림 종료 후 미완성 블록은 조용히 드롭
      if (isStreaming) {
        parts.push({ type: 'chart_loading' } as any);
      }
    } else {
      let processedRemaining = escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(remainingText)))).replace(/<br\s*\/?>/gi, ' · ');
      // (제거됨) 한글 볼드 보정 정규식 — remarkCjkFriendly 로 대체. 사유는 위 동일 지점 주석 참조.

      // 스트리밍 중 닫히지 않은 코드 블록 닫기
      const backticks = processedRemaining.match(/```/g);
      if (backticks && backticks.length % 2 !== 0) {
        processedRemaining += '\n```';
      }
      // 스트리밍 중 닫히지 않은 굵게 표시 닫기
      if ((processedRemaining.match(/\*\*/g) || []).length % 2 !== 0) {
        processedRemaining += '**';
      }

      parts.push({
        type: 'text',
        content: processedRemaining
      });
    }
  }

  // 날씨 카드 바로 뒤의 글(한 줄 + 카드 뒤 답)은 카드 위에 그린다 — 모바일에서 카드가 화면을 채워 아래 글이 안 보인다.
  // 서버는 카드를 먼저 보낸다(답을 기다리면 카드가 2~3s 늦는다) → 순서는 화면에서만 바꾼다(DEV_261125 §11-8).
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i].type === 'weather' && parts[i + 1].type === 'text') {
      [parts[i], parts[i + 1]] = [parts[i + 1], parts[i]];
      i++;
    }
  }

  return parts;
};


export enum Role {
  USER = 'user',
  MODEL = 'model',
  SYSTEM = 'system'
}

export type Language = 'ko' | 'en' | 'es' | 'fr';

export interface MessageAttachment {
  data: string;
  mimeType: string;
  fileName?: string;
  fileSize?: number; // 바이트 — 대화 기록 카드 표시용
  extractedText?: string; // 클라이언트에서 추출한 텍스트 (docx, txt 등)
  pdfText?: string; // PDF 텍스트층 — 첫 턴엔 안 쓰고 후속 턴 lastActiveDoc 근거로만(lib/pdf-text.ts)
  storageUrl?: string; // 저장용 업로드 URL (현재 분석은 인라인 데이터를 그대로 씀)
}

export type SourceType = 'web' | 'video' | 'pdf' | 'image' | 'text';

export interface GroundingSource {
  title: string;
  uri: string;
  /** 본문 내 클릭 가능한 인용 번호. 검색만 했지만 인용하지 않은 출처에는 없다. */
  citationNumber?: number;
  cited?: boolean;
  /** 선택적 미리보기 메타데이터(기존 저장 대화에는 없어도 정상 동작) */
  snippet?: string;
  siteName?: string;
  publishedAt?: string;
  /** 답이 끝난 뒤 서버가 채운 실제 주소·페이지 제목(Gemini) — `uri` 는 본문 인용 링크와 짝이라 바꾸지 않는다 */
  pageUrl?: string;
  pageTitle?: string;
  /** 웹이 아니라 답에 붙은 논문 카드의 항목 — 칩·미리보기에서 구분해 보인다(저장하지 않음) */
  isPaper?: boolean;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  timestamp: number;
  attachments?: MessageAttachment[]; // 첨부 여러 개
  attachment?: MessageAttachment;
  sourceType?: SourceType;
  groundingSources?: GroundingSource[];
  /** 이번 턴 논문 목록(번호 순) — 카드보다 먼저 와 글이 나오는 동안에도 `[n]` 이 칩으로 보인다. 저장하지 않는다(카드에 있다) */
  paperRefs?: { title: string; url: string }[];
  /** 끝까지 오지 않은 답(길이 한도·연결 끊김, 저장된 대화는 중지한 답 포함) */
  isCutOff?: boolean;
  // 사용자가 응답 중지(■)로 끊은 답 — 받은 데까지만 있다
  isStopped?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  lastActiveDoc?: MessageAttachment; // 해당 세션에서 마지막으로 업로드된 문서 컨텍스트 유지용
}

export interface UserProfile {
  name: string;
  avatarUrl: string;
}

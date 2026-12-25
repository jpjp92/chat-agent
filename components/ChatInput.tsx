import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import mammoth from "mammoth";
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { MessageAttachment, Language } from '../types';
import type { ChatModelId } from '../src/lib/models';
import ModelSelect from './ModelSelect';
import { authedFetch } from '../services/geminiService';
import { extractPdfText } from '../lib/pdf-text';

interface ChatInputProps {
  onSend: (message: string, attachment?: MessageAttachment, attachments?: MessageAttachment[]) => void;
  disabled?: boolean;
  language?: Language;
  showToast: (message: string, type?: 'error' | 'success' | 'info') => void;
  editValue?: string;
  selectedModel: ChatModelId;
  onModelChange: (model: ChatModelId) => void;
  welcome?: boolean;                               // 웰컴(입력창 중앙)=드롭다운 아래로 / 그 외=위로
  prefill?: { text: string; ts: number; attach?: boolean } | null;   // 추천 칩 클릭 시 입력창 채움 (ts로 재클릭 재발화, attach면 파일 선택 창도 연다)
  isResponding?: boolean;                          // 응답 중 — 전송 자리가 중지(■) 버튼이 된다
  onStop?: () => void;
}

const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
const MAX_ATTACHMENTS = 3;

// HWP 계열 4종 — kordoc 경유로 구조 보존 마크다운(표 포함) 추출
const HWP_EXTS = ['.hwp', '.hwpx', '.hwp3', '.hwpml'];
const isHwpFile = (name: string) => HWP_EXTS.some((ext) => name.toLowerCase().endsWith(ext));
// raw ≤ 4MB는 직행 multipart(55~62% 빠름), 초과는 Storage 경유(Vercel 4.5MB 본문 한도 우회)
const INLINE_MAX = 4 * 1024 * 1024;

// HWP 계열 → /api/parse-document. 4MB 임계값 라우팅(직행 multipart / 대용량 Storage).
// 설계: docs/plans/tools/PLAN_KORDOC_INTEGRATION_260620.md §3
async function parseViaKordoc(file: File): Promise<string> {
  if (file.size <= INLINE_MAX) {
    // 직행 — multipart raw 바이너리
    const form = new FormData();
    form.append('file', file, file.name);
    const res = await authedFetch('/api/parse-document', { method: 'POST', body: form });
    if (!res.ok) throw new Error(`parse-document ${res.status}: ${(await res.json().catch(() => ({}))).error || res.statusText}`);
    return (await res.json()).markdown ?? '';
  }
  // 대용량 — create-signed-url → Storage PUT → { filePath }
  const signRes = await authedFetch('/api/create-signed-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: file.name, bucket: 'chat-docs', mimeType: file.type || 'application/octet-stream' }),
  });
  if (!signRes.ok) throw new Error(`create-signed-url ${signRes.status}`);
  const { signedUrl, filePath } = await signRes.json();
  const putRes = await fetch(signedUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
  if (!putRes.ok) throw new Error(`Storage PUT ${putRes.status}`);
  // 서명 URL PUT(위)만 평범한 fetch 다 — 서명 자체가 인증이라 Bearer 를 붙이면 충돌한다.
  const res = await authedFetch('/api/parse-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filePath }),
  });
  if (!res.ok) throw new Error(`parse-document ${res.status}: ${(await res.json().catch(() => ({}))).error || res.statusText}`);
  return (await res.json()).markdown ?? '';
}

// 이미지를 최대 1920px / JPEG 85%로 압축 — Vercel 4.5MB 페이로드 제한 대응
// GIF는 Canvas 변환 시 애니메이션 프레임 소실로 원본 유지
const compressImage = (dataUrl: string, mimeType: string): Promise<string> => {
  if (mimeType === 'image/gif') return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const MAX_DIM = 1920;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if (w > MAX_DIM || h > MAX_DIM) {
        if (w > h) { h = Math.round(h * MAX_DIM / w); w = MAX_DIM; }
        else { w = Math.round(w * MAX_DIM / h); h = MAX_DIM; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF'; // PNG 투명도 → 흰 배경 처리
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};

// 문구는 리터럴뿐이라 모듈 상수로 둔다 — 컴포넌트 안에 두면 음성 인식 이펙트의 의존성이 된다
const i18n = {
  fr: { stop: "Arrêter la réponse", placeholder: "Posez une question", sizeError: "Trop lourd (Max 100Mo)", typeError: "Fichier non supporté", dropTitle: "Déposer le fichier ici", dropSubtitle: "Ajouter au chat", limitError: "Max 3 fichiers", micDenied: "Autorisez le micro", micNetwork: "Vérifiez votre connexion", micError: "Échec de la dictée. Réessayez" },
  ko: { stop: "응답 중지", placeholder: "무엇이든 물어보세요", sizeError: "용량 초과 (최대 100MB)", typeError: "지원하지 않는 파일", dropTitle: "파일을 여기에 놓으세요", dropSubtitle: "채팅에 추가하기", limitError: "최대 3개 파일만 첨부 가능", micDenied: "마이크 권한을 허용해 주세요", micNetwork: "네트워크 연결을 확인해 주세요", micError: "음성 인식에 실패했습니다. 다시 시도해 주세요" },
  en: { stop: "Stop response", placeholder: "Ask anything", sizeError: "Too large (Max 100MB)", typeError: "Unsupported file", dropTitle: "Drop file here", dropSubtitle: "Add to chat", limitError: "Max 3 files", micDenied: "Allow microphone access", micNetwork: "Check your connection", micError: "Voice input failed. Try again" },
  es: { stop: "Detener respuesta", placeholder: "Haz una pregunta", sizeError: "Muy grande (Máx 100MB)", typeError: "Archivo no soportado", dropTitle: "Suelta el archivo aquí", dropSubtitle: "Añadir al chat", limitError: "Máx 3 archivos", micDenied: "Permite el micrófono", micNetwork: "Revisa tu conexión", micError: "Falló el dictado. Inténtalo de nuevo" }
};

// SSR 경고 방지용 레이아웃 이펙트 — 브라우저에서는 페인트 전 동기 측정으로 입력창 깜빡임·흔들림 차단
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const ChatInput: React.FC<ChatInputProps> = ({ onSend, disabled, language = 'ko', showToast, editValue, selectedModel, onModelChange, welcome = false, prefill, isResponding = false, onStop }) => {
  const [input, setInput] = useState('');
  const [selectedAttachments, setSelectedAttachments] = useState<MessageAttachment[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [isSTTSupported, setIsSTTSupported] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  // 데스크톱은 한 줄(버튼과 나란히)로 시작해 글이 줄을 넘기면 두 줄(입력란 전체 폭)로 — 기본 높이를 줄이면서 긴 글은 넓게 쓴다. 비우면 다시 한 줄
  const [multiline, setMultiline] = useState(false);
  // 고정 상한(60vh)만 두면 확대 화면에서 메뉴가 화면 밖으로 잘려 내부 스크롤이 안 생긴다 — 열 때 실제 남은 공간으로 상한을 잡는다
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const finalTranscriptRef = useRef('');
  const submitTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastHeightRef = useRef<number | null>(null);


  const t = i18n[language] || i18n.ko;

  const adjustHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const isMobile = window.innerWidth < 640;
    const minHeight = isMobile ? 36 : 40;
    const maxHeight = isMobile ? 140 : 180;

    if (!textarea.value) {
      if (lastHeightRef.current !== minHeight || textarea.style.height !== `${minHeight}px`) {
        textarea.style.height = `${minHeight}px`;
        lastHeightRef.current = minHeight;
      }
      return;
    }

    // 한 줄 상태에서는 height='auto' 재측정을 생략한다 — iOS WebKit(구글 앱 등)에서
    // 매 키 입력마다 height를 접었다 펴면 포커스 뷰포트 보정으로 화면이 흔들린다.
    const prevHeight = lastHeightRef.current ?? minHeight;
    if (prevHeight === minHeight && !textarea.value.includes('\n') && textarea.scrollHeight <= minHeight) {
      if (textarea.style.height !== `${minHeight}px`) {
        textarea.style.height = `${minHeight}px`;
      }
      lastHeightRef.current = minHeight;
      return;
    }

    textarea.style.height = 'auto';
    const scrollHeight = textarea.scrollHeight;
    const nextHeight = Math.min(Math.max(scrollHeight, minHeight), maxHeight);
    textarea.style.height = `${nextHeight}px`;
    lastHeightRef.current = nextHeight;
    if (!isMobile && scrollHeight > minHeight + 4) setMultiline(true);
  }, []);

  // 페인트 전 동기 실행: 입력·줄 배치 변경 시 중간 높이(auto)가 화면에 노출되지 않도록 한다
  useIsomorphicLayoutEffect(() => {
    adjustHeight();
  }, [input, multiline, adjustHeight]);

  useEffect(() => {
    if (editValue) {
      setInput(editValue);
      finalTranscriptRef.current = editValue;
      textareaRef.current?.focus();
    }
  }, [editValue]);

  // 추천 칩 클릭 → 입력창 채움 (editValue와 동일 패턴, ts로 같은 칩 재클릭도 재발화)
  useEffect(() => {
    if (prefill && prefill.text) {
      setInput(prefill.text);
      finalTranscriptRef.current = prefill.text;
      textareaRef.current?.focus();
      // 이미지 분석 칩 — 사진 없이 보내면 "올려주세요"로 끝나므로 선택 창을 바로 연다.
      // 칩 클릭의 사용자 활성화 안에서 실행돼야 브라우저가 막지 않는다.
      if (prefill.attach) fileInputRef.current?.click();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.ts]);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      setIsSTTSupported(true);
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      const langMap: Record<Language, string> = { ko: 'ko-KR', en: 'en-US', es: 'es-ES', fr: 'fr-FR' };
      recognition.lang = langMap[language] || 'ko-KR';

      recognition.onstart = () => setIsListening(true);
      recognition.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        if (event.error === 'not-allowed') {
          showToast((i18n[language] || i18n.ko).micDenied, "error");
        } else if (event.error === 'network') {
          showToast((i18n[language] || i18n.ko).micNetwork, "error");
        } else if (event.error === 'no-speech') {
          // no-speech 는 말을 잠깐 멈출 때 흔하므로 무시
          console.warn("Speech recognition paused (no-speech)");
        } else {
          showToast((i18n[language] || i18n.ko).micError, "error");
        }

        // UI 가 멈췄으면 중단
        if (event.error !== 'no-speech') {
          setIsListening(false);
          recognition.abort();
        }
      };
      recognition.onresult = (event: any) => {
        let interimTranscript = '';
        let currentFinalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) currentFinalTranscript += transcript;
          else interimTranscript += transcript;
        }
        if (currentFinalTranscript) finalTranscriptRef.current += currentFinalTranscript;
        setInput(finalTranscriptRef.current + interimTranscript);
      };
      recognition.onend = () => setIsListening(false);
      recognitionRef.current = recognition;

      return () => {
        recognition.abort(); // stop()대신 abort()로 변경하여 컴포넌트 언마운트 시 메모리 즉시 해제 방지
      };
    }
  }, [language, showToast]);

  const toggleListening = () => {
    if (!recognitionRef.current) return;
    if (isListening) {
      recognitionRef.current.stop();
    } else {
      let currentVal = input;
      if (currentVal && !currentVal.endsWith(' ') && !currentVal.endsWith('\n')) {
        currentVal += ' ';
      }
      finalTranscriptRef.current = currentVal;
      setInput(currentVal);
      recognitionRef.current.start();
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((input.trim() || selectedAttachments.length > 0) && !disabled) {
      if (isListening) recognitionRef.current.stop();
      // 첨부 여러 개는 세 번째 인자(selectedAttachments)로 넘긴다. 두 번째 인자는 단일 첨부 호환용.
      (onSend as any)(input, selectedAttachments.length > 0 ? selectedAttachments[0] : undefined, selectedAttachments);
      setInput('');
      setMultiline(false);
      setSelectedAttachments([]);
      finalTranscriptRef.current = '';
      if (textareaRef.current) {
        const minHeight = window.innerWidth < 640 ? 36 : 40;
        textareaRef.current.style.height = `${minHeight}px`;
        lastHeightRef.current = minHeight;
      }
    }
  };

  const handleSubmitRef = useRef(handleSubmit);
  useEffect(() => {
    handleSubmitRef.current = handleSubmit;
  });

  useEffect(() => {
    if (submitTimeoutRef.current) {
      clearTimeout(submitTimeoutRef.current);
      submitTimeoutRef.current = null;
    }

    if (isListening && input.trim()) {
      submitTimeoutRef.current = setTimeout(() => {
        handleSubmitRef.current();
      }, 5000);
    }

    return () => {
      if (submitTimeoutRef.current) {
        clearTimeout(submitTimeoutRef.current);
        submitTimeoutRef.current = null;
      }
    };
  }, [input, isListening]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const processFile = useCallback(async (file: File) => {
    if (selectedAttachments.length >= MAX_ATTACHMENTS) {
      showToast(t.limitError, "error");
      return;
    }

    const isVideo = file.type.startsWith('video/');
    const limit = isVideo ? MAX_VIDEO_SIZE : MAX_FILE_SIZE;

    if (file.size > limit) {
      showToast(t.sizeError, "error");
      return;
    }

    let extractedText = "";
    let pdfText = "";

    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        pdfText = await extractPdfText(await file.arrayBuffer()).catch(err => {
          console.error("PDF text extraction failed:", err);
          return "";
        });
      }
      if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || file.name.endsWith(".docx")) {
        const arrayBuffer = await file.arrayBuffer();
        // convertToHtml로 표를 <table>(th/td)로 보존 — extractRawText는 셀을 평문으로 뭉갬.
        // kordoc HWP·XLSX와 동일하게 모델이 키-값/행열을 정확히 인식. 추출 시점 +~10ms(첨부 시점, 응답 critical path 밖).
        const result = await mammoth.convertToHtml({ arrayBuffer });
        extractedText = result.value;
      } else if (file.name.endsWith(".xlsx") || file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
        const arrayBuffer = await file.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer);
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

        const markdownTable = jsonData.map((row, i) => {
          const line = `| ${row.map(cell => String(cell || "").replace(/\|/g, "\\|")).join(' | ')} |`;
          if (i === 0) {
            const separator = `| ${row.map(() => '---').join(' | ')} |`;
            return `${line}\n${separator}`;
          }
          return line;
        }).join('\n');

        extractedText = `[XLSX DATA CONVERTED TO MARKDOWN TABLE (Sheet: ${firstSheetName})]\n${markdownTable}`;
      } else if (file.type === "text/plain" || file.type === "text/markdown" || file.type === "text/csv" ||
        file.name.endsWith(".txt") || file.name.endsWith(".md") || file.name.endsWith(".csv")) {

        const arrayBuffer = await file.arrayBuffer();

        try {
          const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
          extractedText = utf8Decoder.decode(arrayBuffer);
        } catch (e) {
          const eucKrDecoder = new TextDecoder('euc-kr');
          extractedText = eucKrDecoder.decode(arrayBuffer);
        }

        if (file.name.endsWith(".csv")) {
          const lines = extractedText.split(/\r?\n/).filter(line => line.trim() !== "");
          if (lines.length > 0) {
            const tableData = lines.map(line => {
              return line.split(',').map(cell => cell.trim().replace(/^["']|["']$/g, ''));
            });

            const markdownTable = tableData.map((row, i) => {
              const line = `| ${row.join(' | ')} |`;
              if (i === 0) {
                const separator = `| ${row.map(() => '---').join(' | ')} |`;
                return `${line}\n${separator}`;
              }
              return line;
            }).join('\n');

            extractedText = `[CSV DATA CONVERTED TO MARKDOWN TABLE]\n${markdownTable}`;
          }
        }
      } else if (isHwpFile(file.name)) {
        // HWP 계열 4종 — kordoc 경유(구조 보존 마크다운, 표 포함). 실패 시 .hwpx만 JSZip 폴백.
        try {
          extractedText = await parseViaKordoc(file);
        } catch (err) {
          console.error("kordoc parse failed:", err);
          if (file.name.toLowerCase().endsWith(".hwpx")) {
            const arrayBuffer = await file.arrayBuffer();
            const zip = await JSZip.loadAsync(arrayBuffer);
            const sectionFiles = Object.keys(zip.files)
              .filter(name => name.match(/Contents\/section\d+\.xml/i))
              .sort();

            let fullText = "";
            for (const sectionPath of sectionFiles) {
              const xmlContent = await zip.file(sectionPath)!.async("string");
              const textMatches = xmlContent.match(/<hp:t[^>]*>(.*?)<\/hp:t>/g);
              if (textMatches) {
                const sectionText = textMatches
                  .map(m => m.replace(/<[^>]+>/g, ''))
                  .map(t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'"))
                  .join(' ');
                fullText += sectionText + "\n";
              }
            }
            extractedText = fullText.trim();
          } else {
            throw err; // .hwp/.hwp3/.hwpml은 폴백 없음 — 상위 catch가 에러 로그
          }
        }
      } else if (file.name.endsWith(".pptx") || file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation") {
        const arrayBuffer = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(arrayBuffer);
        const slideFiles = Object.keys(zip.files)
          .filter(name => name.match(/ppt\/slides\/slide\d+\.xml$/i))
          .sort((a, b) => {
            const numA = parseInt(a.match(/slide(\d+)\.xml$/i)?.[1] || '0');
            const numB = parseInt(b.match(/slide(\d+)\.xml$/i)?.[1] || '0');
            return numA - numB;
          });

        // [\s\S]로 개행 포함 텍스트 런까지 추출('.'은 개행 포함 <a:t>를 통째로 누락)
        const decodeEnt = (s: string) => (s || '')
          .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
        const runs = (xml: string) => decodeEnt((xml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [])
          .map(m => m.replace(/<[^>]+>/g, '')).join(' ')).replace(/\s+/g, ' ').trim();
        // <a:tc> 셀 — 문단(<a:p>)별 런을 합쳐 셀 1칸으로
        const cellText = (tc: string) => {
          const ps = tc.match(/<a:p>[\s\S]*?<\/a:p>/g) || [tc];
          return ps.map(p => decodeEnt((p.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [])
            .map(m => m.replace(/<[^>]+>/g, '')).join(''))).join(' ').replace(/\s+/g, ' ').trim();
        };
        // <a:tbl> → 마크다운 표. 병합 셀(gridSpan/rowSpan)은 마크다운 한계로 근사(빈 셀 패딩)
        const tableToMd = (tbl: string) => {
          const rows = (tbl.match(/<a:tr[\s\S]*?<\/a:tr>/g) || [])
            .map(tr => (tr.match(/<a:tc[\s\S]*?<\/a:tc>/g) || []).map(cellText));
          if (!rows.length) return '';
          const cols = Math.max(...rows.map(r => r.length));
          const pad = (r: string[]) => r.concat(Array(Math.max(0, cols - r.length)).fill(''));
          let md = `| ${pad(rows[0]).join(' | ')} |\n| ${Array(cols).fill('---').join(' | ')} |\n`;
          rows.slice(1).forEach(r => md += `| ${pad(r).join(' | ')} |\n`);
          return md.trim();
        };

        let fullText = "";
        for (let i = 0; i < slideFiles.length; i++) {
          const xmlContent = await zip.file(slideFiles[i])!.async("string");
          // <a:tbl> 블록은 마크다운 표로, 그 외 영역은 텍스트로 읽기순서 유지하며 추출
          let slideOut = "";
          for (const part of xmlContent.split(/(<a:tbl[\s\S]*?<\/a:tbl>)/g)) {
            if (part.startsWith('<a:tbl')) { const t = tableToMd(part); if (t) slideOut += '\n' + t + '\n'; }
            else { const t = runs(part); if (t) slideOut += t + '\n'; }
          }
          slideOut = slideOut.trim();
          if (slideOut) fullText += `[Slide ${i + 1}]\n${slideOut}\n\n`;
        }

        if (fullText.trim().length < 10) {
          extractedText = `[PPTX 파일: 총 ${slideFiles.length}개 슬라이드]\n⚠️ 텍스트를 찾을 수 없습니다. 이미지 위주의 슬라이드인 경우 개별 이미지를 캡처하여 업로드해주세요.`;
        } else {
          extractedText = fullText.trim();
        }
      }
    } catch (err) {
      console.error("Text extraction failed:", err);
    }

    const isImage = file.type.startsWith('image/');
    const reader = new FileReader();
    reader.onloadend = async () => {
      const rawDataUrl = reader.result as string;
      const data = isImage ? await compressImage(rawDataUrl, file.type) : rawDataUrl;
      const mimeType = isImage && file.type !== 'image/gif'
        ? 'image/jpeg'
        : (file.type || (file.name.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream'));
      const newAttachment: MessageAttachment = {
        data,
        mimeType,
        fileName: file.name,
        fileSize: file.size,
        extractedText: extractedText || undefined,
        pdfText: pdfText || undefined,
      };
      setSelectedAttachments(prev => [...prev, newAttachment]);
    };
    reader.readAsDataURL(file);
  }, [selectedAttachments, t.limitError, t.sizeError, showToast]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      Array.from(files).forEach(file => processFile(file));
    }
    e.target.value = '';
  };

  const removeAttachment = (index: number) => {
    setSelectedAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1 || items[i].type.indexOf('pdf') !== -1 ||
        items[i].type.indexOf('video') !== -1 ||
        items[i].type.indexOf('word') !== -1 || items[i].type.indexOf('text') !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          processFile(file);
        }
      }
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const allowedMimeTypes = [
        'application/pdf',
        'text/plain',
        'text/markdown',
        'text/csv',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      ];

      Array.from(e.dataTransfer.files).forEach(file => {
        if (file.type.startsWith('image/') || file.type.startsWith('video/') || allowedMimeTypes.includes(file.type) ||
          file.name.endsWith('.docx') || file.name.endsWith('.xlsx') || file.name.endsWith('.md') || file.name.endsWith('.txt') || file.name.endsWith('.csv') || isHwpFile(file.name) || file.name.endsWith('.pptx') || file.name.endsWith('.mp4') || file.name.endsWith('.mov')) {
          processFile(file);
        } else {
          showToast(t.typeError, "error");
        }
      });
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 relative">
      {selectedAttachments.length > 0 && (
        <div className="absolute bottom-full left-4 sm:left-6 mb-3 flex flex-wrap gap-2 motion-enabled animate-in fade-in slide-in-from-bottom-2">
          {selectedAttachments.map((attachment, index) => (
            <div key={index} className="relative group">
              <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 shadow-md bg-white dark:bg-slate-800/60" style={{ height: '72px' }}>
                {attachment.mimeType.startsWith('image/') ? (
                  /* 이미지: 직사각형 가로형 */
                  <div className="flex h-full" style={{ width: '128px' }}>
                    <img src={attachment.data} alt="Upload" className="w-full h-full object-cover" />
                    <div className="absolute bottom-1 right-1 bg-black/60 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md uppercase">
                      {attachment.fileName?.split('.').pop() || 'img'}
                    </div>
                  </div>
                ) : attachment.mimeType.startsWith('video/') ? (
                  /* 비디오: 직사각형 가로형 */
                  <div className="relative flex items-center justify-center bg-slate-900" style={{ width: '128px', height: '72px' }}>
                    <video src={attachment.data} className="absolute inset-0 w-full h-full object-cover opacity-40" />
                    <i className="fa-solid fa-circle-play text-white text-2xl z-10 drop-shadow-md"></i>
                    <div className="absolute bottom-1 right-1 bg-black/60 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md z-10 uppercase">
                      {(attachment.fileName || 'video').split('.').pop()}
                    </div>
                  </div>
                ) : (
                  /* 문서: 직사각형, 아이콘 + 이름 */
                  <div className="flex items-center gap-2.5 px-3 bg-slate-50 dark:bg-slate-500/5" style={{ width: '160px', height: '72px' }}>
                    <i className={`fa-solid ${attachment.mimeType === 'application/pdf' ? 'fa-file-pdf text-red-500' :
                      attachment.mimeType.includes('word') || attachment.fileName?.endsWith('.docx') ? 'fa-file-word text-blue-500' :
                        attachment.mimeType.includes('sheet') || attachment.fileName?.endsWith('.xlsx') ? 'fa-file-excel text-green-700' :
                          attachment.mimeType.includes('presentationml') || attachment.fileName?.endsWith('.pptx') ? 'fa-file-powerpoint text-orange-600' :
                            attachment.mimeType.includes('csv') || attachment.fileName?.endsWith('.csv') ? 'fa-file-csv text-green-600' :
                              (attachment.fileName ? isHwpFile(attachment.fileName) : false) ? 'fa-file-lines text-blue-400' :
                                'fa-file-lines text-slate-500'
                      } text-2xl flex-shrink-0`}></i>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] text-slate-700 dark:text-slate-200 font-semibold truncate leading-tight" style={{ maxWidth: '100px' }}>
                        {attachment.fileName}
                      </span>
                      <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">
                        {attachment.fileName?.split('.').pop() || 'file'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Hover overlay 삭제 버튼 */}
                <button
                  onClick={() => removeAttachment(index)}
                  className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 transition-all duration-200 rounded-xl"
                >
                  <i className="fa-solid fa-xmark text-white text-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 drop-shadow-lg"></i>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        onDragOver={disabled ? undefined : handleDragOver}
        onDragLeave={disabled ? undefined : handleDragLeave}
        onDrop={disabled ? undefined : handleDrop}
        className={`relative flex flex-wrap items-center justify-between gap-y-1 bg-white/80 dark:bg-[#96aaff]/[0.12] backdrop-blur-sm px-1.5 py-1 sm:px-2 sm:py-1.5 rounded-[24px] sm:rounded-[28px] transition-[box-shadow,border-color,background-color] focus-within:ring-2 focus-within:ring-indigo-400/30 dark:focus-within:ring-indigo-500/30 border border-slate-200/80 dark:border-transparent shadow-sm min-h-[40px] sm:min-h-[48px] ${isDragging ? 'ring-2 ring-primary-500 bg-primary-50 dark:bg-primary-900/20' : ''}`}
      >
        {isDragging && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-[24px] sm:rounded-[28px] motion-enabled animate-in fade-in pointer-events-none">
            <p className="text-sm font-bold text-primary-600 dark:text-primary-400">{t.dropTitle}</p>
          </div>
        )}
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept="image/*,video/*,application/pdf,.docx,.xlsx,.txt,.md,.csv,.hwp,.hwpx,.hwp3,.hwpml,.pptx"
          multiple
          className="hidden"
        />

        {/* 첨부(+) — 한 줄일 때 textarea 왼쪽 / 데스크톱 여러 줄: flex-wrap으로 둘째 줄 왼쪽 */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex-shrink-0 flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/5 rounded-full transition-colors"
        >
          <i className="fa-solid fa-plus text-lg"></i>
        </button>

        {/* textarea — 모바일·데스크톱 한 줄: flex-1 인라인 / 데스크톱 여러 줄: basis-full+order-first로 첫 줄 전체 폭(2단) */}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => {
            // 수동 타이핑 시 텍스트 중복 및 덮어쓰기 방어를 위해 STT 즉시 중단
            if (isListening && recognitionRef.current) {
              recognitionRef.current.stop();
              setIsListening(false);
            }
            setInput(e.target.value);
            if (!e.target.value) setMultiline(false);
            finalTranscriptRef.current = e.target.value;
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={t.placeholder}
          rows={1}
          disabled={disabled}
          style={{
            // 일반 텍스트는 공백/단어 단위로, 끊을 곳 없는 초장문 토큰만 강제 줄바꿈
            overflowWrap: 'anywhere',
            wordBreak: 'normal'
          }}
          className={`flex-1 min-w-0 ${multiline ? 'sm:basis-full sm:order-first py-1' : 'py-[5px] md:pt-[7px] md:pb-px'} bg-transparent px-2 sm:px-3 outline-none resize-none text-base text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-400 min-h-[36px] max-h-[140px] sm:max-h-[180px] leading-normal sm:leading-relaxed block overflow-y-auto scrollbar-hide font-medium whitespace-pre-wrap`}
        />

        {/* 컨트롤 — 한 줄일 때 textarea 오른쪽 / 데스크톱 여러 줄: flex-wrap으로 둘째 줄 오른쪽 */}
        <div className="flex-shrink-0 flex items-center gap-0.5 sm:gap-1">
            {/* 모델 ↔ 마이크는 넓게, 마이크 ↔ 전송은 붙여 — 동작 버튼 둘이 한 묶음으로 보이게 */}
            <div className="hidden md:block md:mr-2">
              <ModelSelect language={language} selectedModel={selectedModel} onModelChange={onModelChange} opensDown={welcome} />
            </div>

            {isSTTSupported && (
              <button
                type="button"
                onClick={toggleListening}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all ${isListening ? 'bg-red-500 text-white shadow-lg animate-pulse' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/5'
                  }`}
              >
                <i className={`fa-solid ${isListening ? 'fa-microphone' : 'fa-microphone-lines'} text-sm`}></i>
              </button>
            )}

            {isResponding && onStop ? (
              // 응답 중엔 같은 자리·같은 원이 중지 버튼 — 입력칸은 잠근 채로 둔다
              <button
                type="button"
                onClick={onStop}
                aria-label={t.stop}
                title={t.stop}
                className="group w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center"
              >
                <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center bg-primary-600 text-white group-hover:bg-primary-700 dark:bg-primary-500 dark:group-hover:bg-primary-400 transition-colors">
                  <i className="fa-solid fa-stop text-[11px]"></i>
                </span>
              </button>
            ) : (
              // 전송은 채운 원 — 화살표만으론 눈에 안 띈다. 누르는 영역은 마이크와 같은 크기로 두고 원만 조금 작게
              <button
                type="submit"
                disabled={(!input.trim() && selectedAttachments.length === 0) || disabled}
                className="group w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center"
              >
                <span className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-colors ${(!input.trim() && selectedAttachments.length === 0) || disabled
                  ? 'bg-slate-200 text-white dark:bg-white/10 dark:text-white/30'
                  : 'bg-primary-600 text-white group-hover:bg-primary-700 dark:bg-primary-500 dark:group-hover:bg-primary-400'
                  }`}>
                  <i className="fa-solid fa-arrow-up text-sm"></i>
                </span>
              </button>
            )}
        </div>
      </form>
    </div>
  );
};

export default ChatInput;

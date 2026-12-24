import React, { useState, useEffect, useRef } from 'react';
import type { Language } from '../../types';
import { playSpeechStream, stopAudio, initAudioContext, TtsError, type TtsErrorKind } from '../../services/geminiService';
import { toSpeakableText } from '../../lib/tts-speakable';
import { copyTextToClipboard } from './markdown';

/** TTS 실패 안내 문구 — 상태 코드·원문은 노출하지 않는다(services/geminiService.ts `TtsError`). */
const TTS_ERROR_MESSAGES: Record<TtsErrorKind, Record<Language, string>> = {
  guest: {
    ko: '음성 읽기는 로그인한 회원만 사용할 수 있습니다.',
    en: 'Read-aloud is available to signed-in members only.',
    es: 'La lectura en voz alta solo está disponible para miembros registrados.',
    fr: 'La lecture à voix haute est réservée aux membres connectés.',
  },
  quota: {
    ko: '오늘 음성 읽기 한도를 모두 사용했습니다. 내일 다시 이용해주세요.',
    en: "You've reached today's read-aloud limit. Please try again tomorrow.",
    es: 'Has alcanzado el límite diario de lectura en voz alta. Inténtalo mañana.',
    fr: 'Vous avez atteint la limite quotidienne de lecture à voix haute. Réessayez demain.',
  },
  auth: {
    ko: '로그인이 만료되었습니다. 다시 로그인한 뒤 시도해주세요.',
    en: 'Your session has expired. Please sign in again.',
    es: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
    fr: 'Votre session a expiré. Veuillez vous reconnecter.',
  },
  network: {
    ko: '네트워크 연결이 불안정합니다. 연결을 확인한 뒤 다시 시도해주세요.',
    en: 'Network connection problem. Please check your connection and try again.',
    es: 'Problema de conexión. Comprueba tu conexión e inténtalo de nuevo.',
    fr: 'Problème de connexion. Vérifiez votre connexion et réessayez.',
  },
  empty: {
    ko: '이 답변에는 소리 내어 읽을 글이 없습니다. (카드·코드만 있는 답변)',
    en: 'There is no text to read aloud in this answer (cards or code only).',
    es: 'Esta respuesta no tiene texto para leer en voz alta (solo tarjetas o código).',
    fr: "Cette réponse ne contient aucun texte à lire à voix haute (cartes ou code uniquement).",
  },
  server: {
    ko: '음성을 만들지 못했습니다. 잠시 후 다시 시도해주세요.',
    en: "Couldn't generate audio. Please try again in a moment.",
    es: 'No se pudo generar el audio. Inténtalo de nuevo en un momento.',
    fr: "Impossible de générer l'audio. Réessayez dans un instant.",
  },
};

/**
 * 메시지 동작 — 소리 내어 읽기(TTS)·복사·사용자 프롬프트 길게 누르기 메뉴(복사·수정).
 */
export const useMessageActions = (content: string | undefined, language: Language, isUser: boolean, copyText?: () => string) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, visible: boolean }>({ x: 0, y: 0, visible: false });
  const [longPressTimer, setLongPressTimer] = useState<NodeJS.Timeout | null>(null);

  // 언마운트 때만 멈춘다. 의존성에 isPlaying 을 두면 true→false 전환의 cleanup 이
  // 전역 stopAudio() 를 불러, 이 메시지를 끊고 시작한 **다른 메시지의 재생**까지 죽인다.
  const isVoiceActiveRef = useRef(false);
  isVoiceActiveRef.current = isPlaying || isGenerating;
  useEffect(() => () => {
    if (isVoiceActiveRef.current) stopAudio();
  }, []);


  const handleCopy = () => {
    if (!content) return;
    // 글로 옮길 게 없는 카드뿐이면 원문이라도 — 눌렀는데 빈 내용이 복사되지 않게
    copyTextToClipboard((!isUser && copyText?.()) || content, setIsCopied);
  };

  const notifyTtsError = (kind: TtsErrorKind) => {
    const message = (TTS_ERROR_MESSAGES[kind][language] ?? TTS_ERROR_MESSAGES[kind].ko);
    const type = kind === 'guest' || kind === 'quota' || kind === 'empty' ? 'info' : 'error';
    window.dispatchEvent(new CustomEvent('custom-toast', { detail: { message, type } }));
  };

  const handlePlayVoice = async () => {
    // 모바일 브라우저 오디오 잠금 해제 (반드시 유무 제스처 이벤트 내에서 호출되어야 함).
    // 실패해도(오디오 장치 없음 등) 처리되지 않은 rejection 으로 새지 않게 잡아 안내한다.
    try {
      await initAudioContext();
    } catch (error) {
      console.warn('[TTS] audio init failed', error);
      notifyTtsError('server');
      return;
    }

    if (isPlaying || isGenerating) {
      stopAudio();
      setIsPlaying(false);
      setIsGenerating(false);
      return;
    }

    if (!content) return;

    // 카드·코드만 있는 답변은 서버까지 가지 않고 바로 알린다(서버도 같은 함수로 판정 — 422 안전망)
    const plainText = content.slice(0, 10000);
    if (!toSpeakableText(plainText)) {
      notifyTtsError('empty');
      return;
    }

    setIsGenerating(true);
    try {
      // 마크다운 정리는 서버가 한다(lib/tts-speakable.ts). 라우트 상한 10000자. 같은 원문은 다시 듣기 캐시에서 즉시 재생
      // 첫 오디오 청크가 도착하는 순간 스피너 → 정지 버튼으로 바뀐다
      await playSpeechStream(plainText, () => {
        setIsGenerating(false);
        setIsPlaying(true);
      });
    } catch (error) {
      // 사용자에게는 종류별 안내만 보이고 상태 코드·원문은 콘솔(warn)에만 남긴다.
      // console.error 는 개발 모드 오버레이에 원문을 띄우므로 쓰지 않는다.
      const kind: TtsErrorKind = error instanceof TtsError ? error.kind : 'server';
      console.warn('[TTS]', kind, error);
      notifyTtsError(kind);
    } finally {
      setIsGenerating(false);
      setIsPlaying(false);
    }
  };

  const handleLongPress = (e: React.MouseEvent | React.TouchEvent, x: number, y: number) => {
    // 기본 컨텍스트 메뉴 막기
    if (e.type === 'contextmenu') e.preventDefault();

    setContextMenu({ x, y, visible: true });
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (!isUser) return; // 길게 누르기는 사용자 프롬프트에만
    
    // 기존 타이머 정리 — 누수·오작동 방지
    if (longPressTimer) clearTimeout(longPressTimer);
    
    const touch = e.touches[0];
    const timer = setTimeout(() => {
      handleLongPress(e, touch.clientX, touch.clientY);
    }, 500); // 500ms 길게 누르기
    setLongPressTimer(timer);
  };

  const onTouchMove = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
  };

  const onTouchEnd = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    if (!isUser) return; // 커스텀 메뉴는 사용자 프롬프트에만
    e.preventDefault();
    handleLongPress(e, e.clientX, e.clientY);
  };

  useEffect(() => {
    const handleClickOutside = () => setContextMenu(prev => ({ ...prev, visible: false }));
    if (contextMenu.visible) {
      window.addEventListener('click', handleClickOutside);
      window.addEventListener('scroll', handleClickOutside, true);
    }
    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('scroll', handleClickOutside, true);
    };
  }, [contextMenu.visible]);

  const userInteractionProps = isUser
    ? {
        onContextMenu,
        onTouchStart,
        onTouchMove,
        onTouchEnd,
      }
    : {};

  const closeContextMenu = () => setContextMenu(prev => ({ ...prev, visible: false }));

  return { isPlaying, isGenerating, isCopied, handlePlayVoice, handleCopy, contextMenu, closeContextMenu, userInteractionProps };
};

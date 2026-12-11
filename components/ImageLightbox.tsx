import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';

// 이미지 확대 보기 — 새 탭으로 열면 data: URL·만료된 서명 URL 이 모바일 사파리에서 빈 탭이 된다(PLAN_ENTITY_FIDELITY_261211 §5).
// 바깥을 누르거나 Esc 로 닫는다.
const ImageLightbox: React.FC<{ src: string | null; alt?: string; caption?: string; onClose: () => void }> = ({ src, alt = '', caption, onClose }) => {
    useEffect(() => {
        if (!src) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [src, onClose]);

    if (typeof document === 'undefined') return null;
    return createPortal(
        <AnimatePresence>
            {src && (
                <motion.div
                    key="lightbox-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-8 bg-black/75 backdrop-blur-xl cursor-zoom-out"
                    onClick={onClose}
                    role="dialog"
                    aria-modal="true"
                >
                    <motion.div
                        key="lightbox-image"
                        initial={{ scale: 0.85, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.85, opacity: 0 }}
                        transition={{ duration: 0.25, ease: [0.34, 1.56, 0.64, 1] }}
                        className="relative max-w-2xl w-full"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close"
                            className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/30 backdrop-blur-sm flex items-center justify-center text-white/60 hover:text-white/90 hover:bg-black/45 transition-colors"
                        >
                            <i className="fa-solid fa-xmark text-xs"></i>
                        </button>
                        <div className="rounded-2xl overflow-hidden bg-white/5 border border-white/10 shadow-2xl">
                            <img src={src} alt={alt} className="w-full h-auto max-h-[80vh] object-contain" draggable={false} />
                        </div>
                        {caption && (
                            <div className="mt-3 text-center">
                                <span className="text-xs font-bold text-white/50 tracking-wide">{caption}</span>
                            </div>
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body
    );
};

export default ImageLightbox;

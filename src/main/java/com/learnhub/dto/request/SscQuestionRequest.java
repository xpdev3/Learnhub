package com.learnhub.dto.request;

import java.util.List;

/**
 * One question for admin create/import. Mirrors the Edge Function contract:
 * promptEn + 4 options + answer (A-D) are required; sourceType must be a
 * truthful provenance label (OFFICIAL_PYQ only with a real official source).
 */
public record SscQuestionRequest(
        String promptEn,
        String promptHi,
        List<String> options,
        List<String> optionsHi,
        String answer,
        String subject,
        String chapter,
        String topic,
        String difficulty,
        String explanationEn,
        String explanationHi,
        String examCodes,
        String sourceType,
        String sourceRef,
        String sourceUrl,
        String licence,
        String verificationStatus,
        Integer examYear,
        String shift
) {
}

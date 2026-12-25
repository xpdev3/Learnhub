package com.learnhub.dto.response;

import java.util.List;

/** Attempt payload plus its questions; results are populated after submit. */
public record SscAttemptDetailResponse(
        SscAttemptResponse attempt,
        List<SscQuestionResponse> questions,
        List<ReviewItem> results,
        List<Long> bookmarkedIds
) {
    public record ReviewItem(
            Long questionId,
            String subject,
            String chapter,
            String topic,
            String difficulty,
            String selected,
            String answer,
            Boolean correct,
            Long timeSpent
    ) {
    }
}

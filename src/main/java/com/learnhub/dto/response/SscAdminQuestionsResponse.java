package com.learnhub.dto.response;

import java.util.List;

public record SscAdminQuestionsResponse(
        long total,
        int page,
        int pageSize,
        List<SscQuestionResponse> questions
) {
}

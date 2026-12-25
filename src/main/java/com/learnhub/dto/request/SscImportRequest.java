package com.learnhub.dto.request;

import java.util.List;

public record SscImportRequest(
        List<SscQuestionRequest> questions
) {
}

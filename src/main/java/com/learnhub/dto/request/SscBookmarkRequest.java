package com.learnhub.dto.request;

import jakarta.validation.constraints.NotNull;

public record SscBookmarkRequest(
        @NotNull(message = "questionId is required") Long questionId
) {
}

package com.learnhub.dto.response;

import java.util.List;

public record SscImportResponse(
        int inserted,
        int skipped,
        List<ImportError> errors
) {
    public record ImportError(int index, String message) {
    }
}

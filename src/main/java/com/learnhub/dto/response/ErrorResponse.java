package com.learnhub.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.List;

/**
 * Uniform error envelope returned by {@code @RestControllerAdvice}.
 * Matches 400 / 401 / 403 / 404 / 409 contract.
 */
public record ErrorResponse(
        int status,
        String error,
        String message,
        Instant timestamp,
        List<String> details
) {
    public static ErrorResponse of(HttpStatus status, String message, List<String> details) {
        return new ErrorResponse(status.value(), status.getReasonPhrase(), message, Instant.now(), details);
    }
}

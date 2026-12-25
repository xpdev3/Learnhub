package com.learnhub.dto.request;

import jakarta.validation.constraints.NotNull;

public record EnrollmentRequest(
        @NotNull(message = "Course id is required") Long courseId
) {}

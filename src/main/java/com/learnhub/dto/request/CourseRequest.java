package com.learnhub.dto.request;

import com.learnhub.entity.CourseCategory;
import com.learnhub.entity.CourseLevel;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record CourseRequest(
        @NotBlank(message = "Title is required") String title,
        @NotBlank(message = "Slug is required") String slug,
        String description,
        @NotNull(message = "Category is required") CourseCategory category,
        CourseLevel level,
        @NotNull(message = "Price is required") @DecimalMin(value = "0.0", inclusive = true) BigDecimal price,
        boolean published,
        @NotNull(message = "Instructor id is required") Long instructorId
) {}

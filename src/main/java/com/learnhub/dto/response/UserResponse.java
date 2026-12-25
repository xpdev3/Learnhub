package com.learnhub.dto.response;

import com.learnhub.entity.Role;

import java.time.Instant;

public record UserResponse(
        Long id,
        String email,
        String fullName,
        Role role,
        Instant createdAt
) {
    public static UserResponse of(Long id, String email, String fullName, Role role, Instant createdAt) {
        return new UserResponse(id, email, fullName, role, createdAt);
    }
}

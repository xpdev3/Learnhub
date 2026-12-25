package com.learnhub.dto.response;

import com.learnhub.entity.Role;

public record AuthResponse(
        String token,
        String tokenType,
        Long userId,
        String email,
        Role role
) {
    public static AuthResponse of(String token, Long userId, String email, Role role) {
        return new AuthResponse(token, "Bearer", userId, email, role);
    }
}

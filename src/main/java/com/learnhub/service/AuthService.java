package com.learnhub.service;

import com.learnhub.config.JwtService;
import com.learnhub.dto.request.LoginRequest;
import com.learnhub.dto.request.RegisterRequest;
import com.learnhub.dto.response.AuthResponse;
import com.learnhub.dto.response.UserResponse;
import com.learnhub.entity.User;
import com.learnhub.exception.BadRequestException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserService userService;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthService(UserService userService, PasswordEncoder passwordEncoder, JwtService jwtService) {
        this.userService = userService;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        User user = userService.createStudent(req);
        String token = jwtService.generateToken(user.getId(), user.getEmail(), user.getRole());
        return AuthResponse.of(token, user.getId(), user.getEmail(), user.getRole());
    }

    public AuthResponse login(LoginRequest req) {
        User user = userService.getByEmail(req.email());
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new BadRequestException("Invalid email or password");
        }
        String token = jwtService.generateToken(user.getId(), user.getEmail(), user.getRole());
        return AuthResponse.of(token, user.getId(), user.getEmail(), user.getRole());
    }

    public UserResponse me(Long userId) {
        return userService.toResponse(userService.getById(userId));
    }
}

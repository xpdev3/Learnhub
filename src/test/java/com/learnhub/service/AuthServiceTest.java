package com.learnhub.service;

import com.learnhub.config.JwtService;
import com.learnhub.dto.request.LoginRequest;
import com.learnhub.dto.request.RegisterRequest;
import com.learnhub.dto.response.AuthResponse;
import com.learnhub.entity.Role;
import com.learnhub.entity.User;
import com.learnhub.exception.BadRequestException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock UserService userService;
    @Mock PasswordEncoder passwordEncoder;
    @Mock JwtService jwtService;
    @InjectMocks AuthService service;

    @Test
    void loginReturnsTokenForValidCredentials() {
        User u = new User(); u.setId(1L); u.setEmail("a@b.com"); u.setPasswordHash("hash"); u.setRole(Role.ROLE_STUDENT);
        when(userService.getByEmail("a@b.com")).thenReturn(u);
        when(passwordEncoder.matches("pw", "hash")).thenReturn(true);
        when(jwtService.generateToken(1L, "a@b.com", Role.ROLE_STUDENT)).thenReturn("jwt-token");

        AuthResponse r = service.login(new LoginRequest("a@b.com", "pw"));
        assertEquals("jwt-token", r.token());
        assertEquals("a@b.com", r.email());
        assertEquals(Role.ROLE_STUDENT, r.role());
    }

    @Test
    void loginThrowsWhenPasswordWrong() {
        User u = new User(); u.setId(1L); u.setEmail("a@b.com"); u.setPasswordHash("hash"); u.setRole(Role.ROLE_STUDENT);
        when(userService.getByEmail("a@b.com")).thenReturn(u);
        when(passwordEncoder.matches("bad", "hash")).thenReturn(false);
        assertThrows(BadRequestException.class, () -> service.login(new LoginRequest("a@b.com", "bad")));
    }

    @Test
    void registerCreatesStudentAndIssuesToken() {
        User u = new User(); u.setId(2L); u.setEmail("s@b.com"); u.setRole(Role.ROLE_STUDENT);
        when(userService.createStudent(any(RegisterRequest.class))).thenReturn(u);
        when(jwtService.generateToken(2L, "s@b.com", Role.ROLE_STUDENT)).thenReturn("tok");

        AuthResponse r = service.register(new RegisterRequest("s@b.com", "password1", "Stu Dent"));
        assertEquals("tok", r.token());
        verify(userService).createStudent(any(RegisterRequest.class));
    }
}

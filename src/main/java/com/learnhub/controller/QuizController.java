package com.learnhub.controller;

import com.learnhub.config.UserPrincipal;
import com.learnhub.dto.request.QuizSubmitRequest;
import com.learnhub.dto.response.QuizAttemptResponse;
import com.learnhub.dto.response.QuizResponse;
import com.learnhub.entity.Role;
import com.learnhub.service.QuizService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/quizzes")
@Tag(name = "Quizzes", description = "Quiz preview, attempts and grading")
public class QuizController {

    private final QuizService quizService;

    public QuizController(QuizService quizService) {
        this.quizService = quizService;
    }

    @GetMapping("/course/{courseId}")
    @Operation(summary = "Preview a course's quiz (no correct answers revealed)")
    public ResponseEntity<QuizResponse> byCourse(@PathVariable Long courseId) {
        return ResponseEntity.ok(quizService.getQuizByCourse(courseId));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get a quiz (correct answers revealed only for admins)")
    public ResponseEntity<QuizResponse> get(@AuthenticationPrincipal UserPrincipal principal,
                                            @PathVariable Long id) {
        boolean reveal = principal != null && principal.getRole() == Role.ROLE_ADMIN;
        return ResponseEntity.ok(quizService.getQuiz(id, reveal));
    }

    @PostMapping("/{id}/attempts")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Start a quiz attempt")
    public ResponseEntity<QuizAttemptResponse> start(@AuthenticationPrincipal UserPrincipal principal,
                                                    @PathVariable Long id,
                                                    @RequestParam(required = false) Long enrollmentId) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(quizService.startAttempt(id, principal.getUserId(), enrollmentId));
    }

    @PostMapping("/{id}/attempts/submit")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Submit answers and receive a graded result")
    public ResponseEntity<QuizAttemptResponse> submit(@AuthenticationPrincipal UserPrincipal principal,
                                                      @PathVariable Long id,
                                                      @Valid @RequestBody QuizSubmitRequest req) {
        return ResponseEntity.ok(quizService.submit(id, req, principal.getUserId()));
    }

    @GetMapping("/attempts/me")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "List the current student's quiz attempts")
    public ResponseEntity<List<QuizAttemptResponse>> myAttempts(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(quizService.myAttempts(principal.getUserId()));
    }
}

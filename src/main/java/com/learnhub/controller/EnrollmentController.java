package com.learnhub.controller;

import com.learnhub.config.UserPrincipal;
import com.learnhub.dto.request.EnrollmentRequest;
import com.learnhub.dto.request.LessonProgressRequest;
import com.learnhub.dto.response.EnrollmentResponse;
import com.learnhub.dto.response.LessonProgressResponse;
import com.learnhub.entity.Role;
import com.learnhub.service.EnrollmentService;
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
@RequestMapping("/api/enrollments")
@Tag(name = "Enrollments", description = "Student enrolment and lesson progress")
public class EnrollmentController {

    private final EnrollmentService enrollmentService;

    public EnrollmentController(EnrollmentService enrollmentService) {
        this.enrollmentService = enrollmentService;
    }

    @PostMapping
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Enroll the current student in a course")
    public ResponseEntity<EnrollmentResponse> enroll(@AuthenticationPrincipal UserPrincipal principal,
                                                     @Valid @RequestBody EnrollmentRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(enrollmentService.enroll(req, principal.getUserId()));
    }

    @GetMapping("/me")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "List the current student's enrollments")
    public ResponseEntity<List<EnrollmentResponse>> myEnrollments(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(enrollmentService.myEnrollments(principal.getUserId()));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get one enrollment (owner or admin)")
    public ResponseEntity<EnrollmentResponse> get(@AuthenticationPrincipal UserPrincipal principal,
                                                  @PathVariable Long id) {
        return ResponseEntity.ok(enrollmentService.getEnrollment(id, principal.getUserId(), isAdmin(principal)));
    }

    @GetMapping("/{id}/progress")
    @Operation(summary = "Get lesson progress for an enrollment")
    public ResponseEntity<List<LessonProgressResponse>> progress(@AuthenticationPrincipal UserPrincipal principal,
                                                                @PathVariable Long id) {
        return ResponseEntity.ok(enrollmentService.getProgress(id, principal.getUserId(), isAdmin(principal)));
    }

    @PostMapping("/{id}/progress")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Update progress for a lesson within an enrollment")
    public ResponseEntity<LessonProgressResponse> updateProgress(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Long id,
            @RequestParam Long lessonId,
            @Valid @RequestBody LessonProgressRequest req) {
        return ResponseEntity.ok(enrollmentService.updateProgress(id, lessonId, principal.getUserId(), req));
    }

    private boolean isAdmin(UserPrincipal p) {
        return p != null && p.getRole() == Role.ROLE_ADMIN;
    }
}

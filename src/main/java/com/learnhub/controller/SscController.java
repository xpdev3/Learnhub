package com.learnhub.controller;

import com.learnhub.config.UserPrincipal;
import com.learnhub.dto.request.SscBookmarkRequest;
import com.learnhub.dto.request.SscCreateAttemptRequest;
import com.learnhub.dto.request.SscExamUpdateRequest;
import com.learnhub.dto.request.SscImportRequest;
import com.learnhub.dto.request.SscProgressRequest;
import com.learnhub.dto.request.SscQuestionRequest;
import com.learnhub.dto.request.SscSubmitRequest;
import com.learnhub.dto.request.SscVerifyRequest;
import com.learnhub.dto.response.SscAdminQuestionsResponse;
import com.learnhub.dto.response.SscAdminStatsResponse;
import com.learnhub.dto.response.SscAttemptDetailResponse;
import com.learnhub.dto.response.SscAttemptResponse;
import com.learnhub.dto.response.SscBookmarkItemResponse;
import com.learnhub.dto.response.SscChaptersResponse;
import com.learnhub.dto.response.SscExamResponse;
import com.learnhub.dto.response.SscImportResponse;
import com.learnhub.dto.response.SscQuestionResponse;
import com.learnhub.dto.response.SscStatsResponse;
import com.learnhub.entity.Role;
import com.learnhub.service.SscService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * SSC Mock Test Centre API. Mirrors the Supabase Edge Function routes
 * (supabase/functions/api/index.ts) one-to-one; see SscService.
 */
@RestController
@RequestMapping("/api/ssc")
@Tag(name = "SSC Mock Test Centre", description = "Exams, mock tests, CBT simulator attempts, bookmarks, analytics and question-bank admin")
public class SscController {

    private final SscService service;

    public SscController(SscService service) {
        this.service = service;
    }

    @GetMapping("/exams")
    @Operation(summary = "All SSC exams with their configurable paper patterns")
    public ResponseEntity<List<SscExamResponse>> exams() {
        return ResponseEntity.ok(service.listExams());
    }

    @PutMapping("/exams/{code}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Update an exam pattern (admin only)")
    public ResponseEntity<SscExamResponse> updateExam(@PathVariable String code,
                                                      @RequestBody SscExamUpdateRequest req) {
        return ResponseEntity.ok(service.updateExam(code, req));
    }

    @GetMapping("/chapters")
    @Operation(summary = "Subject/chapter/topic hierarchy with counts for the test builder")
    public ResponseEntity<SscChaptersResponse> chapters(@RequestParam(required = false) String exam,
                                                        @RequestParam(required = false) String subject) {
        return ResponseEntity.ok(service.chapters(exam, subject));
    }

    @PostMapping("/attempts")
    @Operation(summary = "Start a test (mock/subject/chapter/topic/difficulty/incorrect/bookmark/custom)")
    public ResponseEntity<SscAttemptDetailResponse> createAttempt(@AuthenticationPrincipal UserPrincipal principal,
                                                                  @RequestBody SscCreateAttemptRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createAttempt(principal.getUserId(), req));
    }

    @GetMapping("/attempts")
    @Operation(summary = "My SSC attempts, newest first")
    public ResponseEntity<List<SscAttemptResponse>> myAttempts(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(service.myAttempts(principal.getUserId()));
    }

    @GetMapping("/attempts/{id}")
    @Operation(summary = "One attempt with questions (answers revealed only when submitted or in practice mode)")
    public ResponseEntity<SscAttemptDetailResponse> getAttempt(@AuthenticationPrincipal UserPrincipal principal,
                                                               @PathVariable Long id) {
        boolean admin = principal.getRole() == Role.ROLE_ADMIN;
        return ResponseEntity.ok(service.getAttempt(principal.getUserId(), admin, id));
    }

    @PostMapping("/attempts/{id}/progress")
    @Operation(summary = "Autosave in-progress responses/marks/visits/per-question time")
    public ResponseEntity<SscAttemptResponse> saveProgress(@AuthenticationPrincipal UserPrincipal principal,
                                                           @PathVariable Long id,
                                                           @RequestBody SscProgressRequest req) {
        return ResponseEntity.ok(service.saveProgress(principal.getUserId(), id, req));
    }

    @PostMapping("/attempts/{id}/submit")
    @Operation(summary = "Submit and grade server-side (negative marking included)")
    public ResponseEntity<SscAttemptDetailResponse> submit(@AuthenticationPrincipal UserPrincipal principal,
                                                           @PathVariable Long id,
                                                           @RequestBody SscSubmitRequest req) {
        return ResponseEntity.ok(service.submit(principal.getUserId(), id, req));
    }

    @GetMapping("/bookmarks")
    @Operation(summary = "My bookmarked questions")
    public ResponseEntity<List<SscBookmarkItemResponse>> bookmarks(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(service.bookmarks(principal.getUserId()));
    }

    @PostMapping("/bookmarks")
    @Operation(summary = "Bookmark a question (idempotent)")
    public ResponseEntity<Map<String, Object>> addBookmark(@AuthenticationPrincipal UserPrincipal principal,
                                                           @Valid @RequestBody SscBookmarkRequest req) {
        service.addBookmark(principal.getUserId(), req.questionId());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("questionId", req.questionId(), "bookmarked", true));
    }

    @DeleteMapping("/bookmarks/{questionId}")
    @Operation(summary = "Remove a bookmark")
    public ResponseEntity<Void> removeBookmark(@AuthenticationPrincipal UserPrincipal principal,
                                               @PathVariable Long questionId) {
        service.removeBookmark(principal.getUserId(), questionId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/stats")
    @Operation(summary = "My preparation dashboard aggregates (no fabricated ranks)")
    public ResponseEntity<SscStatsResponse> stats(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(service.stats(principal.getUserId()));
    }

    @GetMapping("/admin/stats")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Question-bank and attempt counts (admin only)")
    public ResponseEntity<SscAdminStatsResponse> adminStats() {
        return ResponseEntity.ok(service.adminStats());
    }

    @GetMapping("/admin/questions")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Paginated question-bank listing with filters (admin only)")
    public ResponseEntity<SscAdminQuestionsResponse> adminQuestions(
            @RequestParam(required = false) String subject,
            @RequestParam(required = false) String chapter,
            @RequestParam(required = false) String verification,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int pageSize) {
        return ResponseEntity.ok(service.adminQuestions(subject, chapter, verification, page, pageSize));
    }

    @PostMapping("/admin/questions")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Create one question (admin only)")
    public ResponseEntity<SscQuestionResponse> adminCreate(@RequestBody SscQuestionRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.adminCreateQuestion(req));
    }

    @PostMapping("/admin/questions/import")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Bulk-import questions; duplicates/invalid rows are skipped and reported (admin only)")
    public ResponseEntity<SscImportResponse> adminImport(@RequestBody SscImportRequest req) {
        return ResponseEntity.ok(service.adminImport(req == null ? null : req.questions()));
    }

    @PostMapping("/admin/questions/{id}/verify")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Set a question's verification status (admin only)")
    public ResponseEntity<SscQuestionResponse> adminVerify(@PathVariable Long id,
                                                           @RequestBody SscVerifyRequest req) {
        return ResponseEntity.ok(service.adminVerify(id, req == null ? null : req.verificationStatus()));
    }

    @DeleteMapping("/admin/questions/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Delete a question (admin only)")
    public ResponseEntity<Void> adminDelete(@PathVariable Long id) {
        service.adminDeleteQuestion(id);
        return ResponseEntity.noContent().build();
    }
}

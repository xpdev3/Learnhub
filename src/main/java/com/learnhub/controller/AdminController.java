package com.learnhub.controller;

import com.learnhub.dto.response.AdminStudentDetailResponse;
import com.learnhub.dto.response.AdminStudentResponse;
import com.learnhub.service.AdminService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin")
@Tag(name = "Admin", description = "Admin-only operations")
public class AdminController {

    private final AdminService adminService;

    public AdminController(AdminService adminService) {
        this.adminService = adminService;
    }

    @GetMapping("/stats")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Platform-wide statistics (admin only)")
    public ResponseEntity<Map<String, Long>> stats() {
        return ResponseEntity.ok(adminService.getStats());
    }

    @GetMapping("/students")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "All students with overall progress (admin only)")
    public ResponseEntity<List<AdminStudentResponse>> students() {
        return ResponseEntity.ok(adminService.getStudents());
    }

    @GetMapping("/students/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "One student's per-lesson reading history and quiz attempts (admin only)")
    public ResponseEntity<AdminStudentDetailResponse> studentDetail(@PathVariable Long id) {
        return ResponseEntity.ok(adminService.getStudentDetail(id));
    }
}

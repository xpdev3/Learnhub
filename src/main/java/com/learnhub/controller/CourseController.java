package com.learnhub.controller;

import com.learnhub.config.UserPrincipal;
import com.learnhub.dto.request.CourseRequest;
import com.learnhub.dto.request.LessonRequest;
import com.learnhub.dto.response.CourseResponse;
import com.learnhub.dto.response.LessonResponse;
import com.learnhub.entity.Role;
import com.learnhub.service.CourseService;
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
@RequestMapping("/api/courses")
@Tag(name = "Courses", description = "Course and lesson catalogue")
public class CourseController {

    private final CourseService courseService;

    public CourseController(CourseService courseService) {
        this.courseService = courseService;
    }

    @GetMapping
    @Operation(summary = "List courses (published for everyone, all for admins)")
    public ResponseEntity<List<CourseResponse>> list(@AuthenticationPrincipal UserPrincipal principal) {
        boolean isAdmin = principal != null && principal.getRole() == Role.ROLE_ADMIN;
        return ResponseEntity.ok(isAdmin ? courseService.listAll() : courseService.listPublished());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get a single course")
    public ResponseEntity<CourseResponse> get(@PathVariable Long id) {
        return ResponseEntity.ok(courseService.getById(id));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Create a course (admin only)")
    public ResponseEntity<CourseResponse> create(@AuthenticationPrincipal UserPrincipal principal,
                                                 @Valid @RequestBody CourseRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(courseService.create(req, principal.getUserId()));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Update a course (admin only)")
    public ResponseEntity<CourseResponse> update(@PathVariable Long id, @Valid @RequestBody CourseRequest req) {
        return ResponseEntity.ok(courseService.update(id, req));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Delete a course (admin only)")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        courseService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/lessons")
    @Operation(summary = "List lessons for a course (in order)")
    public ResponseEntity<List<LessonResponse>> lessons(@PathVariable Long id) {
        return ResponseEntity.ok(courseService.getLessons(id));
    }

    @PostMapping("/{id}/lessons")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Add a lesson to a course (admin only)")
    public ResponseEntity<LessonResponse> addLesson(@PathVariable Long id, @Valid @RequestBody LessonRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(courseService.addLesson(id, req));
    }
}

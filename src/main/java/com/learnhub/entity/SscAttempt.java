package com.learnhub.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * One student's SSC test attempt (mock / subject / chapter / topic /
 * difficulty / incorrect / bookmark / custom) in EXAM or PRACTICE mode.
 * Maps to public.ssc_attempts. Question set, live responses and the
 * grading summary are JSONB columns (stored as JSON strings here and
 * parsed by SscService). Does not extend BaseEntity (no created_at).
 */
@Entity
@Table(name = "ssc_attempts")
@Getter
@Setter
@NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class SscAttempt {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "exam_code", length = 40)
    private String examCode;

    @Column(name = "test_kind", length = 30)
    private String testKind = "MOCK";

    @Column(name = "mode", length = 20)
    private String mode = "EXAM";

    @Column(name = "title")
    private String title;

    @Column(name = "status", length = 20)
    private String status = "IN_PROGRESS";

    /** JSON array of question ids, in presentation order. */
    @Column(name = "question_ids", columnDefinition = "jsonb")
    private String questionIds;

    /** JSON object: question id -> selected letter (A..D) or null. */
    @Column(name = "responses", columnDefinition = "jsonb")
    private String responses;

    /** JSON array of marked-for-review question ids. */
    @Column(name = "marked", columnDefinition = "jsonb")
    private String marked;

    /** JSON array of visited question ids. */
    @Column(name = "visited", columnDefinition = "jsonb")
    private String visited;

    /** JSON object: question id -> seconds spent. */
    @Column(name = "time_spent", columnDefinition = "jsonb")
    private String timeSpent;

    @Column(name = "subject_filter", length = 40)
    private String subjectFilter;

    @Column(name = "chapter_filter", length = 120)
    private String chapterFilter;

    @Column(name = "duration_seconds", nullable = false)
    private int durationSeconds = 3600;

    @Column(name = "total_questions", nullable = false)
    private int totalQuestions = 0;

    @Column(name = "score", precision = 12, scale = 2)
    private BigDecimal score;

    @Column(name = "max_score", precision = 12, scale = 2)
    private BigDecimal maxScore;

    @Column(name = "correct_count")
    private Integer correctCount;

    @Column(name = "incorrect_count")
    private Integer incorrectCount;

    @Column(name = "skipped_count")
    private Integer skippedCount;

    @Column(name = "accuracy", precision = 6, scale = 2)
    private BigDecimal accuracy;

    @Column(name = "negative_marks", precision = 12, scale = 2)
    private BigDecimal negativeMarks;

    /** JSON: config snapshot at start + bySubject/byChapter breakdown + per-question review after submit. */
    @Column(name = "summary", columnDefinition = "jsonb")
    private String summary;

    @CreatedDate
    @Column(name = "started_at", nullable = false, updatable = false)
    private Instant startedAt;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @LastModifiedDate
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}

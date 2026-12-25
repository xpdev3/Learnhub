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
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;

/**
 * One SSC examination (CGL, CHSL, MTS, GD, CPO, JE, Stenographer,
 * Selection Post) with its configurable paper pattern. Maps to
 * public.ssc_exams. The {@code config} JSON holds the papers/sections
 * structure mirrored from the Edge Function backend.
 * Does not extend BaseEntity: ssc_exams has created_at only (no updated_at).
 */
@Entity
@Table(name = "ssc_exams")
@Getter
@Setter
@NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class SscExam {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "code", nullable = false, unique = true, length = 40)
    private String code;

    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "conducting_body", length = 40)
    private String conductingBody = "SSC";

    @Column(name = "pattern_note", columnDefinition = "TEXT")
    private String patternNote;

    @Column(name = "config", columnDefinition = "jsonb")
    private String config;

    @CreatedDate
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}

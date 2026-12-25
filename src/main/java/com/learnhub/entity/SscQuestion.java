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
 * One question in the shared SSC question bank. The same row can feed
 * full mocks, subject/chapter/topic tests, bookmark practice and
 * incorrect-question re-attempts for every exam listed in examCodes.
 * Maps to public.ssc_questions. Does not extend BaseEntity (no updated_at).
 */
@Entity
@Table(name = "ssc_questions")
@Getter
@Setter
@NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class SscQuestion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Comma-separated exam codes this question serves, e.g. "CGL,CHSL,MTS". */
    @Column(name = "exam_codes", length = 255)
    private String examCodes = "";

    @Column(name = "subject", nullable = false, length = 40)
    private String subject;

    @Column(name = "chapter", length = 120)
    private String chapter = "";

    @Column(name = "topic", length = 120)
    private String topic = "";

    @Column(name = "difficulty", length = 20)
    private String difficulty = "MEDIUM";

    @Column(name = "prompt_en", nullable = false, columnDefinition = "TEXT")
    private String promptEn;

    @Column(name = "prompt_hi", columnDefinition = "TEXT")
    private String promptHi;

    /** JSON array of 4 option strings (A..D). */
    @Column(name = "options", columnDefinition = "jsonb")
    private String options;

    /** JSON array of 4 Hindi option strings (A..D); null when not translated. */
    @Column(name = "options_hi", columnDefinition = "jsonb")
    private String optionsHi;

    @Column(name = "answer", nullable = false, length = 1)
    private String answer;

    @Column(name = "explanation_en", columnDefinition = "TEXT")
    private String explanationEn;

    @Column(name = "explanation_hi", columnDefinition = "TEXT")
    private String explanationHi;

    /** OFFICIAL_PYQ | DOCUMENTED_PYQ | MEMORY_BASED | OPEN_SOURCE | ORIGINAL */
    @Column(name = "source_type", length = 30)
    private String sourceType = "ORIGINAL";

    @Column(name = "source_ref")
    private String sourceRef;

    @Column(name = "source_url")
    private String sourceUrl;

    @Column(name = "licence")
    private String licence;

    /** VERIFIED | AUTHORED | UNVERIFIED | DISPUTED */
    @Column(name = "verification_status", length = 20)
    private String verificationStatus = "UNVERIFIED";

    @Column(name = "exam_year")
    private Integer examYear;

    @Column(name = "shift", length = 60)
    private String shift;

    /** SHA-256 of lower-cased, trimmed prompt_en — exact-duplicate guard. */
    @Column(name = "content_hash", unique = true)
    private String contentHash;

    @CreatedDate
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}

package com.learnhub.repository;

import com.learnhub.entity.SscQuestion;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SscQuestionRepository extends JpaRepository<SscQuestion, Long> {

    /** Pool of questions eligible for tests (authored/verified only). */
    List<SscQuestion> findByVerificationStatusIn(Collection<String> statuses);

    Optional<SscQuestion> findByContentHash(String contentHash);

    List<SscQuestion> findByIdIn(Collection<Long> ids);

    /** Admin listing with optional filters (null = no filter). */
    @Query("select q from SscQuestion q where "
            + "(:subject is null or q.subject = :subject) and "
            + "(:chapter is null or q.chapter = :chapter) and "
            + "(:verification is null or q.verificationStatus = :verification)")
    Page<SscQuestion> search(@Param("subject") String subject,
                             @Param("chapter") String chapter,
                             @Param("verification") String verification,
                             Pageable pageable);
}

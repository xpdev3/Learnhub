package com.learnhub.repository;

import com.learnhub.entity.SscBookmark;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface SscBookmarkRepository extends JpaRepository<SscBookmark, Long> {

    List<SscBookmark> findByUserIdOrderByIdDesc(Long userId);

    boolean existsByUserIdAndQuestionId(Long userId, Long questionId);

    void deleteByUserIdAndQuestionId(Long userId, Long questionId);

    List<SscBookmark> findByUserIdAndQuestionIdIn(Long userId, Collection<Long> questionIds);

    long countByUserId(Long userId);
}

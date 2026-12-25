package com.learnhub.repository;

import com.learnhub.entity.SscAttempt;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SscAttemptRepository extends JpaRepository<SscAttempt, Long> {

    List<SscAttempt> findByUserIdOrderByStartedAtDesc(Long userId);

    List<SscAttempt> findByUserIdAndStatusOrderByStartedAtDesc(Long userId, String status);

    long countByUserIdAndStatus(Long userId, String status);
}

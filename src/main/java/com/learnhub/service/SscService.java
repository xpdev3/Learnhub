package com.learnhub.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.learnhub.dto.request.SscCreateAttemptRequest;
import com.learnhub.dto.request.SscExamUpdateRequest;
import com.learnhub.dto.request.SscProgressRequest;
import com.learnhub.dto.request.SscQuestionRequest;
import com.learnhub.dto.request.SscSubmitRequest;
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
import com.learnhub.entity.SscAttempt;
import com.learnhub.entity.SscBookmark;
import com.learnhub.entity.SscExam;
import com.learnhub.entity.SscQuestion;
import com.learnhub.exception.BadRequestException;
import com.learnhub.exception.DuplicateResourceException;
import com.learnhub.exception.ResourceNotFoundException;
import com.learnhub.repository.SscAttemptRepository;
import com.learnhub.repository.SscBookmarkRepository;
import com.learnhub.repository.SscExamRepository;
import com.learnhub.repository.SscQuestionRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;

/**
 * Business logic for the SSC Mock Test Centre. Mirrors the Supabase Edge
 * Function implementation (supabase/functions/api/index.ts) so the Java
 * backend and the hosted Edge backend expose identical behaviour:
 * server-side sampling from one shared question bank, autosave/resume,
 * server-side grading with negative marking, bookmarks, per-student
 * analytics and the admin question-bank import pipeline.
 */
@Service
public class SscService {

    private static final List<String> LETTERS = List.of("A", "B", "C", "D");
    private static final List<String> DIFFICULTIES = List.of("EASY", "MEDIUM", "HARD");
    private static final List<String> SOURCE_TYPES = List.of("OFFICIAL_PYQ", "DOCUMENTED_PYQ", "MEMORY_BASED", "OPEN_SOURCE", "ORIGINAL");
    private static final List<String> VERIFICATIONS = List.of("VERIFIED", "AUTHORED", "UNVERIFIED", "DISPUTED");
    private static final List<String> TESTABLE = List.of("AUTHORED", "VERIFIED");

    private final SscExamRepository examRepo;
    private final SscQuestionRepository questionRepo;
    private final SscAttemptRepository attemptRepo;
    private final SscBookmarkRepository bookmarkRepo;
    private final ObjectMapper mapper;

    public SscService(SscExamRepository examRepo, SscQuestionRepository questionRepo,
                      SscAttemptRepository attemptRepo, SscBookmarkRepository bookmarkRepo,
                      ObjectMapper mapper) {
        this.examRepo = examRepo;
        this.questionRepo = questionRepo;
        this.attemptRepo = attemptRepo;
        this.bookmarkRepo = bookmarkRepo;
        this.mapper = mapper;
    }

    // ---------------------------------------------------------------- exams

    public List<SscExamResponse> listExams() {
        return examRepo.findAll(Sort.by("id")).stream().map(this::examJson).toList();
    }

    @Transactional
    public SscExamResponse updateExam(String code, SscExamUpdateRequest req) {
        SscExam exam = examRepo.findByCode(code)
                .orElseThrow(() -> new ResourceNotFoundException("Exam not found: " + code));
        if (req.name() != null) exam.setName(req.name());
        if (req.patternNote() != null) exam.setPatternNote(req.patternNote());
        if (req.config() != null) exam.setConfig(toJson(req.config()));
        return examJson(examRepo.save(exam));
    }

    public SscChaptersResponse chapters(String examCode, String subject) {
        List<SscQuestion> pool = pool(examCode, subject, null, null, null);
        Map<String, Map<String, Map<String, Long>>> nested = new TreeMap<>();
        for (SscQuestion q : pool) {
            nested.computeIfAbsent(orDash(q.getSubject()), k -> new TreeMap<>())
                    .computeIfAbsent(orDash(q.getChapter()), k -> new TreeMap<>())
                    .merge(orDash(q.getTopic()), 1L, Long::sum);
        }
        List<SscChaptersResponse.SubjectEntry> subjects = new ArrayList<>();
        for (var se : nested.entrySet()) {
            List<SscChaptersResponse.ChapterEntry> chapters = new ArrayList<>();
            long total = 0;
            for (var ce : se.getValue().entrySet()) {
                long count = ce.getValue().values().stream().mapToLong(Long::longValue).sum();
                total += count;
                List<SscChaptersResponse.TopicEntry> topics = ce.getValue().entrySet().stream()
                        .map(t -> new SscChaptersResponse.TopicEntry(t.getKey(), t.getValue())).toList();
                chapters.add(new SscChaptersResponse.ChapterEntry(ce.getKey(), count, topics));
            }
            subjects.add(new SscChaptersResponse.SubjectEntry(se.getKey(), total, chapters));
        }
        return new SscChaptersResponse(subjects);
    }

    // ---------------------------------------------------------------- attempts

    @Transactional
    public SscAttemptDetailResponse createAttempt(Long userId, SscCreateAttemptRequest req) {
        Sampled s = sample(userId, req);
        List<Long> ids = s.questions.stream().map(SscQuestion::getId).toList();
        Map<String, Object> cfg = new LinkedHashMap<>();
        cfg.put("marksPerQuestion", s.marksPer);
        cfg.put("negative", s.negative);
        cfg.put("paperName", s.paperName);
        cfg.put("sectionalMinutes", s.sectionalMinutes);
        cfg.put("examName", s.exam == null ? null : s.exam.getName());
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("config", cfg);

        SscAttempt a = new SscAttempt();
        a.setUserId(userId);
        a.setExamCode(s.examCode);
        a.setTestKind(s.kind);
        a.setMode(s.mode);
        a.setTitle(s.title);
        a.setStatus("IN_PROGRESS");
        a.setQuestionIds(toJson(ids));
        a.setResponses("{}");
        a.setMarked("[]");
        a.setVisited("[]");
        a.setTimeSpent("{}");
        a.setSubjectFilter(req.subject());
        a.setChapterFilter(req.chapter());
        a.setDurationSeconds(Math.max(60, s.durationMinutes * 60));
        a.setTotalQuestions(ids.size());
        a.setSummary(toJson(summary));
        a = attemptRepo.save(a);
        boolean reveal = "PRACTICE".equals(s.mode);
        return new SscAttemptDetailResponse(attemptJson(a),
                s.questions.stream().map(q -> questionJson(q, reveal)).toList(),
                List.of(), bookmarkedIds(userId, ids));
    }

    public List<SscAttemptResponse> myAttempts(Long userId) {
        return attemptRepo.findByUserIdOrderByStartedAtDesc(userId).stream().map(this::attemptJson).toList();
    }

    public SscAttemptDetailResponse getAttempt(Long userId, boolean isAdmin, Long id) {
        SscAttempt a = mustAttempt(id);
        if (!isAdmin && !a.getUserId().equals(userId)) {
            throw new AccessDeniedException("You can only open your own attempts");
        }
        boolean reveal = "SUBMITTED".equals(a.getStatus()) || "PRACTICE".equals(a.getMode());
        List<SscQuestion> qs = materialize(parseLongList(a.getQuestionIds()));
        List<SscAttemptDetailResponse.ReviewItem> results = "SUBMITTED".equals(a.getStatus()) ? reviewOf(a) : List.of();
        return new SscAttemptDetailResponse(attemptJson(a),
                qs.stream().map(q -> questionJson(q, reveal)).toList(), results,
                bookmarkedIds(a.getUserId(), parseLongList(a.getQuestionIds())));
    }

    @Transactional
    public SscAttemptResponse saveProgress(Long userId, Long id, SscProgressRequest req) {
        SscAttempt a = mustAttempt(id);
        if (!a.getUserId().equals(userId)) throw new BadRequestException("You can only save your own attempts");
        if (!"IN_PROGRESS".equals(a.getStatus())) throw new BadRequestException("This attempt is already submitted");
        applyProgress(a, req.responses(), req.marked(), req.visited(), req.timeSpent());
        return attemptJson(attemptRepo.save(a));
    }

    @Transactional
    public SscAttemptDetailResponse submit(Long userId, Long id, SscSubmitRequest req) {
        SscAttempt a = mustAttempt(id);
        if (!a.getUserId().equals(userId)) throw new BadRequestException("You can only submit your own attempts");
        List<Long> ids = parseLongList(a.getQuestionIds());
        List<SscQuestion> qs = materialize(ids);
        if ("SUBMITTED".equals(a.getStatus())) {
            return new SscAttemptDetailResponse(attemptJson(a),
                    qs.stream().map(q -> questionJson(q, true)).toList(), reviewOf(a),
                    bookmarkedIds(userId, ids));
        }
        if (req.responses() != null || req.timeSpent() != null || req.marked() != null || req.visited() != null) {
            applyProgress(a, req.responses(), req.marked(), req.visited(), req.timeSpent());
        }
        Grade g = grade(a, qs);
        long clientUsed = parseLongMap(a.getTimeSpent()).values().stream().mapToLong(Long::longValue).sum();
        long wallUsed = a.getStartedAt() == null ? 0 : Math.max(0, Instant.now().getEpochSecond() - a.getStartedAt().getEpochSecond());
        Map<String, Object> summary = readMap(a.getSummary());
        summary.put("bySubject", g.bySubject);
        summary.put("byChapter", g.byChapter);
        summary.put("review", g.reviewMaps);
        summary.put("timeUsedSeconds", clientUsed > 0 ? clientUsed : wallUsed);
        a.setSummary(toJson(summary));
        a.setStatus("SUBMITTED");
        a.setSubmittedAt(Instant.now());
        a.setScore(g.score);
        a.setMaxScore(g.maxScore);
        a.setCorrectCount(g.correct);
        a.setIncorrectCount(g.incorrect);
        a.setSkippedCount(g.skipped);
        a.setAccuracy(g.accuracy);
        a.setNegativeMarks(g.negativeMarks);
        a = attemptRepo.save(a);
        return new SscAttemptDetailResponse(attemptJson(a),
                qs.stream().map(q -> questionJson(q, true)).toList(), g.reviewItems,
                bookmarkedIds(userId, ids));
    }

    // ---------------------------------------------------------------- bookmarks

    public List<SscBookmarkItemResponse> bookmarks(Long userId) {
        List<SscBookmark> bms = bookmarkRepo.findByUserIdOrderByIdDesc(userId);
        Map<Long, SscQuestion> byId = new HashMap<>();
        materialize(bms.stream().map(SscBookmark::getQuestionId).toList())
                .forEach(q -> byId.put(q.getId(), q));
        List<SscBookmarkItemResponse> out = new ArrayList<>();
        for (SscBookmark b : bms) {
            SscQuestion q = byId.get(b.getQuestionId());
            if (q != null) out.add(new SscBookmarkItemResponse(b.getQuestionId(), b.getCreatedAt(), questionJson(q, false)));
        }
        return out;
    }

    @Transactional
    public void addBookmark(Long userId, Long questionId) {
        if (!questionRepo.existsById(questionId)) {
            throw new ResourceNotFoundException("Question not found: " + questionId);
        }
        if (!bookmarkRepo.existsByUserIdAndQuestionId(userId, questionId)) {
            SscBookmark b = new SscBookmark();
            b.setUserId(userId);
            b.setQuestionId(questionId);
            bookmarkRepo.save(b);
        }
    }

    @Transactional
    public void removeBookmark(Long userId, Long questionId) {
        bookmarkRepo.deleteByUserIdAndQuestionId(userId, questionId);
    }

    // ---------------------------------------------------------------- stats

    public SscStatsResponse stats(Long userId) {
        List<SscAttempt> mine = attemptRepo.findByUserIdOrderByStartedAtDesc(userId);
        List<SscAttempt> submitted = mine.stream().filter(a -> "SUBMITTED".equals(a.getStatus())).toList();
        List<SscAttempt> inProgress = mine.stream().filter(a -> "IN_PROGRESS".equals(a.getStatus())).toList();
        BigDecimal avg = null;
        if (!submitted.isEmpty()) {
            BigDecimal sum = submitted.stream().map(a -> a.getAccuracy() == null ? BigDecimal.ZERO : a.getAccuracy())
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            avg = sum.divide(BigDecimal.valueOf(submitted.size()), 2, RoundingMode.HALF_UP);
        }
        Map<String, long[]> agg = new HashMap<>(); // chapterKey -> [attempted, correct]
        for (SscAttempt a : submitted) {
            JsonNode byChapter = readTree(a.getSummary()).path("byChapter");
            if (!byChapter.isObject()) continue;
            byChapter.fields().forEachRemaining(e -> {
                long[] cur = agg.computeIfAbsent(e.getKey(), k -> new long[]{0, 0});
                cur[0] += e.getValue().path("attempted").asLong(0);
                cur[1] += e.getValue().path("correct").asLong(0);
            });
        }
        List<SscStatsResponse.WeakChapter> weak = agg.entrySet().stream()
                .filter(e -> e.getValue()[0] >= 3)
                .map(e -> {
                    String[] parts = e.getKey().split(" · ", 2);
                    BigDecimal acc = BigDecimal.valueOf(e.getValue()[1]).multiply(BigDecimal.valueOf(100))
                            .divide(BigDecimal.valueOf(Math.max(1, e.getValue()[0])), 2, RoundingMode.HALF_UP);
                    return new SscStatsResponse.WeakChapter(parts[0], parts.length > 1 ? parts[1] : e.getKey(),
                            e.getValue()[0], e.getValue()[1], acc);
                })
                .filter(w -> w.accuracy().compareTo(BigDecimal.valueOf(60)) < 0)
                .sorted((x, y) -> x.accuracy().compareTo(y.accuracy()))
                .limit(8).toList();
        long tc = submitted.stream().mapToLong(a -> a.getCorrectCount() == null ? 0 : a.getCorrectCount()).sum();
        long ti = submitted.stream().mapToLong(a -> a.getIncorrectCount() == null ? 0 : a.getIncorrectCount()).sum();
        long ts = submitted.stream().mapToLong(a -> a.getSkippedCount() == null ? 0 : a.getSkippedCount()).sum();
        return new SscStatsResponse(mine.size(), submitted.size(), inProgress.size(), avg, tc, ti, ts,
                bookmarkRepo.countByUserId(userId),
                inProgress.stream().map(a -> new SscStatsResponse.InProgressItem(a.getId(), a.getTitle(),
                        a.getExamCode(), a.getTestKind(), a.getMode(), a.getTotalQuestions(), a.getStartedAt())).toList(),
                submitted.stream().limit(10).map(this::attemptJson).toList(), weak);
    }

    // ---------------------------------------------------------------- admin

    public SscAdminStatsResponse adminStats() {
        Map<String, Long> bySubject = new HashMap<>();
        Map<String, Long> byVerification = new HashMap<>();
        for (SscQuestion q : questionRepo.findAll()) {
            bySubject.merge(q.getSubject(), 1L, Long::sum);
            byVerification.merge(q.getVerificationStatus(), 1L, Long::sum);
        }
        return new SscAdminStatsResponse(questionRepo.count(), bySubject, byVerification,
                attemptRepo.count(), submittedCount());
    }

    private long submittedCount() {
        long n = 0;
        for (SscAttempt a : attemptRepo.findAll()) if ("SUBMITTED".equals(a.getStatus())) n++;
        return n;
    }

    public SscAdminQuestionsResponse adminQuestions(String subject, String chapter, String verification, int page, int pageSize) {
        int p = Math.max(1, page);
        int size = Math.min(200, Math.max(1, pageSize));
        Page<SscQuestion> result = questionRepo.search(blankToNull(subject), blankToNull(chapter), blankToNull(verification),
                PageRequest.of(p - 1, size, Sort.Direction.DESC, "id"));
        return new SscAdminQuestionsResponse(result.getTotalElements(), p, size,
                result.getContent().stream().map(q -> questionJson(q, true)).toList());
    }

    @Transactional
    public SscQuestionResponse adminCreateQuestion(SscQuestionRequest req) {
        Built built = buildQuestion(req);
        if (built.error != null) throw new BadRequestException(built.error);
        String hash = contentHash(built.question.getPromptEn());
        if (questionRepo.findByContentHash(hash).isPresent()) {
            throw new DuplicateResourceException("An identical question already exists (duplicate content hash)");
        }
        built.question.setContentHash(hash);
        return questionJson(questionRepo.save(built.question), true);
    }

    @Transactional
    public SscImportResponse adminImport(List<SscQuestionRequest> items) {
        if (items == null) throw new BadRequestException("Send { questions: [...] }");
        List<SscImportResponse.ImportError> errors = new ArrayList<>();
        List<SscQuestion> prepared = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < items.size(); i++) {
            Built built = buildQuestion(items.get(i));
            if (built.error != null) {
                errors.add(new SscImportResponse.ImportError(i, built.error));
                continue;
            }
            String hash = contentHash(built.question.getPromptEn());
            if (!seen.add(hash)) {
                errors.add(new SscImportResponse.ImportError(i, "duplicate within payload"));
                continue;
            }
            built.question.setContentHash(hash);
            prepared.add(built.question);
        }
        int skippedExisting = 0;
        List<SscQuestion> fresh = new ArrayList<>();
        for (SscQuestion q : prepared) {
            if (questionRepo.findByContentHash(q.getContentHash()).isPresent()) skippedExisting++;
            else fresh.add(q);
        }
        int inserted = fresh.isEmpty() ? 0 : questionRepo.saveAll(fresh).size();
        return new SscImportResponse(inserted, skippedExisting + errors.size(), errors);
    }

    @Transactional
    public SscQuestionResponse adminVerify(Long id, String status) {
        String st = status == null ? "" : status.trim().toUpperCase();
        if (!VERIFICATIONS.contains(st)) {
            throw new BadRequestException("verificationStatus must be one of " + String.join(", ", VERIFICATIONS));
        }
        SscQuestion q = questionRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Question not found: " + id));
        q.setVerificationStatus(st);
        return questionJson(questionRepo.save(q), true);
    }

    @Transactional
    public void adminDeleteQuestion(Long id) {
        if (!questionRepo.existsById(id)) throw new ResourceNotFoundException("Question not found: " + id);
        questionRepo.deleteById(id);
    }

    // ---------------------------------------------------------------- sampling

    private record Sampled(String kind, String mode, SscExam exam, String examCode, List<SscQuestion> questions,
                           BigDecimal marksPer, BigDecimal negative, int durationMinutes,
                           Integer sectionalMinutes, String paperName, String title) {
    }

    private Sampled sample(Long userId, SscCreateAttemptRequest req) {
        String kind = req.testKind() == null || req.testKind().isBlank() ? "CUSTOM" : req.testKind().trim().toUpperCase();
        String mode = "PRACTICE".equalsIgnoreCase(req.mode() == null ? "" : req.mode()) ? "PRACTICE" : "EXAM";
        String examCode = req.examCode() == null || req.examCode().isBlank() ? null : req.examCode().trim().toUpperCase();
        SscExam exam = null;
        if (examCode != null) {
            final String code = examCode;
            exam = examRepo.findByCode(code).orElseThrow(() -> new ResourceNotFoundException("Exam not found: " + code));
        }
        JsonNode papers = exam == null ? mapper.createArrayNode() : readTree(exam.getConfig()).path("papers");
        BigDecimal marksPer = req.marksPerQuestion();
        BigDecimal negative = req.negative();
        int durationMinutes = req.durationMinutes() == null ? 0 : req.durationMinutes();
        Integer sectionalMinutes = null;
        String paperName = null;
        List<SscQuestion> questions = new ArrayList<>();

        if ("MOCK".equals(kind)) {
            if (exam == null) throw new BadRequestException("Please choose an exam for a full-length mock");
            int idx = req.paperIndex() == null ? 0 : req.paperIndex();
            JsonNode paper = papers.isArray() && papers.size() > idx ? papers.get(idx)
                    : (papers.isArray() && papers.size() > 0 ? papers.get(0) : null);
            if (paper == null) throw new BadRequestException("No paper pattern configured for " + examCode);
            paperName = textOrNull(paper.path("name"));
            if (marksPer == null || marksPer.signum() <= 0) marksPer = decimalOr(paper.path("marksPerQuestion"), BigDecimal.valueOf(2));
            if (negative == null || negative.signum() < 0) negative = decimalOr(paper.path("negative"), BigDecimal.ZERO);
            if (durationMinutes <= 0) durationMinutes = (int) paper.path("durationMinutes").asLong(60);
            if (paper.hasNonNull("sectionalMinutes")) sectionalMinutes = paper.path("sectionalMinutes").asInt();
            JsonNode sections = paper.path("sections");
            long planned = 0;
            if (sections.isArray()) for (JsonNode s : sections) planned += s.path("questions").asLong(0);
            if (sections.isArray()) {
                for (JsonNode sec : sections) {
                    List<SscQuestion> pool = pool(examCode, textOrNull(sec.path("subject")), null, null, null);
                    long want = sec.path("questions").asLong(0);
                    if (req.count() != null && planned > 0) want = Math.round(req.count() * (double) want / planned);
                    shuffle(pool);
                    questions.addAll(pool.subList(0, (int) Math.min(want, pool.size())));
                }
            }
        } else if ("INCORRECT".equals(kind)) {
            Set<Long> seen = new LinkedHashSet<>();
            for (SscAttempt a : attemptRepo.findByUserIdAndStatusOrderByStartedAtDesc(userId, "SUBMITTED")) {
                JsonNode review = readTree(a.getSummary()).path("review");
                if (!review.isArray()) continue;
                for (JsonNode r : review) {
                    if (!r.path("selected").isNull() && !r.path("correct").asBoolean(false)) seen.add(r.path("questionId").asLong());
                }
            }
            List<SscQuestion> pool = filterExam(materialize(new ArrayList<>(seen)), examCode);
            questions = req.count() != null ? new ArrayList<>(pool.subList(0, Math.min(req.count(), pool.size()))) : pool;
            if (marksPer == null || marksPer.signum() <= 0) marksPer = firstPaperDecimal(papers, "marksPerQuestion", BigDecimal.valueOf(2));
            if (negative == null || negative.signum() < 0) negative = firstPaperDecimal(papers, "negative", BigDecimal.ZERO);
            if (durationMinutes <= 0) durationMinutes = Math.max(5, questions.size());
        } else if ("BOOKMARK".equals(kind)) {
            List<Long> ids = bookmarkRepo.findByUserIdOrderByIdDesc(userId).stream().map(SscBookmark::getQuestionId).toList();
            List<SscQuestion> pool = filterExam(materialize(ids), examCode);
            shuffle(pool);
            questions = req.count() != null ? pool.subList(0, Math.min(req.count(), pool.size())) : pool;
            if (marksPer == null || marksPer.signum() <= 0) marksPer = firstPaperDecimal(papers, "marksPerQuestion", BigDecimal.valueOf(2));
            if (negative == null || negative.signum() < 0) negative = firstPaperDecimal(papers, "negative", BigDecimal.ZERO);
            if (durationMinutes <= 0) durationMinutes = Math.max(5, questions.size());
        } else {
            List<SscQuestion> pool = pool(examCode, req.subject(), req.chapter(), req.topic(), req.difficulty());
            shuffle(pool);
            int want = req.count() == null ? 25 : req.count();
            questions = new ArrayList<>(pool.subList(0, Math.min(want, pool.size())));
            if (marksPer == null || marksPer.signum() <= 0) marksPer = firstPaperDecimal(papers, "marksPerQuestion", BigDecimal.valueOf(2));
            if (negative == null || negative.signum() < 0) negative = firstPaperDecimal(papers, "negative", BigDecimal.ZERO);
            if (durationMinutes <= 0) durationMinutes = Math.max(5, questions.size());
        }
        if (questions.isEmpty()) {
            throw new BadRequestException("No questions are available for this selection yet — the bank for this exam/subject/chapter is still being built. Try another combination.");
        }
        String title;
        if (req.title() != null && !req.title().isBlank()) title = req.title();
        else if ("MOCK".equals(kind)) title = exam.getName() + " — " + (paperName == null ? "Full Mock" : paperName);
        else if ("INCORRECT".equals(kind)) title = "Re-attempt incorrect questions";
        else if ("BOOKMARK".equals(kind)) title = "Bookmark practice";
        else if ("DIFFICULTY".equals(kind)) title = (req.difficulty() == null ? "Mixed" : req.difficulty().trim().toUpperCase()) + " difficulty drill";
        else {
            List<String> parts = new ArrayList<>();
            if (!isBlank(req.subject())) parts.add(req.subject());
            if (!isBlank(req.chapter())) parts.add(req.chapter());
            if (!isBlank(req.topic())) parts.add(req.topic());
            title = String.join(" · ", parts) + " test";
        }
        return new Sampled(kind, mode, exam, examCode, questions, marksPer, negative, durationMinutes, sectionalMinutes, paperName, title);
    }

    private List<SscQuestion> pool(String examCode, String subject, String chapter, String topic, String difficulty) {
        List<SscQuestion> all = questionRepo.findByVerificationStatusIn(TESTABLE);
        List<SscQuestion> out = new ArrayList<>();
        for (SscQuestion q : all) {
            if (examCode != null && !examTokens(q).contains(examCode)) continue;
            if (!isBlank(subject) && !subject.equalsIgnoreCase(q.getSubject())) continue;
            if (!isBlank(chapter) && !chapter.equalsIgnoreCase(nullToEmpty(q.getChapter()))) continue;
            if (!isBlank(topic) && !topic.equalsIgnoreCase(nullToEmpty(q.getTopic()))) continue;
            if (!isBlank(difficulty) && !difficulty.equalsIgnoreCase(q.getDifficulty())) continue;
            out.add(q);
        }
        return out;
    }

    private List<SscQuestion> filterExam(List<SscQuestion> pool, String examCode) {
        if (examCode == null) return pool;
        List<SscQuestion> out = new ArrayList<>();
        for (SscQuestion q : pool) if (examTokens(q).contains(examCode)) out.add(q);
        return out;
    }

    private Set<String> examTokens(SscQuestion q) {
        Set<String> tokens = new HashSet<>();
        if (q.getExamCodes() != null) {
            for (String t : q.getExamCodes().split(",")) tokens.add(t.trim().toUpperCase());
        }
        return tokens;
    }

    private List<SscQuestion> materialize(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        Map<Long, SscQuestion> byId = new HashMap<>();
        questionRepo.findByIdIn(ids).forEach(q -> byId.put(q.getId(), q));
        List<SscQuestion> out = new ArrayList<>();
        for (Long id : ids) {
            SscQuestion q = byId.get(id);
            if (q != null) out.add(q);
        }
        return out;
    }

    private void shuffle(List<SscQuestion> list) {
        java.util.Collections.shuffle(list, new Random());
    }

    // ---------------------------------------------------------------- grading

    private record Grade(BigDecimal score, BigDecimal maxScore, int correct, int incorrect, int skipped,
                         BigDecimal accuracy, BigDecimal negativeMarks,
                         Map<String, Object> bySubject, Map<String, Object> byChapter,
                         List<Map<String, Object>> reviewMaps,
                         List<SscAttemptDetailResponse.ReviewItem> reviewItems) {
    }

    private Grade grade(SscAttempt a, List<SscQuestion> qs) {
        JsonNode cfg = readTree(a.getSummary()).path("config");
        BigDecimal marksPer = decimalOr(cfg.path("marksPerQuestion"), BigDecimal.valueOf(2));
        BigDecimal negative = decimalOr(cfg.path("negative"), BigDecimal.ZERO);
        Map<String, String> responses = parseStringMap(a.getResponses());
        Map<String, Long> timeSpent = parseLongMap(a.getTimeSpent());
        int correct = 0, incorrect = 0, skipped = 0;
        Map<String, Map<String, Long>> bySubject = new LinkedHashMap<>();
        Map<String, Map<String, Long>> byChapter = new LinkedHashMap<>();
        List<Map<String, Object>> reviewMaps = new ArrayList<>();
        List<SscAttemptDetailResponse.ReviewItem> reviewItems = new ArrayList<>();
        for (SscQuestion q : qs) {
            String raw = responses.get(String.valueOf(q.getId()));
            String sel = raw == null || raw.isBlank() ? null : raw.trim().toUpperCase();
            boolean ok = sel != null && sel.equals(q.getAnswer() == null ? "" : q.getAnswer().trim().toUpperCase());
            if (sel == null) skipped++; else if (ok) correct++; else incorrect++;
            stampBucket(bySubject, orDash(q.getSubject()), sel, ok);
            stampBucket(byChapter, orDash(q.getSubject()) + " · " + orDash(q.getChapter()), sel, ok);
            long spent = timeSpent.getOrDefault(String.valueOf(q.getId()), 0L);
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("questionId", q.getId());
            r.put("subject", q.getSubject());
            r.put("chapter", q.getChapter());
            r.put("topic", q.getTopic());
            r.put("difficulty", q.getDifficulty());
            r.put("selected", sel);
            r.put("answer", q.getAnswer());
            r.put("correct", ok);
            r.put("timeSpent", spent);
            reviewMaps.add(r);
            reviewItems.add(new SscAttemptDetailResponse.ReviewItem(q.getId(), q.getSubject(), q.getChapter(),
                    q.getTopic(), q.getDifficulty(), sel, q.getAnswer(), ok, spent));
        }
        int attempted = correct + incorrect;
        BigDecimal accuracy = attempted == 0 ? BigDecimal.ZERO.setScale(2)
                : BigDecimal.valueOf(correct).multiply(BigDecimal.valueOf(100))
                        .divide(BigDecimal.valueOf(attempted), 2, RoundingMode.HALF_UP);
        BigDecimal score = marksPer.multiply(BigDecimal.valueOf(correct))
                .subtract(negative.multiply(BigDecimal.valueOf(incorrect))).setScale(2, RoundingMode.HALF_UP);
        BigDecimal maxScore = marksPer.multiply(BigDecimal.valueOf(qs.size())).setScale(2, RoundingMode.HALF_UP);
        BigDecimal negMarks = negative.multiply(BigDecimal.valueOf(incorrect)).setScale(2, RoundingMode.HALF_UP);
        return new Grade(score, maxScore, correct, incorrect, skipped, accuracy, negMarks,
                widen(bySubject), widen(byChapter), reviewMaps, reviewItems);
    }

    private void stampBucket(Map<String, Map<String, Long>> buckets, String key, String sel, boolean ok) {
        Map<String, Long> b = buckets.computeIfAbsent(key, k -> {
            Map<String, Long> m = new LinkedHashMap<>();
            m.put("total", 0L); m.put("attempted", 0L); m.put("correct", 0L); m.put("incorrect", 0L); m.put("skipped", 0L);
            return m;
        });
        b.merge("total", 1L, Long::sum);
        if (sel == null) b.merge("skipped", 1L, Long::sum);
        else {
            b.merge("attempted", 1L, Long::sum);
            b.merge(ok ? "correct" : "incorrect", 1L, Long::sum);
        }
    }

    private Map<String, Object> widen(Map<String, Map<String, Long>> src) {
        Map<String, Object> out = new LinkedHashMap<>();
        src.forEach((k, v) -> out.put(k, new LinkedHashMap<>(v)));
        return out;
    }

    private List<SscAttemptDetailResponse.ReviewItem> reviewOf(SscAttempt a) {
        JsonNode review = readTree(a.getSummary()).path("review");
        List<SscAttemptDetailResponse.ReviewItem> out = new ArrayList<>();
        if (review.isArray()) {
            for (JsonNode r : review) {
                out.add(new SscAttemptDetailResponse.ReviewItem(
                        r.path("questionId").asLong(0),
                        textOrNull(r.path("subject")), textOrNull(r.path("chapter")),
                        textOrNull(r.path("topic")), textOrNull(r.path("difficulty")),
                        textOrNull(r.path("selected")), textOrNull(r.path("answer")),
                        r.path("correct").asBoolean(false), r.path("timeSpent").asLong(0)));
            }
        }
        return out;
    }

    private void applyProgress(SscAttempt a, Map<String, String> responses, List<Long> marked,
                               List<Long> visited, Map<String, Long> timeSpent) {
        Set<Long> valid = new HashSet<>(parseLongList(a.getQuestionIds()));
        if (responses != null) {
            Map<String, String> clean = new LinkedHashMap<>();
            for (var e : responses.entrySet()) {
                Long id = tryLong(e.getKey());
                if (id == null || !valid.contains(id)) continue;
                String v = e.getValue() == null ? null : e.getValue().trim().toUpperCase();
                clean.put(String.valueOf(id), v != null && LETTERS.contains(v) ? v : null);
            }
            a.setResponses(toJson(clean));
        }
        if (marked != null) a.setMarked(toJson(cleanIds(marked, valid)));
        if (visited != null) a.setVisited(toJson(cleanIds(visited, valid)));
        if (timeSpent != null) {
            Map<String, Long> clean = new LinkedHashMap<>();
            for (var e : timeSpent.entrySet()) {
                Long id = tryLong(e.getKey());
                if (id == null || !valid.contains(id)) continue;
                clean.put(String.valueOf(id), Math.max(0, e.getValue() == null ? 0 : e.getValue()));
            }
            a.setTimeSpent(toJson(clean));
        }
    }

    private List<Long> cleanIds(List<Long> ids, Set<Long> valid) {
        List<Long> out = new ArrayList<>();
        Set<Long> seen = new HashSet<>();
        for (Long id : ids) if (id != null && valid.contains(id) && seen.add(id)) out.add(id);
        return out;
    }

    // ---------------------------------------------------------------- mapping

    private SscExamResponse examJson(SscExam e) {
        return new SscExamResponse(e.getId(), e.getCode(), e.getName(), e.getConductingBody(),
                e.getPatternNote(), readTree(e.getConfig()), e.getCreatedAt());
    }

    private SscQuestionResponse questionJson(SscQuestion q, boolean reveal) {
        return new SscQuestionResponse(q.getId(), q.getExamCodes(), q.getSubject(), q.getChapter(), q.getTopic(),
                q.getDifficulty(), q.getPromptEn(), q.getPromptHi(), parseOptions(q.getOptions()), q.getOptionsHi() == null ? null : parseOptions(q.getOptionsHi()),
                reveal ? q.getAnswer() : null,
                reveal ? q.getExplanationEn() : null,
                reveal ? q.getExplanationHi() : null,
                reveal ? q.getSourceType() : null,
                reveal ? q.getSourceRef() : null,
                reveal ? q.getSourceUrl() : null,
                reveal ? q.getLicence() : null,
                reveal ? q.getVerificationStatus() : null,
                reveal ? q.getExamYear() : null,
                reveal ? q.getShift() : null);
    }

    private SscAttemptResponse attemptJson(SscAttempt a) {
        JsonNode summary = readTree(a.getSummary());
        Long used = summary.hasNonNull("timeUsedSeconds") ? summary.path("timeUsedSeconds").asLong() : null;
        return new SscAttemptResponse(a.getId(), a.getExamCode(), a.getTestKind(), a.getMode(), a.getTitle(), a.getStatus(),
                parseLongList(a.getQuestionIds()), parseStringMap(a.getResponses()), parseLongList(a.getMarked()),
                parseLongList(a.getVisited()), parseLongMap(a.getTimeSpent()), a.getSubjectFilter(), a.getChapterFilter(),
                a.getDurationSeconds(), a.getTotalQuestions(), a.getScore(), a.getMaxScore(), a.getCorrectCount(),
                a.getIncorrectCount(), a.getSkippedCount(), a.getAccuracy(), a.getNegativeMarks(), used,
                summary.isNull() ? null : summary, a.getStartedAt(), a.getSubmittedAt(), a.getUpdatedAt());
    }

    private List<Long> bookmarkedIds(Long userId, List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        return bookmarkRepo.findByUserIdAndQuestionIdIn(userId, ids).stream().map(SscBookmark::getQuestionId).toList();
    }

    private SscAttempt mustAttempt(Long id) {
        return attemptRepo.findById(id).orElseThrow(() -> new ResourceNotFoundException("Attempt not found: " + id));
    }

    // ---------------------------------------------------------------- question building

    private static class Built {
        SscQuestion question;
        String error;
    }

    private Built buildQuestion(SscQuestionRequest req) {
        Built b = new Built();
        if (req == null || req.promptEn() == null || req.promptEn().isBlank()) {
            b.error = "promptEn is required";
            return b;
        }
        if (req.options() == null || req.options().size() != 4 || req.options().stream().anyMatch(o -> o == null || o.isBlank())) {
            b.error = "options must be 4 non-empty strings";
            return b;
        }
        if (req.optionsHi() != null && (req.optionsHi().size() != 4 || req.optionsHi().stream().anyMatch(o -> o == null || o.isBlank()))) {
            b.error = "optionsHi must be 4 non-empty strings when provided";
            return b;
        }
        String answer = req.answer() == null ? "" : req.answer().trim().toUpperCase();
        if (!LETTERS.contains(answer)) {
            b.error = "answer must be A, B, C or D";
            return b;
        }
        SscQuestion q = new SscQuestion();
        q.setExamCodes(req.examCodes() == null ? "" : req.examCodes());
        q.setSubject(req.subject() == null || req.subject().isBlank() ? "QUANT" : req.subject().trim().toUpperCase());
        q.setChapter(req.chapter() == null ? "" : req.chapter());
        q.setTopic(req.topic() == null ? "" : req.topic());
        String diff = req.difficulty() == null ? "MEDIUM" : req.difficulty().trim().toUpperCase();
        q.setDifficulty(DIFFICULTIES.contains(diff) ? diff : "MEDIUM");
        q.setPromptEn(req.promptEn());
        q.setPromptHi(req.promptHi());
        q.setOptions(toJson(req.options().stream().map(String::valueOf).toList()));
        q.setOptionsHi(req.optionsHi() == null ? null : toJson(req.optionsHi().stream().map(String::valueOf).toList()));
        q.setAnswer(answer);
        q.setExplanationEn(req.explanationEn());
        q.setExplanationHi(req.explanationHi());
        String st = req.sourceType() == null ? "ORIGINAL" : req.sourceType().trim().toUpperCase();
        q.setSourceType(SOURCE_TYPES.contains(st) ? st : "ORIGINAL");
        q.setSourceRef(req.sourceRef());
        q.setSourceUrl(req.sourceUrl());
        q.setLicence(req.licence());
        String vf = req.verificationStatus() == null ? "UNVERIFIED" : req.verificationStatus().trim().toUpperCase();
        q.setVerificationStatus(VERIFICATIONS.contains(vf) ? vf : "UNVERIFIED");
        q.setExamYear(req.examYear());
        q.setShift(req.shift());
        b.question = q;
        return b;
    }

    private String contentHash(String promptEn) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(promptEn.trim().toLowerCase().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    // ---------------------------------------------------------------- json helpers

    private String toJson(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException("Could not serialize JSON", e);
        }
    }

    private JsonNode readTree(String json) {
        if (json == null || json.isBlank() || "null".equals(json)) return mapper.nullNode();
        try {
            return mapper.readTree(json);
        } catch (Exception e) {
            return mapper.nullNode();
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> readMap(String json) {
        JsonNode n = readTree(json);
        if (n == null || !n.isObject()) return new LinkedHashMap<>();
        try {
            return mapper.convertValue(n, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            return new LinkedHashMap<>();
        }
    }

    private List<Long> parseLongList(String json) {
        JsonNode n = readTree(json);
        List<Long> out = new ArrayList<>();
        if (n.isArray()) for (JsonNode el : n) if (el.isNumber()) out.add(el.asLong());
        return out;
    }

    private Map<String, String> parseStringMap(String json) {
        JsonNode n = readTree(json);
        Map<String, String> out = new LinkedHashMap<>();
        if (n.isObject()) n.fields().forEachRemaining(e -> out.put(e.getKey(), e.getValue().isNull() ? null : e.getValue().asText()));
        return out;
    }

    private Map<String, Long> parseLongMap(String json) {
        JsonNode n = readTree(json);
        Map<String, Long> out = new LinkedHashMap<>();
        if (n.isObject()) n.fields().forEachRemaining(e -> out.put(e.getKey(), e.getValue().asLong(0)));
        return out;
    }

    private List<String> parseOptions(String json) {
        JsonNode n = readTree(json);
        List<String> out = new ArrayList<>();
        if (n.isArray()) for (JsonNode el : n) out.add(el.asText());
        return out;
    }

    // ---------------------------------------------------------------- small helpers

    private BigDecimal decimalOr(JsonNode node, BigDecimal fallback) {
        if (node == null || node.isNull() || !node.isNumber()) return fallback;
        return node.decimalValue();
    }

    private BigDecimal firstPaperDecimal(JsonNode papers, String field, BigDecimal fallback) {
        if (papers.isArray() && papers.size() > 0) return decimalOr(papers.get(0).path(field), fallback);
        return fallback;
    }

    private String textOrNull(JsonNode node) {
        return node == null || node.isNull() || !node.isTextual() ? null : node.asText();
    }

    private boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private String orDash(String s) {
        return s == null || s.isBlank() ? "—" : s;
    }

    private String nullToEmpty(String s) {
        return s == null ? "" : s;
    }

    private Long tryLong(String s) {
        try {
            return Long.parseLong(s);
        } catch (Exception e) {
            return null;
        }
    }
}

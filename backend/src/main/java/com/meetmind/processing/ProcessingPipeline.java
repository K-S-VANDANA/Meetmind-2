package com.meetmind.processing;

import com.meetmind.meeting.ActionItem;
import com.meetmind.meeting.ActionItemRepository;
import com.meetmind.meeting.Meeting;
import com.meetmind.meeting.MeetingRepository;
import com.meetmind.meeting.ProcessingJob;
import com.meetmind.meeting.ProcessingJobRepository;
import com.meetmind.meeting.Transcript;
import com.meetmind.meeting.TranscriptRepository;
import com.meetmind.meeting.TranscriptSegment;
import com.meetmind.meeting.TranscriptSegmentRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;

@Service
public class ProcessingPipeline {
    private static final Logger log = LoggerFactory.getLogger(ProcessingPipeline.class);
    private final MeetingRepository meetings;
    private final ProcessingJobRepository jobs;
    private final TranscriptRepository transcripts;
    private final TranscriptSegmentRepository segments;
    private final ActionItemRepository actions;
    private final GroqTranscriptionService transcription;
    private final GroqAnalysisService analysis;
    private final AudioMetadataService audioMetadata;

    public ProcessingPipeline(MeetingRepository meetings, ProcessingJobRepository jobs,
                              TranscriptRepository transcripts, TranscriptSegmentRepository segments,
                              ActionItemRepository actions, GroqTranscriptionService transcription,
                              GroqAnalysisService analysis, AudioMetadataService audioMetadata) {
        this.meetings = meetings;
        this.jobs = jobs;
        this.transcripts = transcripts;
        this.segments = segments;
        this.actions = actions;
        this.transcription = transcription;
        this.analysis = analysis;
        this.audioMetadata = audioMetadata;
    }

    public boolean processingAvailable() {
        return transcription.configured() && analysis.configured();
    }

    public String unavailableReason() {
        if (!transcription.configured() || !analysis.configured()) return "Add GROQ_API_KEY to your .env file to transcribe recordings and create meeting notes.";
        return "";
    }

    @Transactional
    public Long queue(Long userId, Long meetingId) {
        Meeting meeting = meetings.findByIdAndUserId(meetingId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Meeting not found"));
        if (!processingAvailable()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, unavailableReason());
        }
        if (meeting.getStatus() == Meeting.Status.PROCESSING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This meeting is already processing.");
        }
        if (meeting.getStatus() == Meeting.Status.COMPLETED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This meeting has already been processed.");
        }
        if (meeting.getStoragePath() == null || !Files.isRegularFile(Path.of(meeting.getStoragePath()))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The uploaded recording file is missing.");
        }
        meeting.beginProcessing();
        meetings.save(meeting);
        return jobs.saveAndFlush(new ProcessingJob(meetingId)).getId();
    }

    @Async("meetingProcessingExecutor")
    public void processAsync(Long jobId) {
        ProcessingJob job = jobs.findById(jobId).orElse(null);
        if (job == null) return;
        Meeting meeting = meetings.findById(job.getMeetingId()).orElse(null);
        if (meeting == null) return;
        try {
            job.start();
            jobs.save(job);
            job.progress(ProcessingJob.Stage.AUDIO_PREP, 15);
            jobs.save(job);

            job.progress(ProcessingJob.Stage.TRANSCRIBING, 25);
            jobs.save(job);
            Transcript transcript = transcripts.findByMeetingId(meeting.getId()).orElse(null);
            TranscriptionResult result;
            if (transcript != null && transcript.getFullText() != null && !transcript.getFullText().isBlank()) {
                result = new TranscriptionResult(transcript.getFullText(), transcript.getLanguage(),
                        transcript.getProvider(), List.of(), transcript.hasSpeakerLabels());
            } else {
                result = transcription.transcribe(Path.of(meeting.getStoragePath()));
                if (transcript == null) transcript = new Transcript(meeting.getId(), result.text(), result.language(),
                        result.provider(), result.speakerLabels());
                transcript.replace(result.text(), result.language(), result.provider(), result.speakerLabels());
                transcript = transcripts.saveAndFlush(transcript);
            }
            if (result.text() == null || result.text().codePoints().noneMatch(Character::isLetterOrDigit)) {
                throw new GroqTranscriptionService.ProcessingException(
                        "No spoken words were detected in this recording. It is saved, but the transcript contains no speech. Start a new recording with your microphone unmuted and the meeting audio audible, then process that recording.");
            }
            if (!result.segments().isEmpty()) {
                segments.deleteAllByTranscriptId(transcript.getId());
                var ordered = new java.util.ArrayList<TranscriptSegment>();
                int sequence = 0;
                for (TranscriptionResult.Segment segment : result.segments()) {
                    ordered.add(new TranscriptSegment(transcript.getId(), sequence++, segment.startMs(),
                            segment.endMs(), segment.speakerLabel(), segment.text()));
                }
                segments.saveAll(ordered);
            }

            job.progress(ProcessingJob.Stage.ANALYZING, 65);
            jobs.save(job);
            MeetingAnalysis resultAnalysis = analysis.analyze(meeting.getTitle(), result.text());

            job.progress(ProcessingJob.Stage.SAVING, 90);
            jobs.save(job);
            actions.deleteAllByMeetingId(meeting.getId());
            List<ActionItem> actionItems = resultAnalysis.actionItems().stream()
                    .map(this::toActionItem)
                    .map(item -> new ActionItem(meeting.getId(), item.getDescription(), item.getOwnerLabel(),
                            item.getDueText(), item.getDueDate(), item.getPriority(), item.getConfidence()))
                    .toList();
            actions.saveAll(actionItems);
            meeting.complete(audioMetadata.durationSeconds(Path.of(meeting.getStoragePath())), resultAnalysis.executiveSummary(), resultAnalysis.detailedSummary(),
                    resultAnalysis.keyPoints(), resultAnalysis.decisions(), resultAnalysis.takeaways(),
                    resultAnalysis.followupEmail());
            meetings.save(meeting);
            job.complete();
            jobs.save(job);
        } catch (RuntimeException error) {
            log.warn("Meeting processing failed for meeting {}: {}", meeting.getId(), error.getMessage());
            meeting.fail();
            meetings.save(meeting);
            job.fail(error.getMessage() == null ? "Processing failed. Try again." : error.getMessage());
            jobs.save(job);
        }
    }

    @Transactional(readOnly = true)
    public ProcessingJob latestForUser(Long userId, Long meetingId) {
        if (!meetings.existsByIdAndUserId(meetingId, userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Meeting not found");
        }
        return jobs.findTopByMeetingIdOrderByCreatedAtDesc(meetingId).orElse(null);
    }

    private ActionItem toActionItem(MeetingAnalysis.Action item) {
        String description = item.description().trim();
        if (description.length() > 1000) description = description.substring(0, 1000);
        String owner = blankToNull(item.ownerLabel());
        if (owner != null && owner.length() > 80) owner = owner.substring(0, 80);
        String dueText = blankToNull(item.dueText());
        if (dueText != null && dueText.length() > 120) dueText = dueText.substring(0, 120);
        LocalDate dueDate = null;
        try {
            if (item.dueDate() != null && item.dueDate().matches("\\d{4}-\\d{2}-\\d{2}")) dueDate = LocalDate.parse(item.dueDate());
        } catch (RuntimeException ignored) { }
        ActionItem.Priority priority = parseEnum(item.priority(), ActionItem.Priority.class, ActionItem.Priority.MEDIUM);
        ActionItem.Confidence confidence = parseEnum(item.confidence(), ActionItem.Confidence.class, ActionItem.Confidence.MEDIUM);
        return new ActionItem(null, description, owner, dueText, dueDate, priority, confidence);
    }

    private String blankToNull(String text) { return text == null || text.isBlank() ? null : text.trim(); }

    private <T extends Enum<T>> T parseEnum(String value, Class<T> type, T fallback) {
        try { return Enum.valueOf(type, value.toUpperCase(Locale.ROOT)); }
        catch (RuntimeException ignored) { return fallback; }
    }
}

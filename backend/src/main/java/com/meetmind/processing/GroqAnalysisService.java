package com.meetmind.processing;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class GroqAnalysisService {
    private final String apiKey;
    private final String model;
    private final ObjectMapper mapper;
    private final RestClient http = RestClient.builder()
            .baseUrl("https://api.groq.com/openai/v1/chat/completions").build();

    public GroqAnalysisService(
            @Value("${meetmind.groq.api-key:}") String apiKey,
            @Value("${meetmind.groq.analysis-model:openai/gpt-oss-20b}") String model,
            ObjectMapper mapper) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model;
        this.mapper = mapper;
    }

    public boolean configured() { return !apiKey.isBlank(); }

    public MeetingAnalysis analyze(String title, String transcript) {
        if (!configured()) throw new AnalysisException("Configure GROQ_API_KEY before analyzing recordings.");
        if (transcript == null || transcript.isBlank()) throw new AnalysisException("A transcript is required before analysis.");

        Map<String, Object> actionSchema = Map.of(
                "type", "object",
                "properties", Map.of(
                        "description", Map.of("type", "string"),
                        "ownerLabel", Map.of("type", "string", "description", "Use only a speaker label explicitly present in the transcript; otherwise use an empty string."),
                        "dueText", Map.of("type", "string", "description", "Quote the deadline wording only when explicitly stated; otherwise use an empty string."),
                        "dueDate", Map.of("type", "string", "description", "Use YYYY-MM-DD only if an exact date is explicitly stated; otherwise use an empty string."),
                        "priority", Map.of("type", "string", "enum", List.of("LOW", "MEDIUM", "HIGH")),
                        "confidence", Map.of("type", "string", "enum", List.of("LOW", "MEDIUM", "HIGH"))),
                "required", List.of("description", "ownerLabel", "dueText", "dueDate", "priority", "confidence"),
                "additionalProperties", false);
        Map<String, Object> schema = Map.of(
                "type", "object",
                "properties", Map.of(
                        "executiveSummary", Map.of("type", "string"),
                        "detailedSummary", Map.of("type", "string"),
                        "keyPoints", Map.of("type", "array", "items", Map.of("type", "string")),
                        "decisions", Map.of("type", "array", "items", Map.of("type", "string")),
                        "takeaways", Map.of("type", "array", "items", Map.of("type", "string")),
                        "followupEmail", Map.of("type", "string"),
                        "actionItems", Map.of("type", "array", "items", actionSchema)),
                "required", List.of("executiveSummary", "detailedSummary", "keyPoints", "decisions", "takeaways", "followupEmail", "actionItems"),
                "additionalProperties", false);

        String prompt = "Analyze the following meeting transcript. Return only facts supported by the transcript. "
                + "Extract every distinct, concrete action item: explicit commitments, assigned work, accepted requests, agreed follow-ups, and clear next steps. "
                + "Do not cap or summarize the number of action items. Include one item for each independently completable task; do not merge separate tasks or omit an item just because its owner or due date is unknown. Remove only true duplicates. "
                + "Do not turn broad advice, aspirations, hypotheticals, examples, or general discussion into schedulable tasks unless the speakers make them concrete next steps. "
                + "Never invent quotes, decisions, people, action items, dates, or deadlines. "
                + "Do not identify a real person from their voice. For action owners, only use speaker labels explicitly present in the text; otherwise leave ownerLabel empty. "
                + "Only set dueDate when the transcript explicitly gives a calendar date in YYYY-MM-DD form; otherwise leave it empty. "
                + "Do not convert relative deadlines to dates because no meeting date context is provided; preserve deadline wording in dueText. "
                + "When priority is stated, use it. Otherwise infer priority only from explicit urgency or impact; use MEDIUM when neither is clear. "
                + "If a detail is uncertain, leave that field empty or use LOW confidence, but retain the otherwise supported action item. "
                + "If there are no decisions or action items, return empty arrays. "
                + "Write a useful professional follow-up email without adding promises or deadlines.\n\n"
                + "Meeting title: " + title + "\n\nTranscript:\n" + transcript;

        Map<String, Object> responseFormat = Map.of("type", "json_schema", "json_schema", Map.of(
                "name", "meeting_analysis", "strict", true, "schema", schema));
        Map<String, Object> request = new LinkedHashMap<>();
        request.put("model", model);
        request.put("messages", List.of(
                Map.of("role", "system", "content", "Return an accurate meeting analysis using only facts in the supplied transcript."),
                Map.of("role", "user", "content", prompt)));
        request.put("response_format", responseFormat);
        try {
            JsonNode response = null;
            for (int attempt = 1; ; attempt++) {
                try {
                    response = http.post()
                            .header("Authorization", "Bearer " + apiKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .body(request).retrieve().body(JsonNode.class);
                    break;
                } catch (RestClientResponseException error) {
                    int status = error.getStatusCode().value();
                    if ((status == 500 || status == 502 || status == 503 || status == 504) && attempt < 3) {
                        pauseBeforeRetry(attempt);
                        continue;
                    }
                    if (status == 429) throw new AnalysisException("Groq usage limit reached (HTTP 429). Wait for the limit to reset, then try again.");
                    if (status == 503 || status == 504) {
                        throw new AnalysisException("Groq is temporarily busy (HTTP " + status + "). Wait a few minutes, then select Process to retry.");
                    }
                    String providerMessage = providerErrorMessage(error);
                    throw new AnalysisException("Groq analysis failed (HTTP " + status + ")"
                            + (providerMessage.isBlank() ? ". Check the API key, model, and account limits." : ": " + providerMessage));
                }
            }
            String json = outputText(response);
            MeetingAnalysis result = mapper.readValue(json, MeetingAnalysis.class);
            result = normalize(result);
            validate(result);
            return result;
        } catch (JsonProcessingException error) {
            throw new AnalysisException("Groq returned analysis that did not match the required structure.");
        }
    }

    private void pauseBeforeRetry(int attempt) {
        try {
            Thread.sleep(1000L * attempt);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new AnalysisException("Meeting analysis was interrupted while waiting to retry Groq.");
        }
    }

    private String outputText(JsonNode response) {
        if (response == null) throw new AnalysisException("Groq returned an empty response.");
        String text = response.path("choices").path(0).path("message").path("content").asText("").trim();
        if (!text.isEmpty()) return text;
        throw new AnalysisException("Groq completed without returning meeting analysis.");
    }

    /** Keep an incomplete optional section from discarding an otherwise useful transcript analysis. */
    private MeetingAnalysis normalize(MeetingAnalysis result) {
        if (result == null) return null;
        String executiveSummary = result.executiveSummary();
        String detailedSummary = result.detailedSummary();
        if ((executiveSummary == null || executiveSummary.isBlank())
                && detailedSummary != null && !detailedSummary.isBlank()) {
            executiveSummary = detailedSummary.length() > 600
                    ? detailedSummary.substring(0, 597).stripTrailing() + "..."
                    : detailedSummary;
        }
        if ((detailedSummary == null || detailedSummary.isBlank())
                && executiveSummary != null && !executiveSummary.isBlank()) {
            detailedSummary = executiveSummary;
        }
        return new MeetingAnalysis(executiveSummary, detailedSummary,
                result.keyPoints() == null ? List.of() : result.keyPoints(),
                result.decisions() == null ? List.of() : result.decisions(),
                result.takeaways() == null ? List.of() : result.takeaways(),
                result.followupEmail() == null ? "" : result.followupEmail(),
                result.actionItems() == null ? List.of() : result.actionItems());
    }

    private String providerErrorMessage(RestClientResponseException error) {
        try {
            JsonNode body = mapper.readTree(error.getResponseBodyAsString());
            String message = body.path("error").path("message").asText("").trim();
            if (message.length() > 320) message = message.substring(0, 320) + "…";
            return message;
        } catch (JsonProcessingException ignored) {
            return "";
        }
    }

    private void validate(MeetingAnalysis result) {
        if (result == null || result.executiveSummary() == null || result.executiveSummary().isBlank()) {
            throw new AnalysisException("Groq did not return a meeting summary. The transcript is saved; select Process to retry analysis.");
        }
        if (result.actionItems().size() > 100 || result.keyPoints().size() > 100
                || result.decisions().size() > 100 || result.takeaways().size() > 100) {
            throw new AnalysisException("Groq returned too many extracted items.");
        }
        for (MeetingAnalysis.Action item : result.actionItems()) {
            if (item.description() == null || item.description().isBlank()) {
                throw new AnalysisException("Groq returned an action item without a description.");
            }
        }
    }

    public static class AnalysisException extends RuntimeException {
        public AnalysisException(String message) { super(message); }
    }
}

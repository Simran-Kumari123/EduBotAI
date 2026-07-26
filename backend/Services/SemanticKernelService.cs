using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using Microsoft.SemanticKernel.Connectors.OpenAI;
using System.Text.Json;

namespace backend.Services
{
    /// <summary>
    /// AI service powered by Microsoft Semantic Kernel.
    /// Uses Groq's OpenAI-compatible endpoint for chat completions.
    /// Handles text summarization and quiz generation.
    /// </summary>
    public class SemanticKernelService : IOpenAiService
    {
        private readonly Kernel _kernel;
        private readonly IChatCompletionService _chatService;
        private readonly ILogger<SemanticKernelService> _logger;

        // Raw HttpClient for Vision + Whisper (SK doesn't natively support these via Groq)
        private readonly HttpClient _httpClient;
        private readonly string _apiKey;
        private readonly string _visionUrl = "https://api.groq.com/openai/v1/chat/completions";
        private readonly string _whisperUrl = "https://api.groq.com/openai/v1/audio/transcriptions";
        private readonly string _visionModel = "meta-llama/llama-4-scout-17b-16e-instruct";

        public SemanticKernelService(IConfiguration configuration, ILogger<SemanticKernelService> logger)
        {
            _logger = logger;
            _apiKey = configuration["OpenAI:ApiKey"]
                ?? throw new InvalidOperationException("OpenAI API key is not configured.");

            var model = configuration["OpenAI:Model"] ?? "llama-3.3-70b-versatile";
            var endpoint = configuration["OpenAI:BaseUrl"] ?? "https://api.groq.com/openai/v1/chat/completions";

            // Extract the base endpoint for SK (e.g., https://api.groq.com/openai/v1)
            var baseEndpoint = endpoint.EndsWith("/chat/completions", StringComparison.OrdinalIgnoreCase) 
                ? endpoint.Substring(0, endpoint.Length - "/chat/completions".Length) 
                : endpoint;

            // Build the Semantic Kernel with OpenAI-compatible chat completion
            // pointing at Groq's API
            var kernelBuilder = Kernel.CreateBuilder();
            kernelBuilder.AddOpenAIChatCompletion(
                modelId: model,
                apiKey: _apiKey,
                endpoint: new Uri(baseEndpoint)
            );
            _kernel = kernelBuilder.Build();
            _chatService = _kernel.GetRequiredService<IChatCompletionService>();

            // For Vision and Whisper (not covered by SK for Groq)
            _httpClient = new HttpClient();
        }

        // ──────────────────────────────────────────────────────────────────────
        // SUMMARIZATION via Semantic Kernel
        // ──────────────────────────────────────────────────────────────────────
        public async Task<string> SummarizeTextAsync(string text)
        {
            const int maxChars = 12000;
            if (text.Length > maxChars)
                text = text[..maxChars] + "\n\n[Text truncated for summarization...]";

            var history = new ChatHistory();
            history.AddSystemMessage(
                "You are a helpful academic assistant. Summarize the given text concisely " +
                "while preserving all key points, important details, and main arguments. " +
                "Use clear headings and bullet points where appropriate. " +
                "Keep the summary well-structured and easy to study from.");
            history.AddUserMessage($"Please summarize the following text:\n\n{text}");

            try
            {
                var settings = new OpenAIPromptExecutionSettings
                {
                    MaxTokens = 1500,
                    Temperature = 0.3
                };

                var result = await _chatService.GetChatMessageContentAsync(history, settings, _kernel);
                return result.Content ?? "No summary could be generated.";
            }
            catch (Exception ex)
            {
                _logger.LogError($"SK summarization error: {ex.Message}");
                throw new Exception("Failed to generate summary. Please try again.");
            }
        }

        // ──────────────────────────────────────────────────────────────────────
        // QUIZ GENERATION via Semantic Kernel
        // ──────────────────────────────────────────────────────────────────────
        public async Task<List<QuizQuestion>> GenerateQuizAsync(string text, int questionCount, string difficulty, List<string> questionTypes, string language)
        {
            const int maxChars = 10000;
            if (text.Length > maxChars)
                text = text[..maxChars] + "\n\n[Text truncated...]";

            int count = Math.Clamp(questionCount, 1, 50);
            var typesList = (questionTypes == null || questionTypes.Count == 0) ? new List<string> { "MCQ" } : questionTypes;
            var typesString = string.Join(" and ", typesList);

            var systemPrompt = $"You are an expert quiz creator for educational purposes. Generate quiz questions based on the provided text.\n" +
                               $"Difficulty level: {difficulty} (generate questions matching this level).\n" +
                               $"Language: {language} (all content, questions, options, and explanations must be in this language).\n" +
                               $"Question types to generate: {typesString}.\n" +
                               $"- For MCQ: provide exactly 4 options.\n" +
                               $"- For True/False: provide exactly 2 options: 'True' and 'False' (translated to {language} if appropriate).\n" +
                               $"Always respond with ONLY a valid JSON array — no markdown, no explanation, no code fences. Each element must have: \"question\" (string), \"options\" (array of strings, exactly 4 for MCQ, exactly 2 for True/False), \"correctIndex\" (0-based integer), \"explanation\" (string).";

            var userPrompt = $"Generate exactly {count} questions of type ({typesString}) from the following text at a {difficulty} level in {language} language. Return ONLY a JSON array.\n\nText:\n{text}";

            var history = new ChatHistory();
            history.AddSystemMessage(systemPrompt);
            history.AddUserMessage(userPrompt);

            try
            {
                var settings = new OpenAIPromptExecutionSettings
                {
                    MaxTokens = 4000,
                    Temperature = 0.5
                };

                var result = await _chatService.GetChatMessageContentAsync(history, settings, _kernel);
                var rawContent = result.Content?.Trim() ?? "[]";

                // Strip accidental markdown fences
                if (rawContent.StartsWith("```"))
                {
                    var start = rawContent.IndexOf('[');
                    var end = rawContent.LastIndexOf(']');
                    if (start >= 0 && end > start)
                        rawContent = rawContent[start..(end + 1)];
                }

                var questions = JsonSerializer.Deserialize<List<QuizQuestion>>(rawContent,
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
                    ?? new List<QuizQuestion>();

                if (questions.Count > count)
                {
                    questions = questions.Take(count).ToList();
                }

                return questions;
            }
            catch (Exception ex)
            {
                _logger.LogError($"SK quiz generation error: {ex.Message}");
                throw new Exception("Failed to generate quiz. Please try again.");
            }
        }

        // ──────────────────────────────────────────────────────────────────────
        // IMAGE ANALYSIS — uses raw HTTP (SK doesn't support Groq Vision yet)
        // ──────────────────────────────────────────────────────────────────────
        public async Task<string> SummarizeImageAsync(string base64Image, string mimeType, string? userHint = null)
        {
            var userPrompt = string.IsNullOrWhiteSpace(userHint)
                ? "Please analyze this image thoroughly. Identify and explain all key content, " +
                  "text, diagrams, equations, concepts, or important information visible. " +
                  "Provide a well-structured educational summary that a student can study from."
                : $"Analyze this image with special focus on: {userHint}. Identify and explain all key content, " +
                  "text, diagrams, equations, concepts, or important information visible. Provide a well-structured educational summary.";

            var requestBody = new
            {
                model = _visionModel,
                messages = new[]
                {
                    new
                    {
                        role = "user",
                        content = new object[]
                        {
                            new { type = "text", text = userPrompt },
                            new { type = "image_url", image_url = new { url = $"data:{mimeType};base64,{base64Image}" } }
                        }
                    }
                },
                max_tokens = 1500,
                temperature = 0.3
            };

            var json = System.Text.Json.JsonSerializer.Serialize(requestBody);
            var request = new HttpRequestMessage(HttpMethod.Post, _visionUrl)
            {
                Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _apiKey);

            var response = await _httpClient.SendAsync(request);
            var content = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogError($"Vision API error: {response.StatusCode} - {content}");
                throw new Exception($"Vision API returned {response.StatusCode}");
            }

            using var doc = System.Text.Json.JsonDocument.Parse(content);
            return doc.RootElement
                .GetProperty("choices")[0]
                .GetProperty("message")
                .GetProperty("content")
                .GetString() ?? "No analysis could be generated.";
        }

        // ──────────────────────────────────────────────────────────────────────
        // VIDEO TRANSCRIPTION — uses Groq Whisper (raw HTTP)
        // ──────────────────────────────────────────────────────────────────────
        public async Task<string> TranscribeAndSummarizeVideoAsync(Stream audioStream, string fileName)
        {
            // Read stream into memory so it can be retried/re-read if needed
            using var ms = new MemoryStream();
            await audioStream.CopyToAsync(ms);
            ms.Position = 0;

            using var formData = new MultipartFormDataContent();
            var fileContent = new StreamContent(ms);

            // Use application/octet-stream to let Groq infer format from file extension
            fileContent.Headers.ContentType =
                new System.Net.Http.Headers.MediaTypeHeaderValue("application/octet-stream");

            formData.Add(fileContent, "file", fileName);
            formData.Add(new StringContent("whisper-large-v3"), "model");
            // verbose_json gives us a proper JSON response we can parse reliably
            formData.Add(new StringContent("verbose_json"), "response_format");

            var request = new HttpRequestMessage(HttpMethod.Post, _whisperUrl) { Content = formData };
            request.Headers.Authorization =
                new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _apiKey);

            _logger.LogInformation($"Sending audio file '{fileName}' to Groq Whisper...");

            var response = await _httpClient.SendAsync(request);
            var rawContent = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogError($"Whisper API error: {response.StatusCode} — {rawContent}");

                // Try to extract Groq's error message from JSON
                try
                {
                    using var errDoc = System.Text.Json.JsonDocument.Parse(rawContent);
                    var errMsg = errDoc.RootElement
                        .GetProperty("error")
                        .GetProperty("message")
                        .GetString();
                    throw new Exception($"Groq Whisper error: {errMsg}");
                }
                catch (Exception ex) when (!ex.Message.StartsWith("Groq"))
                {
                    throw new Exception($"Whisper API returned {response.StatusCode}: {rawContent}");
                }
            }

            // Parse verbose_json response
            string transcript;
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(rawContent);
                transcript = doc.RootElement.GetProperty("text").GetString()?.Trim() ?? "";
            }
            catch
            {
                // Fallback: sometimes Groq returns plain text even for verbose_json
                transcript = rawContent.Trim();
            }

            if (string.IsNullOrWhiteSpace(transcript))
                throw new Exception("Whisper returned empty transcription. The audio may be silent or too short.");

            _logger.LogInformation($"Transcription successful ({transcript.Length} chars). Summarizing...");

            // Summarize via Semantic Kernel
            var summary = await SummarizeTextAsync(transcript);
            return $"[TRANSCRIPT]\n{transcript}\n\n[AI SUMMARY]\n{summary}";
        }

        // ──────────────────────────────────────────────────────────────────────
        // CHAT WITH DOCUMENT (RAG)
        // ──────────────────────────────────────────────────────────────────────
        public async Task<string> AnswerQuestionAsync(string text, string question)
        {
            const int maxChars = 20000; // Allow a bit more context for Q&A
            if (text.Length > maxChars)
                text = text[..maxChars] + "\n\n[Text truncated...]";

            var history = new ChatHistory();
            history.AddSystemMessage(
                "You are an intelligent educational assistant. Your job is to answer the user's question " +
                "based STRICTLY on the provided document text. Do not use outside knowledge if the answer " +
                "is not contained in the text. If the text does not contain the answer, politely say: " +
                "'I'm sorry, but I couldn't find the answer to that in the provided document.'\n\n" +
                "DOCUMENT CONTEXT:\n" + text);
            
            history.AddUserMessage(question);

            try
            {
                var settings = new OpenAIPromptExecutionSettings
                {
                    MaxTokens = 1000,
                    Temperature = 0.2 // Lower temperature for more factual extraction
                };

                var result = await _chatService.GetChatMessageContentAsync(history, settings, _kernel);
                return result.Content ?? "No answer could be generated.";
            }
            catch (Exception ex)
            {
                _logger.LogError($"SK AnswerQuestion error: {ex.Message}");
                throw new Exception("Failed to generate an answer. Please try again.");
            }
        }

        // ──────────────────────────────────────────────────────────────────────
        // FLASHCARDS GENERATION via Semantic Kernel
        // ──────────────────────────────────────────────────────────────────────
        public async Task<List<Flashcard>> GenerateFlashcardsAsync(string text)
        {
            const int maxChars = 10000;
            if (text.Length > maxChars)
                text = text[..maxChars] + "\n\n[Text truncated...]";

            var systemPrompt = "You are an educational assistant. Generate study flashcards based on the provided text. Return ONLY a valid JSON array of objects. Each object must have a \"front\" property (the question, concept, or term) and a \"back\" property (the answer, definition, or explanation). Do not return any other text, explanations, markdown formatting, or HTML tags.";
            var userPrompt = $"Create flashcards from this text:\n\n{text}";

            var history = new ChatHistory();
            history.AddSystemMessage(systemPrompt);
            history.AddUserMessage(userPrompt);

            try
            {
                var settings = new OpenAIPromptExecutionSettings
                {
                    MaxTokens = 1500,
                    Temperature = 0.5
                };

                var result = await _chatService.GetChatMessageContentAsync(history, settings, _kernel);
                var rawContent = result.Content?.Trim() ?? "[]";

                if (rawContent.StartsWith("```"))
                {
                    var start = rawContent.IndexOf('[');
                    var end = rawContent.LastIndexOf(']');
                    if (start >= 0 && end > start)
                        rawContent = rawContent[start..(end + 1)];
                }

                var flashcards = JsonSerializer.Deserialize<List<Flashcard>>(rawContent,
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
                    ?? new List<Flashcard>();

                return flashcards;
            }
            catch (Exception ex)
            {
                _logger.LogError($"SK flashcard generation error: {ex.Message}");
                throw new Exception("Failed to generate flashcards. Please try again.");
            }
        }

        // ──────────────────────────────────────────────────────────────────────
        // NOTES GENERATION via Semantic Kernel
        // ──────────────────────────────────────────────────────────────────────
        public async Task<string> GenerateNotesAsync(string text)
        {
            const int maxChars = 12000;
            if (text.Length > maxChars)
                text = text[..maxChars] + "\n\n[Text truncated...]";

            var systemPrompt = "You are an expert tutor. Create comprehensive, beautifully structured study notes from the provided text. Include key definitions, main topics, explanations, bulleted summaries, and a final quick recap. Use clean Markdown formatting.";
            var userPrompt = $"Create detailed study notes from this text:\n\n{text}";

            var history = new ChatHistory();
            history.AddSystemMessage(systemPrompt);
            history.AddUserMessage(userPrompt);

            try
            {
                var settings = new OpenAIPromptExecutionSettings
                {
                    MaxTokens = 2000,
                    Temperature = 0.4
                };

                var result = await _chatService.GetChatMessageContentAsync(history, settings, _kernel);
                return result.Content ?? "No study notes could be generated.";
            }
            catch (Exception ex)
            {
                _logger.LogError($"SK notes generation error: {ex.Message}");
                throw new Exception("Failed to generate study notes. Please try again.");
            }
        }
    }
}

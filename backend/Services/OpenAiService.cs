using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace backend.Services
{
    public class OpenAiService : IOpenAiService
    {
        private readonly HttpClient _httpClient;
        private readonly string _apiKey;
        private readonly string _model;
        private readonly string _baseUrl;
        private readonly ILogger<OpenAiService> _logger;

        public OpenAiService(IConfiguration configuration, ILogger<OpenAiService> logger)
        {
            _httpClient = new HttpClient();
            _apiKey = configuration["OpenAI:ApiKey"] 
                ?? throw new InvalidOperationException("OpenAI API key is not configured. Add 'OpenAI:ApiKey' to appsettings.json");
            _model = configuration["OpenAI:Model"] ?? "gpt-3.5-turbo";
            _baseUrl = configuration["OpenAI:BaseUrl"] ?? "https://api.openai.com/v1/chat/completions";
            _logger = logger;
        }

        public async Task<string> SummarizeTextAsync(string text)
        {
            // Truncate very long text to stay within token limits (~12000 chars ≈ ~3000 tokens)
            const int maxChars = 12000;
            if (text.Length > maxChars)
            {
                text = text[..maxChars] + "\n\n[Text truncated for summarization...]";
            }

            var requestBody = new
            {
                model = _model,
                messages = new[]
                {
                    new
                    {
                        role = "system",
                        content = "You are a helpful academic assistant. Summarize the given text concisely while preserving all key points, important details, and main arguments. Use clear headings and bullet points where appropriate. Keep the summary well-structured and easy to study from."
                    },
                    new
                    {
                        role = "user",
                        content = $"Please summarize the following text:\n\n{text}"
                    }
                },
                max_tokens = 1500,
                temperature = 0.3
            };

            var json = JsonSerializer.Serialize(requestBody);
            var request = new HttpRequestMessage(HttpMethod.Post, _baseUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

            try
            {
                var response = await _httpClient.SendAsync(request);
                var responseContent = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogError($"OpenAI API error: {response.StatusCode} - {responseContent}");
                    throw new Exception($"OpenAI API returned {response.StatusCode}");
                }

                using var doc = JsonDocument.Parse(responseContent);
                var summary = doc.RootElement
                    .GetProperty("choices")[0]
                    .GetProperty("message")
                    .GetProperty("content")
                    .GetString();

                return summary ?? "No summary could be generated.";
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError($"HTTP error calling OpenAI: {ex.Message}");
                throw new Exception("Failed to connect to OpenAI API. Please check your internet connection and API key.");
            }
        }

        public async Task<List<QuizQuestion>> GenerateQuizAsync(string text, int questionCount, string difficulty, List<string> questionTypes, string language)
        {
            // Truncate text to stay within token limits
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

            var requestBody = new
            {
                model = _model,
                messages = new[]
                {
                    new
                    {
                        role = "system",
                        content = systemPrompt
                    },
                    new
                    {
                        role = "user",
                        content = userPrompt
                    }
                },
                max_tokens = 4000,
                temperature = 0.5
            };

            var json = JsonSerializer.Serialize(requestBody);
            var request = new HttpRequestMessage(HttpMethod.Post, _baseUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

            try
            {
                var response = await _httpClient.SendAsync(request);
                var responseContent = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogError($"OpenAI API quiz error: {response.StatusCode} - {responseContent}");
                    throw new Exception($"OpenAI API returned {response.StatusCode}");
                }

                using var doc = JsonDocument.Parse(responseContent);
                var rawContent = doc.RootElement
                    .GetProperty("choices")[0]
                    .GetProperty("message")
                    .GetProperty("content")
                    .GetString() ?? "[]";

                // Strip any accidental markdown fences
                rawContent = rawContent.Trim();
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

                return questions;
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError($"HTTP error calling OpenAI for quiz: {ex.Message}");
                throw new Exception("Failed to connect to OpenAI API.");
            }
        }

        public async Task<string> SummarizeImageAsync(string base64Image, string mimeType, string? userHint = null)
        {
            // Use Groq's vision model for image analysis
            var visionModel = "meta-llama/llama-4-scout-17b-16e-instruct";
            var visionUrl = "https://api.groq.com/openai/v1/chat/completions";

            var userPrompt = string.IsNullOrWhiteSpace(userHint)
                ? "Please analyze this image thoroughly. Identify and explain all key content, text, diagrams, equations, concepts, or important information visible. Provide a well-structured educational summary that a student can study from."
                : $"Analyze this image with special focus on: {userHint}. Identify and explain all key content, text, diagrams, equations, concepts, or important information visible. Provide a well-structured educational summary.";

            var requestBody = new
            {
                model = visionModel,
                messages = new[]
                {
                    new
                    {
                        role = "user",
                        content = new object[]
                        {
                            new { type = "text", text = userPrompt },
                            new
                            {
                                type = "image_url",
                                image_url = new { url = $"data:{mimeType};base64,{base64Image}" }
                            }
                        }
                    }
                },
                max_tokens = 1500,
                temperature = 0.3
            };

            var json = JsonSerializer.Serialize(requestBody);
            var request = new HttpRequestMessage(HttpMethod.Post, visionUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

            try
            {
                var response = await _httpClient.SendAsync(request);
                var responseContent = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogError($"Vision API error: {response.StatusCode} - {responseContent}");
                    throw new Exception($"Vision API returned {response.StatusCode}: {responseContent}");
                }

                using var doc = JsonDocument.Parse(responseContent);
                var summary = doc.RootElement
                    .GetProperty("choices")[0]
                    .GetProperty("message")
                    .GetProperty("content")
                    .GetString();

                return summary ?? "No analysis could be generated.";
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError($"HTTP error calling Vision API: {ex.Message}");
                throw new Exception("Failed to connect to the Vision API.");
            }
        }

        public async Task<string> TranscribeAndSummarizeVideoAsync(Stream audioStream, string fileName)
        {
            // Step 1: Transcribe audio using Groq's Whisper endpoint
            var whisperUrl = "https://api.groq.com/openai/v1/audio/transcriptions";

            using var formData = new MultipartFormDataContent();
            var fileContent = new StreamContent(audioStream);

            // Determine content type from extension
            var ext = Path.GetExtension(fileName).ToLowerInvariant();
            var contentType = ext switch
            {
                ".mp3" => "audio/mpeg",
                ".mp4" => "video/mp4",
                ".wav" => "audio/wav",
                ".m4a" => "audio/m4a",
                ".ogg" => "audio/ogg",
                ".webm" => "audio/webm",
                _ => "application/octet-stream"
            };

            fileContent.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
            formData.Add(fileContent, "file", fileName);
            formData.Add(new StringContent("whisper-large-v3"), "model");
            formData.Add(new StringContent("en"), "language");
            formData.Add(new StringContent("text"), "response_format");

            var whisperRequest = new HttpRequestMessage(HttpMethod.Post, whisperUrl)
            {
                Content = formData
            };
            whisperRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

            string transcript;
            try
            {
                var whisperResponse = await _httpClient.SendAsync(whisperRequest);
                var whisperContent = await whisperResponse.Content.ReadAsStringAsync();

                if (!whisperResponse.IsSuccessStatusCode)
                {
                    _logger.LogError($"Whisper API error: {whisperResponse.StatusCode} - {whisperContent}");
                    throw new Exception($"Transcription failed: {whisperResponse.StatusCode}");
                }

                transcript = whisperContent.Trim();
                if (string.IsNullOrWhiteSpace(transcript))
                    throw new Exception("Transcription returned empty text.");
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError($"HTTP error calling Whisper: {ex.Message}");
                throw new Exception("Failed to connect to transcription service.");
            }

            // Step 2: Summarize the transcript
            var summary = await SummarizeTextAsync(transcript);
            return $"[TRANSCRIPT]\n{transcript}\n\n[AI SUMMARY]\n{summary}";
        }

        public async Task<string> AnswerQuestionAsync(string text, string question)
        {
            const int maxChars = 20000;
            if (text.Length > maxChars)
            {
                text = text[..maxChars] + "\n\n[Text truncated...]";
            }

            var requestBody = new
            {
                model = _model,
                messages = new[]
                {
                    new
                    {
                        role = "system",
                        content = "You are an intelligent educational assistant. Your job is to answer the user's question based STRICTLY on the provided document text. Do not use outside knowledge if the answer is not contained in the text. If the text does not contain the answer, politely say: 'I'm sorry, but I couldn't find the answer to that in the provided document.'\n\nDOCUMENT CONTEXT:\n" + text
                    },
                    new
                    {
                        role = "user",
                        content = question
                    }
                },
                max_tokens = 1000,
                temperature = 0.2
            };

            var json = JsonSerializer.Serialize(requestBody);
            var request = new HttpRequestMessage(HttpMethod.Post, _baseUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

            try
            {
                var response = await _httpClient.SendAsync(request);
                var responseContent = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogError($"OpenAI API chat error: {response.StatusCode} - {responseContent}");
                    throw new Exception($"OpenAI API returned {response.StatusCode}");
                }

                using var doc = JsonDocument.Parse(responseContent);
                var answer = doc.RootElement
                    .GetProperty("choices")[0]
                    .GetProperty("message")
                    .GetProperty("content")
                    .GetString();

                return answer ?? "No answer could be generated.";
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError($"HTTP error calling OpenAI: {ex.Message}");
                throw new Exception("Failed to connect to OpenAI API.");
            }
        }

        public async Task<List<Flashcard>> GenerateFlashcardsAsync(string text)
        {
            const int maxChars = 10000;
            if (text.Length > maxChars)
            {
                text = text[..maxChars] + "\n\n[Text truncated...]";
            }

            var requestBody = new
            {
                model = _model,
                messages = new[]
                {
                    new
                    {
                        role = "system",
                        content = "You are an educational assistant. Generate study flashcards based on the provided text. Return ONLY a valid JSON array of objects. Each object must have a \"front\" property (the question, concept, or term) and a \"back\" property (the answer, definition, or explanation). Do not return any other text, explanations, markdown formatting, or HTML tags."
                    },
                    new
                    {
                        role = "user",
                        content = $"Create flashcards from this text:\n\n{text}"
                    }
                },
                max_tokens = 1500,
                temperature = 0.5
            };

            var json = JsonSerializer.Serialize(requestBody);
            var request = new HttpRequestMessage(HttpMethod.Post, _baseUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

            try
            {
                var response = await _httpClient.SendAsync(request);
                var responseContent = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogError($"OpenAI API flashcard error: {response.StatusCode} - {responseContent}");
                    throw new Exception($"OpenAI API returned {response.StatusCode}");
                }

                using var doc = JsonDocument.Parse(responseContent);
                var rawContent = doc.RootElement
                    .GetProperty("choices")[0]
                    .GetProperty("message")
                    .GetProperty("content")
                    .GetString() ?? "[]";

                rawContent = rawContent.Trim();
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
            catch (HttpRequestException ex)
            {
                _logger.LogError($"HTTP error calling OpenAI for flashcards: {ex.Message}");
                throw new Exception("Failed to connect to OpenAI API.");
            }
        }

        public async Task<string> GenerateNotesAsync(string text)
        {
            const int maxChars = 12000;
            if (text.Length > maxChars)
            {
                text = text[..maxChars] + "\n\n[Text truncated...]";
            }

            var requestBody = new
            {
                model = _model,
                messages = new[]
                {
                    new
                    {
                        role = "system",
                        content = "You are an expert tutor. Create comprehensive, beautifully structured study notes from the provided text. Include key definitions, main topics, explanations, bulleted summaries, and a final quick recap. Use clean Markdown formatting."
                    },
                    new
                    {
                        role = "user",
                        content = $"Create detailed study notes from this text:\n\n{text}"
                    }
                },
                max_tokens = 2000,
                temperature = 0.4
            };

            var json = JsonSerializer.Serialize(requestBody);
            var request = new HttpRequestMessage(HttpMethod.Post, _baseUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

            try
            {
                var response = await _httpClient.SendAsync(request);
                var responseContent = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogError($"OpenAI API notes error: {response.StatusCode} - {responseContent}");
                    throw new Exception($"OpenAI API returned {response.StatusCode}");
                }

                using var doc = JsonDocument.Parse(responseContent);
                var notes = doc.RootElement
                    .GetProperty("choices")[0]
                    .GetProperty("message")
                    .GetProperty("content")
                    .GetString();

                return notes ?? "No study notes could be generated.";
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError($"HTTP error calling OpenAI for notes: {ex.Message}");
                throw new Exception("Failed to connect to OpenAI API.");
            }
        }
    }
}

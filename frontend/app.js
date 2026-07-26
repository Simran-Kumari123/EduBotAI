const API_BASE_URL = 'http://localhost:5152/api';

// ─── Session counters ────────────────────────────────────────────
let sessionExtractions = 0;
let sessionWordsExtracted = 0;
let cachedDocs = []; // cache docs for summarizer dropdown

// ─── Utility Functions ───────────────────────────────────────────
function showError(el, msg) {
    if (!el) return;
    el.style.display = 'block';
    el.textContent = msg;
}

function showToast(message, type = 'success', duration = 4000) {
    let container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
    } else if (type === 'warning') {
        iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
    } else {
        iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
    }

    toast.innerHTML = `
        <div class="toast-icon">${iconSvg}</div>
        <div class="toast-content">${escapeHtml(message)}</div>
        <button class="toast-close" type="button" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('show');
    }, 50);

    const closeBtn = toast.querySelector('.toast-close');
    const dismiss = () => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.remove();
            if (container.children.length === 0) {
                container.remove();
            }
        }, 400);
    };

    closeBtn.addEventListener('click', dismiss);
    const autoDismissTimeout = setTimeout(dismiss, duration);

    toast.addEventListener('mouseenter', () => clearTimeout(autoDismissTimeout));
}

function setLoading(btn, isLoading, text) {
    if (!btn) return;
    if (isLoading) {
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner"></span> ${text}`;
    } else {
        btn.disabled = false;
        btn.textContent = text;
    }
}

function setStatusMsg(el, msg, type) {
    if (!el) return;
    el.style.display = 'block';
    el.textContent = msg;
    el.className = `status-msg ${type}`;
}

function escapeHtml(unsafe) {
    if (!unsafe) return '';
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}

function animateProgress(el, targetPercent, durationMs) {
    if (!el) return;
    el.style.width = '0%';
    el.style.transition = `width ${durationMs}ms ease-out`;
    setTimeout(() => { el.style.width = `${targetPercent}%`; }, 10);
}

function updateSessionStats() {
    const exCount = document.getElementById('statExtractCount');
    const wordsExt = document.getElementById('statWordsExtracted');
    if (exCount) exCount.textContent = sessionExtractions.toLocaleString();
    if (wordsExt) wordsExt.textContent = sessionWordsExtracted.toLocaleString();
}

document.addEventListener('DOMContentLoaded', () => {

        // Update UI with dynamic username if available
        const userName = localStorage.getItem('userName');
        const userRole = localStorage.getItem('userRole');
        if (userName) {
            const firstName = userName.split(' ')[0];
            const initial = firstName.charAt(0).toUpperCase();
            
            const greetingEl = document.getElementById('navGreeting');
            if (greetingEl) greetingEl.textContent = `Welcome back, ${firstName}! 👋`;
            
            const sidebarName = document.getElementById('sidebarUserName');
            if (sidebarName) sidebarName.textContent = userName;
            
            const sidebarRole = document.getElementById('sidebarUserRole');
            if (sidebarRole && userRole) sidebarRole.textContent = userRole;
            
            const sidebarAvatar = document.getElementById('sidebarAvatar');
            if (sidebarAvatar) sidebarAvatar.textContent = initial;
            
            const headerAvatar = document.getElementById('headerAvatar');
            if (headerAvatar) headerAvatar.textContent = initial;
        }

    // register form handling
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('name').value;
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;
            const roleEl = document.getElementById('role');
            const role = roleEl ? roleEl.value : 'Student';
            const confirmPassword = document.getElementById('confirmPassword').value;
            const errorEl = document.getElementById('registerError');

            if (!name || name.trim().length < 2) {
                showError(errorEl, 'Name must be at least 2 characters.');
                return;
            }
            if (!/^[a-zA-Z\s]+$/.test(name.trim())) {
                showError(errorEl, 'Name must contain only letters and spaces.');
                return;
            }
            const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!email || !emailPattern.test(email.trim())) {
                showError(errorEl, 'Please enter a valid email address.');
                return;
            }
            if (!password || password.length < 6) {
                showError(errorEl, 'Password must be at least 6 characters.');
                return;
            }
            if (!/^(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
                showError(errorEl, 'Password must contain at least one letter and one number.');
                return;
            }
            if (password !== confirmPassword) {
                showError(errorEl, 'Passwords do not match.');
                return;
            }
            errorEl.style.display = 'none';

            const btn = registerForm.querySelector('button[type="submit"]');
            setLoading(btn, true, 'Registering...');

            try {
                const res = await fetch(`${API_BASE_URL}/auth/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, email, password, role }),
                });
                if (res.ok) {
                    showToast('Registration successful! Redirecting to login...', 'success');
                    setTimeout(() => {
                        window.location.href = 'login.html';
                    }, 1500);
                } else {
                    const data = await res.json();
                    showError(errorEl, data.message || 'Registration failed.');
                }
            } catch {
                showError(errorEl, 'Server error. Is the backend running?');
            } finally {
                setLoading(btn, false, 'Register');
            }
        });
    }

    // login form handling
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;
            const errorEl = document.getElementById('loginError');

            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                showError(errorEl, 'Please enter a valid email address.');
                return;
            }
            if (!password) {
                showError(errorEl, 'Password is required.');
                return;
            }
            errorEl.style.display = 'none';

            const btn = loginForm.querySelector('button[type="submit"]');
            setLoading(btn, true, 'Logging in...');

            try {
                const res = await fetch(`${API_BASE_URL}/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password }),
                });
                if (res.ok) {
                    const data = await res.json();
                    localStorage.setItem('token', data.token);
                    const displayName = data.name || email.split('@')[0];
                    localStorage.setItem('userName', displayName);
                    if (data.role) localStorage.setItem('userRole', data.role);
                    window.location.href = 'dashboard.html';
                } else {
                    const data = await res.json();
                    showError(errorEl, data.message || 'Invalid email or password.');
                }
            } catch {
                showError(errorEl, 'Server error. Is the backend running?');
            } finally {
                setLoading(btn, false, 'Login');
            }
        });
    }

    // tab navigation logic
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabPanes = document.querySelectorAll('.tab-pane');

    tabButtons.forEach(button => {
        button.addEventListener('click', () => {
            const target = button.getAttribute('data-tab');

            tabButtons.forEach(b => b.classList.remove('active'));
            tabPanes.forEach(p => {
                p.style.display = 'none';
                p.classList.remove('active');
            });

            button.classList.add('active');
            const pane = document.getElementById(`${target}Pane`);
            if (pane) {
                pane.style.display = 'block';
                pane.classList.add('active');
            }

            // Dashboard Widgets Visibility
            const statsStrip = document.getElementById('statsStrip');
            const actionBanner = document.querySelector('.action-banner');
            if (statsStrip) statsStrip.style.display = target === 'library' ? 'grid' : 'none';
            if (actionBanner) actionBanner.style.display = target === 'library' ? 'flex' : 'none';

            // Populate summarizer dropdown when switching to that tab
            if (target === 'summarizer' && typeof populateSummarizerDropdown === 'function') {
                populateSummarizerDropdown();
            }
            // Populate quiz dropdown and load history when switching to quiz tab
            if (target === 'quiz') {
                if (typeof populateQuizDropdown === 'function') populateQuizDropdown();
                if (typeof loadQuizHistory === 'function') loadQuizHistory();
            }
            // Populate chat dropdown
            if (target === 'chat' && typeof populateChatDropdown === 'function') {
                populateChatDropdown();
            }

            // Update URL hash without reloading the page
            if (window.location.hash !== '#' + target) {
                window.history.pushState(null, '', '#' + target);
            }
        });
    });

    // Check for hash on initial load to open the correct tab
    if (window.location.hash) {
        const hashTab = window.location.hash.substring(1);
        const targetBtn = document.querySelector(`.tab-btn[data-tab="${hashTab}"]`);
        if (targetBtn) {
            targetBtn.click();
        }
    }

    // library upload component
    const uploadArea = document.getElementById('uploadArea');
    const fileInput = document.getElementById('fileInput');
    const uploadStatus = document.getElementById('uploadStatus');
    const progressWrap = document.getElementById('uploadProgressWrap');
    const progressFill = document.getElementById('uploadProgressFill');
    const documentsList = document.getElementById('documentsList');
    const refreshBtn = document.getElementById('refreshDocsBtn');

    if (uploadArea && fileInput) {
        uploadArea.addEventListener('click', () => fileInput.click());
        uploadArea.addEventListener('dragover', (e) => { e.preventDefault(); uploadArea.classList.add('dragover'); });
        uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.classList.remove('dragover');
            if (e.dataTransfer.files.length) {
                fileInput.files = e.dataTransfer.files;
                handleFileUpload();
            }
        });
        fileInput.addEventListener('change', handleFileUpload);
    }

    if (refreshBtn) {
        refreshBtn.addEventListener('click', loadDocuments);
    }

    async function handleFileUpload() {
        if (!fileInput.files.length) return;
        const file = fileInput.files[0];
        const token = localStorage.getItem('token');
        if (!token) { window.location.href = 'login.html'; return; }

        setStatusMsg(uploadStatus, `Uploading ${file.name}…`, 'loading');
        if (progressWrap) {
            progressWrap.style.display = 'block';
            animateProgress(progressFill, 85, 1200);
        }

        const formData = new FormData();
        formData.append('file', file);

        try {
            const res = await fetch(`${API_BASE_URL}/documents/upload`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData,
            });

            if (progressFill) progressFill.style.width = '100%';
            setTimeout(() => { if (progressWrap) progressWrap.style.display = 'none'; }, 500);

            if (res.ok) {
                setStatusMsg(uploadStatus, `✅ "${file.name}" uploaded successfully!`, 'success');
                fileInput.value = '';
                await loadDocuments();
            } else {
                const data = await res.json();
                setStatusMsg(uploadStatus, data.message || 'Upload failed.', 'error');
            }
        } catch {
            setStatusMsg(uploadStatus, 'Server error during upload.', 'error');
            if (progressWrap) progressWrap.style.display = 'none';
        }
    }

    // Load documents list and stats
    if (documentsList) {
        loadDocuments();
        loadStats();
    }

    async function loadStats() {
        const token = localStorage.getItem('token');
        if (!token) return;
        try {
            const res = await fetch(`${API_BASE_URL}/stats`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                
                // Update header stats row (only four cards, shown once)
                const docEl = document.getElementById('statDocCountVal');
                const extEl = document.getElementById('statExtractCount');
                const wordsEl = document.getElementById('statWordsExtracted');
                const quizEl = document.getElementById('statQuizAccuracyVal');
                if (docEl) docEl.textContent = data.documents;
                if (extEl) extEl.textContent = data.summaries;
                if (wordsEl) wordsEl.textContent = data.wordsExtracted.toLocaleString();
                if (quizEl) quizEl.textContent = `${data.quizAccuracy}%`;

                // Render Continue Learning List
                const continueLearningList = document.getElementById('dashboardContinueLearning');
                if (continueLearningList && data.continueLearning) {
                    if (data.continueLearning.length === 0) {
                        continueLearningList.innerHTML = `<p style="color:var(--text-muted); font-size:0.9rem; padding:1rem 0; text-align:center;">No learning activities started yet. Upload a document below to begin!</p>`;
                    } else {
                        continueLearningList.innerHTML = data.continueLearning.map(item => {
                            let statusText = 'Continue Reading';
                            let progressPercent = item.progress || 0;
                            let statusClass = 'continue-reading';
                            
                            if (item.status === 'Quiz Pending') {
                                statusText = 'Quiz Pending';
                                statusClass = 'quiz-pending';
                                progressPercent = 75; // Set typical visual progress for quiz pending
                            } else if (item.status === 'Summary Pending') {
                                statusText = 'Continue Reading';
                                statusClass = 'continue-reading';
                                progressPercent = 30;
                            } else if (item.status.includes('Completed')) {
                                const pct = parseInt(item.status) || 0;
                                if (pct >= 100) {
                                    statusText = 'Completed';
                                    statusClass = 'completed';
                                    progressPercent = 100;
                                } else {
                                    statusText = 'Continue Reading';
                                    statusClass = 'continue-reading';
                                    progressPercent = pct;
                                }
                            } else {
                                progressPercent = item.progress || 0;
                                if (progressPercent >= 100) {
                                    statusText = 'Completed';
                                    statusClass = 'completed';
                                }
                            }
                            
                            // Find doc ID if matched in cachedDocs
                            const matchedDoc = cachedDocs.find(d => d.fileName === item.name);
                            const docId = matchedDoc ? matchedDoc.id : null;
                            const resumeOnClick = docId 
                                ? `onclick="resumeLearning(${docId}, '${escapeHtml(item.name)}', '${statusText}')"` 
                                : `onclick="document.getElementById('fileInput').click()"`;
                            
                            return `
                                <div class="continue-item">
                                    <div class="continue-info-wrap">
                                        <span class="continue-icon"><i data-lucide="book-open"></i></span>
                                        <div class="continue-meta">
                                            <span class="continue-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
                                            <div class="continue-progress-row">
                                                <div class="continue-progress-track">
                                                    <div class="continue-progress-fill" style="width: ${progressPercent}%;"></div>
                                                </div>
                                                <span class="continue-progress-val">${progressPercent}%</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="continue-actions-wrap">
                                        <span class="status-badge-modern ${statusClass}">${statusText}</span>
                                        <button class="btn-resume" ${resumeOnClick}>
                                            Resume <i data-lucide="play" style="width:12px; height:12px; fill:currentColor;"></i>
                                        </button>
                                    </div>
                                </div>
                            `;
                        }).join('');
                    }
                    if (window.lucide) lucide.createIcons();
                }

                // Render Smart AI Recommendation Card
                renderRecommendation(cachedDocs, data);
            }
        } catch(e) { console.error('Error loading stats', e); }
    }

    // Global handler for resume button in Continue Learning
    window.resumeLearning = function(docId, docName, statusText) {
        if (!docId) return;
        if (statusText === 'Quiz Pending') {
            window.triggerAiAction(docId, 'quiz', docName);
        } else {
            window.previewDocument(docId, docName);
        }
    };

    // Render AI study recommendations
    function renderRecommendation(docs, data) {
        const recCardContainer = document.getElementById('aiRecommendationCard');
        if (!recCardContainer) return;

        let recHtml = '';
        if (docs && docs.length > 0) {
            // Find a quiz pending item or default to the most recent doc
            const quizPendingItem = data.continueLearning ? data.continueLearning.find(item => item.status === 'Quiz Pending') : null;
            let targetDocName = '';
            let suggestedAction = 'Generate Quiz';
            let priority = 'High';
            let estimatedTime = '18 minutes';
            let docId = null;

            if (quizPendingItem) {
                const matched = docs.find(d => d.fileName === quizPendingItem.name);
                if (matched) {
                    docId = matched.id;
                    const topic = matched.topics && matched.topics.length > 0 ? matched.topics[0] : 'Compiler Design';
                    targetDocName = topic;
                    estimatedTime = `${Math.max(12, (matched.pages || 1) * 2)} minutes`;
                } else {
                    docId = docs[0].id;
                    targetDocName = docs[0].topics && docs[0].topics.length > 0 ? docs[0].topics[0] : 'Compiler Design';
                    estimatedTime = '18 minutes';
                }
            } else {
                // Otherwise pick the latest document
                const latestDoc = docs[0];
                docId = latestDoc.id;
                targetDocName = latestDoc.topics && latestDoc.topics.length > 0 ? latestDoc.topics[0] : 'General Study';
                suggestedAction = 'Generate Summary';
                priority = 'Medium';
                estimatedTime = `${Math.max(8, (latestDoc.pages || 1) * 2)} minutes`;
            }

            recHtml = `
                <div class="recommendation-card">
                    <div class="rec-header">
                        <span class="rec-badge-title"><i data-lucide="sparkles"></i> TODAY'S RECOMMENDATION</span>
                        <span class="rec-priority-badge ${priority.toLowerCase()}">${priority} Priority</span>
                    </div>
                    <div class="rec-body">
                        <h4 class="rec-title">Continue studying: <span class="highlight-text">${escapeHtml(targetDocName)}</span></h4>
                        <div class="rec-details-grid">
                            <div class="rec-detail-item">
                                <i data-lucide="clock"></i>
                                <span>Estimated Time: <strong>${estimatedTime}</strong></span>
                            </div>
                            <div class="rec-detail-item">
                                <i data-lucide="arrow-right-circle"></i>
                                <span>Suggested Action: <strong>${suggestedAction}</strong></span>
                            </div>
                        </div>
                    </div>
                    <div class="rec-footer">
                        <button class="btn btn-rec-start" onclick="triggerAiAction(${docId}, '${suggestedAction.toLowerCase().includes('quiz') ? 'quiz' : 'summarize'}', '${escapeHtml(docs.find(d => d.id === docId)?.fileName || '')}')">
                            Start Learning <i data-lucide="arrow-right"></i>
                        </button>
                    </div>
                </div>
            `;
        } else {
            // Recommendation for uploading first doc
            recHtml = `
                <div class="recommendation-card empty-rec">
                    <div class="rec-header">
                        <span class="rec-badge-title"><i data-lucide="sparkles"></i> TODAY'S RECOMMENDATION</span>
                        <span class="rec-priority-badge high">High Priority</span>
                    </div>
                    <div class="rec-body">
                        <h4 class="rec-title">Upload your first study document!</h4>
                        <p class="rec-subtext">EduBot will analyze your files, extract topics, generate custom summaries, and build interactive quizzes for you.</p>
                        <div class="rec-details-grid">
                            <div class="rec-detail-item">
                                <i data-lucide="clock"></i>
                                <span>Estimated Time: <strong>2 minutes</strong></span>
                            </div>
                            <div class="rec-detail-item">
                                <i data-lucide="arrow-right-circle"></i>
                                <span>Suggested Action: <strong>Upload PDF or TXT</strong></span>
                            </div>
                        </div>
                    </div>
                    <div class="rec-footer">
                        <button class="btn btn-rec-start" onclick="document.getElementById('fileInput').click()">
                            Upload File <i data-lucide="upload-cloud"></i>
                        </button>
                    </div>
                </div>
            `;
        }
        recCardContainer.innerHTML = recHtml;
        if (window.lucide) lucide.createIcons();
    }

    async function loadDocuments() {
        if (!documentsList) return;
        const token = localStorage.getItem('token');
        if (!token) return;

        documentsList.innerHTML = `
            <div class="skeleton-list">
                <div class="skeleton-item" style="height: 100px;"></div>
                <div class="skeleton-item" style="height: 100px;"></div>
                <div class="skeleton-item" style="height: 100px;"></div>
            </div>`;

        try {
            const res = await fetch(`${API_BASE_URL}/documents`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (res.ok) {
                const docs = await res.json();
                cachedDocs = docs;
                renderDocuments(docs);
                const statEl = document.getElementById('statDocCountVal');
                if (statEl) statEl.textContent = docs.length;
                loadStats();
            } else if (res.status === 401) {
                localStorage.removeItem('token');
                window.location.href = 'login.html';
                return;
            } else {
                documentsList.innerHTML = `<p class="empty-state" style="color:#ef4444;">Failed to load documents.</p>`;
            }
        } catch(err) {
            console.error(err);
            documentsList.innerHTML = `<p class="empty-state" style="color:#ef4444;">Server error loading documents.</p>`;
        }
    }

    function renderDocuments(docs) {
        if (!documentsList) return;
        if (docs.length === 0) {
            documentsList.innerHTML = `
                <div style="color:var(--text-muted); text-align:center; padding:3rem 1rem; background: var(--bg); border-radius: 12px; border: 1px dashed var(--border);">
                    <i data-lucide="inbox" style="width: 48px; height: 48px; color: var(--text-light); margin-bottom: 1rem;"></i>
                    <p style="font-size: 1.05rem; font-weight: 500;">No documents uploaded yet.</p>
                    <p style="font-size: 0.9rem; margin-top: 0.5rem;">Upload your first file above to get started!</p>
                </div>
            `;
            if (window.lucide) lucide.createIcons();
            return;
        }
        documentsList.innerHTML = docs.map(doc => {
            const isPdf = doc.fileName.toLowerCase().endsWith('.pdf');
            const icon = isPdf ? '📄' : '📝';
            const badge = isPdf
                ? `<span class="doc-badge doc-badge-pdf">PDF</span>`
                : `<span class="doc-badge doc-badge-txt">TXT</span>`;
            
            const topicsHtml = doc.topics && doc.topics.length > 0 
                ? doc.topics.map(t => `<span class="doc-topic-tag">${escapeHtml(t)}</span>`).join('')
                : '<span class="doc-topic-tag">General Study</span>';

            return `
                <div class="document-item">
                    <div class="document-header-row">
                        <div class="document-title-wrap" style="cursor:pointer;" onclick="previewDocument(${doc.id}, '${escapeHtml(doc.fileName)}')">
                            <span class="document-icon">${icon}</span>
                            <div class="document-meta-details">
                                <div class="document-name">${escapeHtml(doc.fileName)}</div>
                                <div class="document-date">Uploaded: ${doc.uploadedAt}</div>
                            </div>
                        </div>
                        <div class="document-right-actions">
                            ${badge}
                            <button class="btn-doc-delete" onclick="deleteDocument(${doc.id})" title="Delete document">
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                            </button>
                        </div>
                    </div>
                    
                    <div class="document-details-row">
                        <div class="doc-meta-item">
                            <span>Pages:</span> <strong>${doc.pages || 1}</strong>
                        </div>
                        <div class="doc-topics-list">
                            <span>Topics:</span>
                            ${topicsHtml}
                        </div>
                    </div>

                    <div class="ai-actions-bar">
                        <button class="ai-action-btn" onclick="triggerAiAction(${doc.id}, 'summarize', '${escapeHtml(doc.fileName)}')">
                            <i data-lucide="zap"></i> Summarize
                        </button>
                        <button class="ai-action-btn" onclick="triggerAiAction(${doc.id}, 'quiz', '${escapeHtml(doc.fileName)}')">
                            <i data-lucide="brain"></i> Generate Quiz
                        </button>
                        <button class="ai-action-btn" onclick="triggerAiAction(${doc.id}, 'flashcards', '${escapeHtml(doc.fileName)}')">
                            <i data-lucide="layers"></i> Make Flashcards
                        </button>
                        <button class="ai-action-btn" onclick="triggerAiAction(${doc.id}, 'chat', '${escapeHtml(doc.fileName)}')">
                            <i data-lucide="message-square"></i> Ask Document
                        </button>
                        <button class="ai-action-btn" onclick="triggerAiAction(${doc.id}, 'notes', '${escapeHtml(doc.fileName)}')">
                            <i data-lucide="file-signature"></i> Create Notes
                        </button>
                    </div>
                </div>`;
        }).join('');
        
        if (window.lucide) {
            lucide.createIcons();
        }

        // Populate dropdowns for Summarizer, Quiz, and Chat
        const selectOptions = `<option value="">-- Choose a document --</option>` + 
            docs.map(doc => `<option value="${doc.id}">${escapeHtml(doc.fileName)}</option>`).join('');
        
        const sumSelect = document.getElementById('summarizerDocSelect');
        const quizSelect = document.getElementById('quizDocSelect');
        const chatSelect = document.getElementById('chatDocSelect');
        
        if (sumSelect) sumSelect.innerHTML = selectOptions;
        if (quizSelect) quizSelect.innerHTML = selectOptions;
        if (chatSelect) chatSelect.innerHTML = selectOptions;
    }

    // ── AI Actions Router ───────────────────────────────────────────
    window.triggerAiAction = async function(docId, actionType, docName) {
        if (actionType === 'summarize') {
            const sumBtn = document.querySelector('.tab-btn[data-tab="summarizer"]');
            if (sumBtn) sumBtn.click();
            const sumSelect = document.getElementById('summarizerDocSelect');
            if (sumSelect) {
                sumSelect.value = docId;
                sumSelect.dispatchEvent(new Event('change'));
            }
            const btnSummarize = document.getElementById('btnSummarize');
            if (btnSummarize) {
                setTimeout(() => {
                    btnSummarize.click();
                }, 200);
            }
        }
        else if (actionType === 'quiz') {
            const quizBtn = document.querySelector('.tab-btn[data-tab="quiz"]');
            if (quizBtn) quizBtn.click();
            const quizSelect = document.getElementById('quizDocSelect');
            if (quizSelect) {
                quizSelect.value = docId;
                quizSelect.dispatchEvent(new Event('change'));
            }
            const generateBtn = document.getElementById('btnGenerateQuiz');
            if (generateBtn) {
                setTimeout(() => {
                    generateBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 150);
            }
        }
        else if (actionType === 'chat') {
            const chatBtn = document.querySelector('.tab-btn[data-tab="chat"]');
            if (chatBtn) chatBtn.click();
            const chatSelect = document.getElementById('chatDocSelect');
            if (chatSelect) {
                chatSelect.value = docId;
                chatSelect.dispatchEvent(new Event('change'));
            }
            const chatInput = document.getElementById('chatInput');
            if (chatInput) {
                setTimeout(() => {
                    chatInput.focus();
                }, 300);
            }
        }
        else if (actionType === 'flashcards') {
            await makeFlashcards(docId, docName);
        }
        else if (actionType === 'notes') {
            await makeNotes(docId, docName);
        }
    };

    // ── Flashcard Generator and Interactive View ────────────────────
    let currentFlashcards = [];
    let currentFlashcardIndex = 0;

    async function makeFlashcards(docId, docName) {
        const token = localStorage.getItem('token');
        if (!token) return;

        const modal = document.getElementById('flashcardsModal');
        const frontText = document.getElementById('flashcardFrontText');
        const backText = document.getElementById('flashcardBackText');
        const progressText = document.getElementById('flashcardProgress');
        const wrapper = document.getElementById('flashcardWrapper');
        
        if (modal) {
            document.getElementById('flashcardsModalTitle').textContent = `Flashcards: ${docName}`;
            frontText.textContent = "Generating flashcards using AI... please wait.";
            backText.textContent = "";
            progressText.textContent = "";
            
            // Reset layout views
            if (wrapper) {
                wrapper.style.display = 'block';
                wrapper.classList.remove('flipped');
            }
            const trackingBtns = document.getElementById('flashcardTrackingButtons');
            if (trackingBtns) trackingBtns.style.display = 'none';
            const finishedScreen = document.getElementById('flashcardsFinishedScreen');
            if (finishedScreen) finishedScreen.style.display = 'none';
            const pBar = document.getElementById('flashcardProgressBar');
            if (pBar) pBar.style.width = '0%';
            
            modal.style.display = 'flex';
        }

        try {
            const res = await fetch(`${API_BASE_URL}/ai/flashcards/document`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ documentId: docId })
            });

            if (res.ok) {
                const data = await res.json();
                
                // Initialize flashcards with status properties
                currentFlashcards = (data.flashcards || []).map((fc, idx) => ({
                    ...fc,
                    originalIndex: idx,
                    status: null // 'know' | 'review' | null
                }));
                currentFlashcardIndex = 0;

                if (currentFlashcards.length === 0) {
                    frontText.textContent = "No flashcards could be generated for this document.";
                    return;
                }

                showFlashcard(0);
            } else {
                frontText.textContent = "Failed to generate flashcards. Please try again later.";
            }
        } catch (err) {
            console.error(err);
            frontText.textContent = "An error occurred while generating flashcards.";
        }
    }

    function showFlashcard(index) {
        if (index < 0 || index >= currentFlashcards.length) return;
        currentFlashcardIndex = index;
        
        const frontText = document.getElementById('flashcardFrontText');
        const backText = document.getElementById('flashcardBackText');
        const progressText = document.getElementById('flashcardProgress');
        const badgeTop = document.getElementById('flashcardBadgeTop');
        const pBar = document.getElementById('flashcardProgressBar');
        const wrapper = document.getElementById('flashcardWrapper');
        const trackingBtns = document.getElementById('flashcardTrackingButtons');
        const finishedScreen = document.getElementById('flashcardsFinishedScreen');

        if (wrapper) {
            wrapper.style.display = 'block';
            wrapper.classList.remove('flipped');
        }
        if (trackingBtns) trackingBtns.style.display = 'flex';
        if (finishedScreen) finishedScreen.style.display = 'none';

        // Update Text & Badges
        setTimeout(() => {
            frontText.textContent = currentFlashcards[index].front;
            backText.textContent = currentFlashcards[index].back;
        }, 150);

        const cardNum = index + 1;
        const total = currentFlashcards.length;
        if (progressText) progressText.textContent = `${cardNum} / ${total}`;
        if (badgeTop) badgeTop.textContent = `Card ${cardNum} of ${total}`;

        // Update Progress Bar
        const pct = total ? (cardNum / total) * 100 : 0;
        if (pBar) pBar.style.width = `${pct}%`;

        // Update Navigation Button States
        const btnPrev = document.getElementById('btnPrevFlashcard');
        const btnNext = document.getElementById('btnNextFlashcard');
        if (btnPrev) btnPrev.disabled = index === 0;
        if (btnNext) btnNext.disabled = index === total - 1;

        // Highlight tracking buttons if previously selected
        const currentCard = currentFlashcards[index];
        const btnReview = document.querySelector('.btn-track.review-again');
        const btnKnow = document.querySelector('.btn-track.know-this');
        if (btnReview) btnReview.classList.toggle('selected', currentCard.status === 'review');
        if (btnKnow) btnKnow.classList.toggle('selected', currentCard.status === 'know');

        if (window.lucide) lucide.createIcons();
    }

    window.flipFlashcard = function() {
        const wrapper = document.getElementById('flashcardWrapper');
        const finishedScreen = document.getElementById('flashcardsFinishedScreen');
        if (finishedScreen && finishedScreen.style.display !== 'none') return; // Don't flip on completion screen
        if (wrapper) wrapper.classList.toggle('flipped');
    };

    window.prevFlashcard = function(event) {
        if (event) event.stopPropagation();
        if (currentFlashcardIndex > 0) {
            showFlashcard(currentFlashcardIndex - 1);
        }
    };

    window.nextFlashcard = function(event) {
        if (event) event.stopPropagation();
        if (currentFlashcardIndex < currentFlashcards.length - 1) {
            showFlashcard(currentFlashcardIndex + 1);
        }
    };

    window.closeFlashcardsModal = function() {
        const modal = document.getElementById('flashcardsModal');
        if (modal) modal.style.display = 'none';
    };

    // Tracking buttons (Know this / Review Again)
    window.trackCardLearning = function(known, event) {
        if (event) event.stopPropagation();
        if (currentFlashcards.length === 0) return;
        
        const currentCard = currentFlashcards[currentFlashcardIndex];
        currentCard.status = known ? 'know' : 'review';
        
        // Highlight selection
        const btnReview = document.querySelector('.btn-track.review-again');
        const btnKnow = document.querySelector('.btn-track.know-this');
        if (btnReview) btnReview.classList.toggle('selected', !known);
        if (btnKnow) btnKnow.classList.toggle('selected', known);
        
        // Brief timeout for user satisfaction, then auto-advance or finish
        setTimeout(() => {
            if (currentFlashcardIndex < currentFlashcards.length - 1) {
                showFlashcard(currentFlashcardIndex + 1);
            } else {
                showFinishedScreen();
            }
        }, 300);
    };

    function showFinishedScreen() {
        const wrapper = document.getElementById('flashcardWrapper');
        const trackingBtns = document.getElementById('flashcardTrackingButtons');
        const finishedScreen = document.getElementById('flashcardsFinishedScreen');
        
        if (wrapper) wrapper.style.display = 'none';
        if (trackingBtns) trackingBtns.style.display = 'none';
        
        if (finishedScreen) {
            finishedScreen.style.display = 'flex';
            
            const knowCount = currentFlashcards.filter(fc => fc.status === 'know').length;
            const reviewCount = currentFlashcards.filter(fc => fc.status === 'review').length;
            
            const elKnow = document.getElementById('finStatKnowCount');
            const elReview = document.getElementById('finStatReviewCount');
            if (elKnow) elKnow.textContent = knowCount;
            if (elReview) elReview.textContent = reviewCount;
        }

        const badgeTop = document.getElementById('flashcardBadgeTop');
        if (badgeTop) badgeTop.textContent = `Completed`;
        const pBar = document.getElementById('flashcardProgressBar');
        if (pBar) pBar.style.width = '100%';

        if (window.lucide) lucide.createIcons();
    }

    // Shuffle Flashcards
    window.shuffleFlashcards = function(event) {
        if (event) event.stopPropagation();
        if (!currentFlashcards || currentFlashcards.length <= 1) return;
        
        // Fisher-Yates shuffle
        for (let i = currentFlashcards.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [currentFlashcards[i], currentFlashcards[j]] = [currentFlashcards[j], currentFlashcards[i]];
        }
        showFlashcard(0);
    };

    // Restart Session
    window.restartFlashcards = function(event) {
        if (event) event.stopPropagation();
        currentFlashcards.forEach(fc => {
            fc.status = null;
        });
        showFlashcard(0);
    };

    // Keyboard support helper
    window.handleFlashcardKeydown = function(e) {
        const modal = document.getElementById('flashcardsModal');
        if (!modal || modal.style.display !== 'flex') return;
        
        // If finished screen is active, block standard controls
        const finishedScreen = document.getElementById('flashcardsFinishedScreen');
        if (finishedScreen && finishedScreen.style.display !== 'none') return;
        
        if (e.key === 'ArrowLeft') {
            window.prevFlashcard(e);
        } else if (e.key === 'ArrowRight') {
            window.nextFlashcard(e);
        } else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            window.flipFlashcard();
        }
    };

    // Register keyboard listener only once globally
    if (!window.hasFlashcardKeyListener) {
        window.addEventListener('keydown', (e) => {
            window.handleFlashcardKeydown(e);
        });
        window.hasFlashcardKeyListener = true;
    }

    // ── Study Notes Generator and Print View ───────────────────────
    let generatedNotesMarkdown = '';

    async function makeNotes(docId, docName) {
        const token = localStorage.getItem('token');
        if (!token) return;

        const modal = document.getElementById('notesModal');
        const notesContent = document.getElementById('notesModalContent');
        
        if (modal) {
            document.getElementById('notesModalTitle').textContent = `Study Notes: ${docName}`;
            notesContent.innerHTML = `
                <div style="text-align:center; padding: 2.5rem 0;">
                    <span class="spinner"></span>
                    <p style="margin-top: 1rem; color: var(--text-muted); font-weight: 500;">Generating study notes using AI... this may take a moment.</p>
                </div>
            `;
            modal.style.display = 'flex';
        }

        try {
            const res = await fetch(`${API_BASE_URL}/ai/notes/document`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ documentId: docId })
            });

            if (res.ok) {
                const data = await res.json();
                generatedNotesMarkdown = data.notes || '';
                notesContent.innerHTML = formatMarkdown(generatedNotesMarkdown);
            } else {
                notesContent.innerHTML = `<p style="color:var(--danger);">Failed to generate study notes. Please try again later.</p>`;
            }
        } catch (err) {
            console.error(err);
            notesContent.innerHTML = `<p style="color:var(--danger);">An error occurred while generating study notes.</p>`;
        }
    }

    function formatMarkdown(md) {
        if (!md) return '';
        let html = md
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/^### (.*$)/gim, '<h3>$1</h3>')
            .replace(/^## (.*$)/gim, '<h2>$1</h2>')
            .replace(/^# (.*$)/gim, '<h1>$1</h1>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/^\s*\-\s+(.*$)/gim, '<li>$1</li>');
        
        html = html.replace(/(<li>.*<\/li>)/g, '<ul>$1</ul>');
        html = html.replace(/<\/ul>\s*<ul>/g, ''); 
        
        html = html.split('\n\n').map(p => {
            if (p.trim().startsWith('<h') || p.trim().startsWith('<ul') || p.trim().startsWith('<ol')) return p;
            return `<p>${p.replace(/\n/g, '<br>')}</p>`;
        }).join('');
        
        return html;
    }

    window.closeNotesModal = function() {
        const modal = document.getElementById('notesModal');
        if (modal) modal.style.display = 'none';
    };

    window.printNotes = function() {
        const printWindow = window.open('', '_blank');
        printWindow.document.write(`
            <html>
                <head>
                    <title>Study Notes</title>
                    <style>
                        body { font-family: sans-serif; padding: 2.5rem; line-height: 1.6; color: #334155; }
                        h1 { color: #1e1b4b; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.5rem; }
                        h2 { color: #312e81; margin-top: 2rem; }
                        h3 { color: #4338ca; }
                        ul { padding-left: 1.5rem; }
                        li { margin-bottom: 0.5rem; }
                        p { margin-bottom: 1rem; }
                    </style>
                </head>
                <body>
                    ${formatMarkdown(generatedNotesMarkdown)}
                    <script>window.print();</script>
                </body>
            </html>
        `);
        printWindow.document.close();
    };

    // ── Delete Document ─────────────────────────────────────────────
    window.deleteDocument = async function (docId) {
        if (!confirm('Are you sure you want to delete this document?')) return;
        const token = localStorage.getItem('token');
        if (!token) return;

        try {
            const res = await fetch(`${API_BASE_URL}/documents/${docId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (res.ok) {
                showToast('Document deleted successfully!', 'success');
                await loadDocuments();
            } else {
                showToast('Failed to delete document.', 'error');
            }
        } catch {
            showToast('Server error deleting document.', 'error');
        }
    };

    // ── Preview Document ────────────────────────────────────────────
    window.previewDocument = async function (docId, fileName) {
        const token = localStorage.getItem('token');
        if (!token) return;
        const modal = document.getElementById('docPreviewModal');
        if (!modal) return;

        modal.style.display = 'block';
        modal.innerHTML = `
            <div class="modal-overlay" onclick="closePreviewModal(event)">
                <div class="modal-content" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>📄 ${escapeHtml(fileName)}</h3>
                        <button class="modal-close" onclick="closePreviewModal()">&times;</button>
                    </div>
                    <div class="modal-body">
                        <div class="loading-spinner" style="margin:2rem auto;"></div>
                    </div>
                </div>
            </div>`;

        try {
            const res = await fetch(`${API_BASE_URL}/documents/${docId}/content`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (res.ok) {
                const data = await res.json();
                modal.querySelector('.modal-body').textContent = data.text || '(Empty document)';
            } else {
                modal.querySelector('.modal-body').textContent = 'Failed to load document content.';
            }
        } catch {
            modal.querySelector('.modal-body').textContent = 'Server error loading content.';
        }
    };

    window.closePreviewModal = function (e) {
        if (e && e.target !== e.currentTarget) return;
        const modal = document.getElementById('docPreviewModal');
        if (modal) { modal.style.display = 'none'; modal.innerHTML = ''; }
    };

    // pdf text extractor feature
    const extractorUploadArea = document.getElementById('extractorUploadArea');
    const extractorFileInput = document.getElementById('extractorFileInput');
    const extractorStatus = document.getElementById('extractorStatus');
    const extractorLoading = document.getElementById('extractorLoading');
    const extractorWorkspace = document.getElementById('extractorWorkspace');
    const extractorViewer = document.getElementById('extractorViewer');
    const extractorSearchInput = document.getElementById('extractorSearchInput');
    const searchMatchCount = document.getElementById('searchMatchCount');
    const btnCopyText = document.getElementById('btnCopyText');
    const btnDownloadText = document.getElementById('btnDownloadText');
    const btnClearExtractor = document.getElementById('btnClearExtractor');
    const btnExtractAnother = document.getElementById('btnExtractAnother');

    const statFileName = document.getElementById('statFileName');
    const statCharCount = document.getElementById('statCharCount');
    const statWordCount = document.getElementById('statWordCount');
    const statLineCount = document.getElementById('statLineCount');

    let currentExtractedText = '';
    let currentFileName = '';

    if (extractorUploadArea && extractorFileInput) {
        extractorUploadArea.addEventListener('click', () => extractorFileInput.click());
        extractorUploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            extractorUploadArea.classList.add('dragover');
        });
        extractorUploadArea.addEventListener('dragleave', () => {
            extractorUploadArea.classList.remove('dragover');
        });
        extractorUploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            extractorUploadArea.classList.remove('dragover');
            if (e.dataTransfer.files.length) {
                extractorFileInput.files = e.dataTransfer.files;
                handlePdfExtraction();
            }
        });
        extractorFileInput.addEventListener('change', handlePdfExtraction);
    }

    async function handlePdfExtraction() {
        if (!extractorFileInput.files.length) return;
        const file = extractorFileInput.files[0];

        if (!file.name.toLowerCase().endsWith('.pdf')) {
            setStatusMsg(extractorStatus, '⚠️ Only PDF files (.pdf) are supported for text extraction.', 'error');
            extractorFileInput.value = '';
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setStatusMsg(extractorStatus, '⚠️ File size exceeds 10MB limit.', 'error');
            extractorFileInput.value = '';
            return;
        }

        extractorUploadArea.style.display = 'none';
        extractorStatus.style.display = 'none';
        extractorWorkspace.style.display = 'none';
        extractorLoading.style.display = 'flex';

        const formData = new FormData();
        formData.append('file', file);

        try {
            const res = await fetch(`${API_BASE_URL}/pdf/extract`, {
                method: 'POST',
                body: formData,
            });
            extractorLoading.style.display = 'none';

            if (res.ok) {
                const data = await res.json();
                currentExtractedText = data.text || '';
                currentFileName = file.name;

                const words = currentExtractedText.trim() === '' ? 0 : currentExtractedText.trim().split(/\s+/).length;
                const lines = currentExtractedText === '' ? 0 : currentExtractedText.split('\n').length;

                if (statFileName) statFileName.textContent = file.name;
                if (statCharCount) statCharCount.textContent = currentExtractedText.length.toLocaleString();
                if (statWordCount) statWordCount.textContent = words.toLocaleString();
                if (statLineCount) statLineCount.textContent = lines.toLocaleString();

                extractorViewer.textContent = currentExtractedText;
                if (extractorSearchInput) extractorSearchInput.value = '';
                if (searchMatchCount) searchMatchCount.style.display = 'none';

                extractorWorkspace.style.display = 'block';

                sessionExtractions++;
                sessionWordsExtracted += words;
                updateSessionStats();
            } else {
                const data = await res.json();
                setStatusMsg(extractorStatus, data.message || '❌ Text extraction failed.', 'error');
                extractorUploadArea.style.display = 'block';
                extractorFileInput.value = '';
            }
        } catch {
            extractorLoading.style.display = 'none';
            setStatusMsg(extractorStatus, '❌ Server error during PDF extraction. Is the backend running?', 'error');
            extractorUploadArea.style.display = 'block';
            extractorFileInput.value = '';
        }
    }

    // ── Copy ────────────────────────────────────────────────────────
    if (btnCopyText) {
        btnCopyText.addEventListener('click', async () => {
            if (!currentExtractedText) return;
            try {
                await navigator.clipboard.writeText(currentExtractedText);
                const orig = btnCopyText.innerHTML;
                btnCopyText.innerHTML = '✅ Copied!';
                setTimeout(() => { btnCopyText.innerHTML = orig; }, 2000);
            } catch {
                showToast('Copy failed. Please select and copy the text manually.', 'error');
            }
        });
    }

    // ── Download ─────────────────────────────────────────────────────
    if (btnDownloadText) {
        btnDownloadText.addEventListener('click', () => {
            if (!currentExtractedText) return;
            const blob = new Blob([currentExtractedText], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = currentFileName.replace(/\.pdf$/i, '_extracted.txt') || 'extracted_text.txt';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        });
    }

    // ── Clear ────────────────────────────────────────────────────────
    function resetExtractor() {
        currentExtractedText = '';
        currentFileName = '';
        if (extractorViewer) extractorViewer.textContent = '';
        if (extractorFileInput) extractorFileInput.value = '';
        if (extractorSearchInput) extractorSearchInput.value = '';
        if (searchMatchCount) searchMatchCount.style.display = 'none';
        extractorWorkspace.style.display = 'none';
        extractorStatus.style.display = 'none';
        extractorLoading.style.display = 'none';
        extractorUploadArea.style.display = 'block';
    }

    if (btnClearExtractor) btnClearExtractor.addEventListener('click', resetExtractor);
    if (btnExtractAnother) btnExtractAnother.addEventListener('click', resetExtractor);

    // ── Search / Highlight ───────────────────────────────────────────
    if (extractorSearchInput) {
        extractorSearchInput.addEventListener('input', (e) => {
            const query = e.target.value.trim();

            if (!query) {
                extractorViewer.textContent = currentExtractedText;
                if (searchMatchCount) searchMatchCount.style.display = 'none';
                return;
            }

            const escapedText = escapeHtml(currentExtractedText);
            const escapedQuery = query.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
            const regex = new RegExp(`(${escapedQuery})`, 'gi');
            const matches = (currentExtractedText.match(regex) || []).length;

            const highlighted = escapedText.replace(regex, '<span class="search-highlight">$1</span>');
            extractorViewer.innerHTML = highlighted;

            if (searchMatchCount) {
                searchMatchCount.textContent = `${matches} match${matches !== 1 ? 'es' : ''}`;
                searchMatchCount.style.display = matches > 0 ? 'inline' : 'none';
            }
        });
    }

    // ai summarizer logic
    const btnSummarize = document.getElementById('btnSummarize');
    const summarizerDocSelect = document.getElementById('summarizerDocSelect');
    const summarizerTextInput = document.getElementById('summarizerTextInput');
    const summarizerLoading = document.getElementById('summarizerLoading');
    const summarizerResult = document.getElementById('summarizerResult');
    const summarizerStatus = document.getElementById('summarizerStatus');

    function populateSummarizerDropdown() {
        if (!summarizerDocSelect) return;
        const currentVal = summarizerDocSelect.value;
        summarizerDocSelect.innerHTML = '<option value="">-- Choose a document --</option>';
        cachedDocs.forEach(doc => {
            const opt = document.createElement('option');
            opt.value = doc.id;
            opt.textContent = doc.fileName;
            summarizerDocSelect.appendChild(opt);
        });
        if (currentVal) summarizerDocSelect.value = currentVal;
    }

    if (btnSummarize) {
        btnSummarize.addEventListener('click', async () => {
            const selectedDocId = summarizerDocSelect ? summarizerDocSelect.value : '';
            const pastedText = summarizerTextInput ? summarizerTextInput.value.trim() : '';

            if (!selectedDocId && !pastedText) {
                setStatusMsg(summarizerStatus, '⚠️ Please select a document or paste text to summarize.', 'error');
                return;
            }

            // Hide previous results
            if (summarizerResult) summarizerResult.style.display = 'none';
            if (summarizerStatus) summarizerStatus.style.display = 'none';
            if (summarizerLoading) summarizerLoading.style.display = 'flex';
            btnSummarize.disabled = true;

            try {
                let res;
                const token = localStorage.getItem('token');

                if (selectedDocId) {
                    // Summarize from document
                    res = await fetch(`${API_BASE_URL}/ai/summarize/document`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`,
                        },
                        body: JSON.stringify({ documentId: parseInt(selectedDocId) }),
                    });
                } else {
                    // Summarize pasted text
                    res = await fetch(`${API_BASE_URL}/ai/summarize/text`, {
                        method: 'POST',
                        headers: { 
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({ text: pastedText }),
                    });
                }

                if (summarizerLoading) summarizerLoading.style.display = 'none';

                if (res.ok) {
                    const data = await res.json();
                    if (summarizerResult) {
                        summarizerResult.style.display = 'block';
                        summarizerResult.innerHTML = `
                            <div class="summary-result">
                                <h4>✨ AI Summary${data.documentName ? ' — ' + escapeHtml(data.documentName) : ''}</h4>
                                <div class="summary-text">${escapeHtml(data.summary)}</div>
                                <div class="summary-actions">
                                    <button class="toolbar-btn" onclick="copySummary()">
                                        📋 Copy Summary
                                    </button>
                                </div>
                            </div>`;
                        loadStats();
                    }
                } else {
                    const data = await res.json();
                    setStatusMsg(summarizerStatus, data.message || '❌ Summarization failed.', 'error');
                }
            } catch {
                if (summarizerLoading) summarizerLoading.style.display = 'none';
                setStatusMsg(summarizerStatus, '❌ Server error. Is the backend running?', 'error');
            } finally {
                btnSummarize.disabled = false;
            }
        });
    }

    window.copySummary = async function () {
        const el = document.querySelector('.summary-text');
        if (!el) return;
        try {
            await navigator.clipboard.writeText(el.textContent);
            showToast('Summary copied to clipboard!', 'success');
        } catch {
            showToast('Copy failed.', 'error');
        }
    };

    // ai quiz generator feature
    let quizQuestions = [];
    let quizCurrentIndex = 0;
    let quizScore = 0;
    let quizAnswered = false;
    let sessionQuizzesTaken = 0;

    const quizDocSelect     = document.getElementById('quizDocSelect');
    const quizTextInput     = document.getElementById('quizTextInput');
    const quizStatus        = document.getElementById('quizStatus');
    const quizLoading       = document.getElementById('quizLoading');
    const quizSetupPanel    = document.getElementById('quizSetupPanel');
    const quizArena         = document.getElementById('quizArena');
    const quizCard          = document.getElementById('quizCard');
    const quizResultScreen  = document.getElementById('quizResultScreen');
    const quizProgressFill  = document.getElementById('quizProgressFill');
    const quizProgressLabel = document.getElementById('quizProgressLabel');
    const quizScoreBadge    = document.getElementById('quizScoreBadge');
    const quizQuestionNumber= document.getElementById('quizQuestionNumber');
    const quizQuestionText  = document.getElementById('quizQuestionText');
    const quizOptionsEl     = document.getElementById('quizOptions');
    const quizExplanation   = document.getElementById('quizExplanation');
    const quizNextBtn       = document.getElementById('quizNextBtn');
    const btnGenerateQuiz   = document.getElementById('btnGenerateQuiz');
    const btnRetakeQuiz     = document.getElementById('btnRetakeQuiz');
    const btnNewQuiz        = document.getElementById('btnNewQuiz');

    // Customizer elements
    const quizQuestionCountSelect = document.getElementById('quizQuestionCount');
    const quizDifficulty = document.getElementById('quizDifficulty');
    const quizLanguage = document.getElementById('quizLanguage');
    const typeMcq = document.getElementById('typeMcq');
    const typeTrueFalse = document.getElementById('typeTrueFalse');
    const btnTogglePasteText = document.getElementById('btnTogglePasteText');
    const pasteTextWrap = document.getElementById('pasteTextWrap');
    const pasteToggleIcon = document.getElementById('pasteToggleIcon');

    // Populate quiz document dropdown from cachedDocs
    function populateQuizDropdown() {
        if (!quizDocSelect) return;
        const currentVal = quizDocSelect.value;
        quizDocSelect.innerHTML = '<option value="">-- Choose a document --</option>';
        cachedDocs.forEach(doc => {
            const opt = document.createElement('option');
            opt.value = doc.id;
            opt.textContent = doc.fileName;
            quizDocSelect.appendChild(opt);
        });
        if (currentVal) quizDocSelect.value = currentVal;
    }

    // Toggle custom text paste area
    if (btnTogglePasteText && pasteTextWrap) {
        btnTogglePasteText.addEventListener('click', () => {
            const isHidden = pasteTextWrap.style.display === 'none';
            pasteTextWrap.style.display = isHidden ? 'block' : 'none';
            if (pasteToggleIcon) {
                if (isHidden) {
                    pasteToggleIcon.style.transform = 'rotate(180deg)';
                } else {
                    pasteToggleIcon.style.transform = 'rotate(0deg)';
                }
            }
        });
    }

    // Generate Quiz button
    if (btnGenerateQuiz) {
        btnGenerateQuiz.addEventListener('click', async () => {
            const selectedDocId = quizDocSelect ? quizDocSelect.value : '';
            const pastedText = quizTextInput ? quizTextInput.value.trim() : '';

            if (!selectedDocId && !pastedText) {
                setStatusMsg(quizStatus, '⚠️ Please select a document or paste text to generate a quiz.', 'error');
                return;
            }

            // Get count from dropdown
            let count = 10;
            if (quizQuestionCountSelect) {
                count = parseInt(quizQuestionCountSelect.value);
            }

            // Get difficulty
            const difficulty = quizDifficulty ? quizDifficulty.value : 'Medium';

            // Get question types
            const questionTypes = [];
            if (typeMcq && typeMcq.checked) questionTypes.push('MCQ');
            if (typeTrueFalse && typeTrueFalse.checked) questionTypes.push('True/False');

            if (questionTypes.length === 0) {
                setStatusMsg(quizStatus, '⚠️ Please select at least one question type (MCQ or True/False).', 'error');
                return;
            }

            // Get language
            const language = quizLanguage ? quizLanguage.value : 'English';

            if (quizStatus) quizStatus.style.display = 'none';
            if (quizLoading) quizLoading.style.display = 'flex';
            btnGenerateQuiz.disabled = true;

            try {
                let res;
                const token = localStorage.getItem('token');

                if (selectedDocId) {
                    res = await fetch(`${API_BASE_URL}/quiz/generate/document`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`,
                        },
                        body: JSON.stringify({ 
                            documentId: parseInt(selectedDocId), 
                            questionCount: count,
                            difficulty: difficulty,
                            questionTypes: questionTypes,
                            language: language
                        }),
                    });
                } else {
                    res = await fetch(`${API_BASE_URL}/quiz/generate/text`, {
                        method: 'POST',
                        headers: { 
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({ 
                            text: pastedText, 
                            questionCount: count,
                            difficulty: difficulty,
                            questionTypes: questionTypes,
                            language: language
                        }),
                    });
                }

                if (quizLoading) quizLoading.style.display = 'none';

                if (res.ok) {
                    const data = await res.json();
                    quizQuestions = (data.questions || []).slice(0, count);

                    if (quizQuestions.length === 0) {
                        setStatusMsg(quizStatus, '⚠️ No questions were generated. Try with more text.', 'error');
                    } else {
                        startQuiz();
                    }
                } else {
                    const data = await res.json();
                    setStatusMsg(quizStatus, data.message || '❌ Failed to generate quiz.', 'error');
                }
            } catch {
                if (quizLoading) quizLoading.style.display = 'none';
                setStatusMsg(quizStatus, '❌ Server error. Is the backend running?', 'error');
            } finally {
                btnGenerateQuiz.disabled = false;
            }
        });
    }

    // Quiz timer state variables
    let quizTimerInterval = null;
    let quizRemainingTime = 0;
    let quizTimeLimitSeconds = 0;

    function startQuiz() {
        quizCurrentIndex = 0;
        quizScore = 0;
        quizAnswered = false;

        const limitSelect = document.getElementById('quizTimeLimit');
        quizTimeLimitSeconds = limitSelect ? parseInt(limitSelect.value) : 0;

        if (quizSetupPanel) quizSetupPanel.style.display = 'none';
        if (quizArena) quizArena.style.display = 'block';
        if (quizCard) quizCard.style.display = 'block';
        if (quizResultScreen) quizResultScreen.style.display = 'none';
        
        // Hide review section initially
        const reviewSection = document.getElementById('quizReviewSection');
        if (reviewSection) reviewSection.style.display = 'none';

        renderQuestion();
    }

    function renderQuestion() {
        if (quizCurrentIndex >= quizQuestions.length) {
            showQuizResult();
            return;
        }

        quizAnswered = false;
        const q = quizQuestions[quizCurrentIndex];
        const total = quizQuestions.length;
        const answered = quizCurrentIndex;

        // Progress
        const pct = (answered / total) * 100;
        if (quizProgressFill) quizProgressFill.style.width = `${pct}%`;
        if (quizProgressLabel) quizProgressLabel.textContent = `Question ${quizCurrentIndex + 1} of ${total}`;
        if (quizScoreBadge) quizScoreBadge.textContent = `Score: ${quizScore}/${answered}`;

        // Question
        if (quizQuestionNumber) quizQuestionNumber.textContent = `Q${quizCurrentIndex + 1}`;
        if (quizQuestionText) quizQuestionText.textContent = q.question;

        // Options
        if (quizOptionsEl) {
            const letters = ['A', 'B', 'C', 'D'];
            quizOptionsEl.innerHTML = q.options.map((opt, i) => `
                <div class="quiz-option" data-index="${i}" role="button" tabindex="0">
                    <span class="quiz-option-letter">${letters[i]}</span>
                    <span>${escapeHtml(opt)}</span>
                </div>
            `).join('');

            quizOptionsEl.querySelectorAll('.quiz-option').forEach(optEl => {
                optEl.addEventListener('click', () => handleAnswer(parseInt(optEl.getAttribute('data-index'))));
                optEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') handleAnswer(parseInt(optEl.getAttribute('data-index'))); });
            });
        }

        // Reset explanation & next button
        if (quizExplanation) { quizExplanation.style.display = 'none'; quizExplanation.innerHTML = ''; }
        if (quizNextBtn) quizNextBtn.style.display = 'none';

        // Setup Timer
        if (quizTimerInterval) clearInterval(quizTimerInterval);
        
        const timerContainer = document.getElementById('quizTimerContainer');
        const timerBarTrack = document.getElementById('quizTimerBarTrack');
        const timerBarFill = document.getElementById('quizTimerBarFill');
        const timerText = document.getElementById('quizTimerText');

        if (quizTimeLimitSeconds > 0) {
            if (timerContainer) timerContainer.style.display = 'flex';
            if (timerBarTrack) timerBarTrack.style.display = 'block';
            
            quizRemainingTime = quizTimeLimitSeconds;
            if (timerText) timerText.textContent = `${quizRemainingTime}s`;
            if (timerBarFill) {
                timerBarFill.style.width = '100%';
                timerBarFill.style.background = 'var(--accent)';
                timerBarFill.style.transition = 'width 1s linear';
            }

            quizTimerInterval = setInterval(() => {
                quizRemainingTime--;
                if (timerText) timerText.textContent = `${quizRemainingTime}s`;
                
                const ratio = Math.max(0, quizRemainingTime / quizTimeLimitSeconds);
                if (timerBarFill) {
                    timerBarFill.style.width = `${ratio * 100}%`;
                    if (quizRemainingTime <= 5) {
                        timerBarFill.style.background = 'var(--danger)';
                    }
                }

                if (quizRemainingTime <= 0) {
                    clearInterval(quizTimerInterval);
                    quizTimerInterval = null;
                    handleAnswer(-1); // Timeout
                }
            }, 1000);
        } else {
            if (timerContainer) timerContainer.style.display = 'none';
            if (timerBarTrack) timerBarTrack.style.display = 'none';
        }
    }

    function handleAnswer(selectedIndex) {
        if (quizAnswered) return;
        quizAnswered = true;

        // Stop the timer
        if (quizTimerInterval) {
            clearInterval(quizTimerInterval);
            quizTimerInterval = null;
        }
        
        const timerBarTrack = document.getElementById('quizTimerBarTrack');
        if (timerBarTrack) timerBarTrack.style.display = 'none';

        const q = quizQuestions[quizCurrentIndex];
        q.userAnswerIndex = selectedIndex; // Track answer for detailed review
        const correct = q.correctIndex;
        const allOptions = quizOptionsEl.querySelectorAll('.quiz-option');

        allOptions.forEach(o => o.classList.add('answered'));

        if (selectedIndex === -1) {
            // Time out
            allOptions[correct].classList.add('reveal-correct');
            if (quizExplanation) {
                quizExplanation.innerHTML = `<strong style="color:var(--danger);">⏰ Time's Up!</strong> ${escapeHtml(q.explanation)}`;
                quizExplanation.style.display = 'block';
            }
        } else if (selectedIndex === correct) {
            quizScore++;
            allOptions[selectedIndex].classList.add('correct');
            if (quizExplanation && q.explanation) {
                quizExplanation.innerHTML = `<strong>✨ Correct!</strong> ${escapeHtml(q.explanation)}`;
                quizExplanation.style.display = 'block';
            }
        } else {
            allOptions[selectedIndex].classList.add('incorrect');
            allOptions[correct].classList.add('reveal-correct');
            if (quizExplanation && q.explanation) {
                quizExplanation.innerHTML = `<strong>💡 Explanation:</strong> ${escapeHtml(q.explanation)}`;
                quizExplanation.style.display = 'block';
            }
        }

        // Update score in header
        if (quizScoreBadge) quizScoreBadge.textContent = `Score: ${quizScore}/${quizCurrentIndex + 1}`;

        // Show Next or Finish button
        if (quizNextBtn) {
            quizNextBtn.style.display = 'inline-flex';
            quizNextBtn.textContent = quizCurrentIndex + 1 < quizQuestions.length ? 'Next →' : 'See Results 🏆';
        }
    }

    if (quizNextBtn) {
        quizNextBtn.addEventListener('click', () => {
            quizCurrentIndex++;
            renderQuestion();
        });
    }

    function triggerConfetti() {
        const confettiContainer = document.createElement('div');
        confettiContainer.style.position = 'fixed';
        confettiContainer.style.top = '0';
        confettiContainer.style.left = '0';
        confettiContainer.style.width = '100vw';
        confettiContainer.style.height = '100vh';
        confettiContainer.style.pointerEvents = 'none';
        confettiContainer.style.zIndex = '9999';
        document.body.appendChild(confettiContainer);

        const colors = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#3b82f6', '#8b5cf6'];
        const count = 75;

        for (let i = 0; i < count; i++) {
            const p = document.createElement('div');
            p.style.position = 'absolute';
            p.style.width = Math.random() * 8 + 6 + 'px';
            p.style.height = Math.random() * 12 + 6 + 'px';
            p.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
            p.style.left = Math.random() * 100 + 'vw';
            p.style.top = '-10px';
            p.style.borderRadius = '2px';
            p.style.transform = `rotate(${Math.random() * 360}deg)`;
            p.style.opacity = Math.random() * 0.5 + 0.5;

            confettiContainer.appendChild(p);

            const duration = Math.random() * 2 + 2; 
            const rotationSpeed = Math.random() * 360 - 180;
            const drift = Math.random() * 120 - 60;

            p.animate([
                { transform: `translate3d(0, 0, 0) rotate(0deg)`, opacity: p.style.opacity },
                { transform: `translate3d(${drift}px, 105vh, 0) rotate(${rotationSpeed}deg)`, opacity: 0 }
            ], {
                duration: duration * 1000,
                easing: 'cubic-bezier(0.1, 0.8, 0.25, 1)',
                fill: 'forwards'
            });
        }

        setTimeout(() => {
            confettiContainer.remove();
        }, 4500);
    }

    function populateQuizReview() {
        const reviewSection = document.getElementById('quizReviewSection');
        const reviewList = document.getElementById('quizReviewList');
        if (!reviewSection || !reviewList) return;

        reviewSection.style.display = 'block';
        reviewList.innerHTML = quizQuestions.map((q, idx) => {
            const letters = ['A', 'B', 'C', 'D'];
            const isCorrect = q.userAnswerIndex === q.correctIndex;
            
            let statusHtml = '';
            if (q.userAnswerIndex === -1) {
                statusHtml = `<span style="color:var(--danger); font-weight:700; font-size:0.8rem; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="clock" style="width:14px; height:14px;"></i> Timed Out</span>`;
            } else if (isCorrect) {
                statusHtml = `<span style="color:var(--success); font-weight:700; font-size:0.8rem; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="check-circle-2" style="width:14px; height:14px;"></i> Correct</span>`;
            } else {
                statusHtml = `<span style="color:var(--danger); font-weight:700; font-size:0.8rem; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="x-circle" style="width:14px; height:14px;"></i> Incorrect</span>`;
            }

            const optionsHtml = q.options.map((opt, oIdx) => {
                let borderStyle = 'border: 1.5px solid var(--border);';
                let bgStyle = 'background: #fafafa;';
                let colorStyle = 'color: var(--text-mid);';
                let iconHtml = '';
                
                if (oIdx === q.correctIndex) {
                    borderStyle = 'border-color: var(--success);';
                    bgStyle = 'background: #f0fdf4;';
                    colorStyle = 'color: #15803d; font-weight: 600;';
                    iconHtml = `<i data-lucide="check" style="width:16px; height:16px; color:var(--success); margin-left:auto; flex-shrink:0;"></i>`;
                } else if (oIdx === q.userAnswerIndex && !isCorrect) {
                    borderStyle = 'border-color: var(--danger);';
                    bgStyle = 'background: #fef2f2;';
                    colorStyle = 'color: var(--danger); font-weight: 600;';
                    iconHtml = `<i data-lucide="x" style="width:16px; height:16px; color:var(--danger); margin-left:auto; flex-shrink:0;"></i>`;
                }
                
                let letterBg = '#e5e7eb';
                let letterColor = 'var(--text-muted)';
                if (oIdx === q.correctIndex) {
                    letterBg = 'var(--success)';
                    letterColor = '#fff';
                } else if (oIdx === q.userAnswerIndex) {
                    letterBg = 'var(--danger)';
                    letterColor = '#fff';
                }
                
                return `
                    <div style="display:flex; align-items:center; gap:0.75rem; padding:0.75rem 1rem; border-radius:10px; font-size:0.875rem; ${borderStyle} ${bgStyle} ${colorStyle}">
                        <span style="font-weight:700; width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:0.75rem; background:${letterBg}; color:${letterColor}; flex-shrink:0;">${letters[oIdx]}</span>
                        <span style="flex-grow:1;">${escapeHtml(opt)}</span>
                        ${iconHtml}
                    </div>
                `;
            }).join('');

            return `
                <div class="quiz-review-item" style="border:1px solid var(--border); border-radius:16px; padding:1.5rem; background:#fff; display:flex; flex-direction:column; gap:0.85rem; box-shadow:var(--shadow-sm); animation: fadeSlideIn 0.3s ease;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:1rem;">
                        <span style="font-weight:700; color:var(--primary); font-size:0.8rem; letter-spacing: 0.05em;">QUESTION ${idx + 1}</span>
                        ${statusHtml}
                    </div>
                    <div style="font-weight:600; font-size:1rem; color:var(--text-dark); line-height:1.5;">${escapeHtml(q.question)}</div>
                    <div style="display:flex; flex-direction:column; gap:0.5rem; margin-top:0.25rem;">
                        ${optionsHtml}
                    </div>
                    <div style="margin-top:0.5rem; padding:1rem; background:linear-gradient(135deg, #eff6ff, #f0f4ff); border:1px solid #bfdbfe; border-radius:12px; font-size:0.875rem; color:#1e40af; line-height:1.6; display:flex; gap:0.5rem; align-items:flex-start;">
                        <i data-lucide="info" style="width:16px; height:16px; color:#3b82f6; margin-top: 2px; flex-shrink: 0;"></i>
                        <div><strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>
                    </div>
                </div>
            `;
        }).join('');

        if (window.lucide) lucide.createIcons();
    }

    function showQuizResult() {
        if (quizCard) quizCard.style.display = 'none';
        if (quizResultScreen) quizResultScreen.style.display = 'block';

        if (quizProgressFill) quizProgressFill.style.width = '100%';
        if (quizProgressLabel) quizProgressLabel.textContent = `Completed!`;
        if (quizScoreBadge) quizScoreBadge.textContent = `Final Score: ${quizScore}/${quizQuestions.length}`;

        const total = quizQuestions.length;
        const pct = total > 0 ? Math.round((quizScore / total) * 100) : 0;

        const iconEl = document.getElementById('quizResultIcon');
        const titleEl = document.getElementById('quizResultTitle');
        const scoreEl = document.getElementById('quizResultScore');
        const msgEl   = document.getElementById('quizResultMsg');

        if (pct >= 80) {
            if (iconEl) iconEl.innerHTML = '<i data-lucide="award" style="width:64px; height:64px; color:#f59e0b;"></i>';
            if (titleEl) titleEl.textContent = 'Excellent Work! 🏆';
            if (msgEl) msgEl.textContent = `Outstanding! You scored ${pct}%. You've mastered this material!`;
            triggerConfetti();
        } else if (pct >= 60) {
            if (iconEl) iconEl.innerHTML = '<i data-lucide="sparkles" style="width:64px; height:64px; color:#8b5cf6;"></i>';
            if (titleEl) titleEl.textContent = 'Good Job! 🎉';
            if (msgEl) msgEl.textContent = `Well done! You scored ${pct}%. A little more review and you'll ace it!`;
        } else if (pct >= 40) {
            if (iconEl) iconEl.innerHTML = '<i data-lucide="book-open" style="width:64px; height:64px; color:#3b82f6;"></i>';
            if (titleEl) titleEl.textContent = 'Keep Studying! 📚';
            if (msgEl) msgEl.textContent = `You scored ${pct}%. Review the material and try again!`;
        } else {
            if (iconEl) iconEl.innerHTML = '<i data-lucide="zap" style="width:64px; height:64px; color:#ef4444;"></i>';
            if (titleEl) titleEl.textContent = 'Keep Going! 💪';
            if (msgEl) msgEl.textContent = `You scored ${pct}%. Don't give up \u2014 practice makes perfect!`;
        }

        if (scoreEl) scoreEl.textContent = `${quizScore}/${total}`;
        
        // Generate detailed review
        populateQuizReview();

        // Refresh icons
        if (window.lucide) lucide.createIcons();

        // Save result and update stats
        const token = localStorage.getItem('token');
        if (token) {
            // Determine source name
            let sourceName = "AI Quiz";
            const selectedDocId = quizDocSelect ? quizDocSelect.value : '';
            if (selectedDocId) {
                const opt = quizDocSelect.querySelector(`option[value="${selectedDocId}"]`);
                if (opt) sourceName = opt.textContent;
            } else {
                sourceName = "Custom Text Quiz";
            }

            fetch(`${API_BASE_URL}/quiz/save-result`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ score: quizScore, totalQuestions: total, sourceName: sourceName })
            }).then(() => {
                loadStats();
                loadQuizHistory();
            }).catch(e => console.error(e));
        }
    }

    async function loadQuizHistory() {
        const token = localStorage.getItem('token');
        if (!token) return;

        const listEl = document.getElementById('quizHistoryList');
        if (!listEl) return;

        listEl.innerHTML = `
            <div class="skeleton-list">
                <div class="skeleton-item" style="height: 48px;"></div>
            </div>`;

        try {
            const res = await fetch(`${API_BASE_URL}/quiz/history`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const history = await res.json();
                renderQuizHistory(history);
            } else {
                listEl.innerHTML = `<p style="color:var(--danger); font-size:0.85rem; padding:1rem; text-align:center;">Failed to load quiz history.</p>`;
            }
        } catch (e) {
            console.error('Error loading quiz history', e);
            listEl.innerHTML = `<p style="color:var(--danger); font-size:0.85rem; padding:1rem; text-align:center;">Error connecting to server.</p>`;
        }
    }

    function renderQuizHistory(history) {
        const listEl = document.getElementById('quizHistoryList');
        if (!listEl) return;

        if (history.length === 0) {
            listEl.innerHTML = `
                <div style="color:var(--text-muted); text-align:center; padding:1.5rem 1rem; border:1px dashed var(--border); border-radius:12px; font-size:0.85rem;">
                    <p style="font-weight:500; margin:0;">No quiz attempts yet.</p>
                    <p style="font-size:0.75rem; margin-top:0.25rem; color:var(--text-muted);">Complete a quiz to see your history here.</p>
                </div>`;
            return;
        }

        listEl.innerHTML = history.slice(0, 5).map(item => {
            const pct = item.totalQuestions > 0 ? Math.round((item.score / item.totalQuestions) * 100) : 0;
            let badgeStyle = 'background: #f0fdf4; color: #16a34a;'; // green
            if (pct < 50) badgeStyle = 'background: #fef2f2; color: #ef4444;'; // red
            else if (pct < 80) badgeStyle = 'background: #fffbeb; color: #d97706;'; // yellow

            const date = new Date(item.createdAt).toLocaleDateString(undefined, {
                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
            });

            return `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:0.6rem 0.85rem; border:1px solid var(--border); border-radius:10px; background:#fff; margin-bottom:0.5rem; box-shadow: var(--shadow-sm);">
                    <div style="display:flex; flex-direction:column; gap:0.15rem; min-width: 0; flex-grow: 1; padding-right: 1rem;">
                        <span style="font-weight:600; font-size:0.85rem; color:var(--text-dark); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; display:block;">${escapeHtml(item.sourceName)}</span>
                        <span style="font-size:0.75rem; color:var(--text-muted);">${date}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.6rem; flex-shrink:0;">
                        <span style="font-weight:700; font-size:0.85rem; color:var(--text-mid);">${item.score}/${item.totalQuestions}</span>
                        <span style="display:inline-block; padding:0.15rem 0.45rem; font-size:0.72rem; border-radius:8px; font-weight:700; ${badgeStyle}">${pct}%</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Refresh history handler
    const refreshQuizHistoryBtn = document.getElementById('refreshQuizHistoryBtn');
    if (refreshQuizHistoryBtn) {
        refreshQuizHistoryBtn.addEventListener('click', loadQuizHistory);
    }

    // Retake quiz with same questions
    if (btnRetakeQuiz) {
        btnRetakeQuiz.addEventListener('click', () => {
            startQuiz();
        });
    }

    // New quiz: go back to setup panel
    if (btnNewQuiz) {
        btnNewQuiz.addEventListener('click', () => {
            quizQuestions = [];
            if (quizArena) quizArena.style.display = 'none';
            if (quizSetupPanel) quizSetupPanel.style.display = 'block';
            if (quizStatus) quizStatus.style.display = 'none';
            loadQuizHistory(); // Refresh history listing
        });
    }

    // ================================================================
    // HELPERS
    // ================================================================

    function setStatusMsg(el, msg, type) {
        if (!el) return;
        el.className = 'status-message';
        if (type === 'loading') el.classList.add('status-loading');
        if (type === 'success') el.classList.add('status-success');
        if (type === 'error') el.classList.add('status-error');
        el.innerText = msg;
        el.style.display = 'block';
    }

    function showError(el, msg) {
        if (!el) return;
        el.innerText = msg;
        el.style.display = 'block';
    }

    function setLoading(btn, loading, label) {
        if (!btn) return;
        btn.disabled = loading;
        btn.innerText = label;
    }

    function animateProgress(fill, target, duration) {
        if (!fill) return;
        const start = performance.now();
        const startVal = parseFloat(fill.style.width) || 0;
        function step(now) {
            const pct = Math.min((now - start) / duration, 1);
            fill.style.width = (startVal + (target - startVal) * pct) + '%';
            if (pct < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    function updateSessionStats() {
        const extEl = document.getElementById('statExtractCount');
        const wordsEl = document.getElementById('statWordsExtracted');
        if (extEl) extEl.textContent = sessionExtractions;
        if (wordsEl) wordsEl.textContent = sessionWordsExtracted.toLocaleString();
    }

    function escapeHtml(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // ================================================================
    // MEDIA AI SUMMARIZER
    // ================================================================
    let selectedImageFile = null;
    let selectedVideoFile = null;
    let currentMediaMode = 'image'; // 'image' | 'video'

    const mediaModeImage    = document.getElementById('mediaModeImage');
    const mediaModeVideo    = document.getElementById('mediaModeVideo');
    const mediaPanelImage   = document.getElementById('mediaPanelImage');
    const mediaPanelVideo   = document.getElementById('mediaPanelVideo');
    const mediaLoading      = document.getElementById('mediaLoading');
    const mediaStatus       = document.getElementById('mediaStatus');
    const mediaResult       = document.getElementById('mediaResult');
    const mediaImageResult  = document.getElementById('mediaImageResult');
    const mediaVideoResult  = document.getElementById('mediaVideoResult');

    // --- Mode Switcher ---
    const modeBtns = document.querySelectorAll('.media-mode-btn');
    modeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            modeBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentMediaMode = btn.getAttribute('data-mode');
            if (currentMediaMode === 'image') {
                if (mediaPanelImage) mediaPanelImage.style.display = 'block';
                if (mediaPanelVideo) mediaPanelVideo.style.display = 'none';
            } else {
                if (mediaPanelImage) mediaPanelImage.style.display = 'none';
                if (mediaPanelVideo) mediaPanelVideo.style.display = 'block';
            }
            // Hide results when switching modes
            if (mediaResult) mediaResult.style.display = 'none';
            if (mediaStatus) mediaStatus.style.display = 'none';
        });
    });

    // ============ IMAGE SECTION ============
    const imageUploadArea   = document.getElementById('imageUploadArea');
    const imageFileInput    = document.getElementById('imageFileInput');
    const imagePreviewWrap  = document.getElementById('imagePreviewWrap');
    const imagePreview      = document.getElementById('imagePreview');
    const btnRemoveImage    = document.getElementById('btnRemoveImage');
    const imageHintRow      = document.getElementById('imageHintRow');
    const imageHintInput    = document.getElementById('imageHintInput');
    const btnAnalyzeImage   = document.getElementById('btnAnalyzeImage');
    const btnMediaAnalyzeAnother = document.getElementById('btnMediaAnalyzeAnother');

    if (imageUploadArea && imageFileInput) {
        imageUploadArea.addEventListener('click', () => imageFileInput.click());
        imageUploadArea.addEventListener('dragover', e => { e.preventDefault(); imageUploadArea.classList.add('dragover'); });
        imageUploadArea.addEventListener('dragleave', () => imageUploadArea.classList.remove('dragover'));
        imageUploadArea.addEventListener('drop', e => {
            e.preventDefault();
            imageUploadArea.classList.remove('dragover');
            if (e.dataTransfer.files.length) { imageFileInput.files = e.dataTransfer.files; handleImageSelected(); }
        });
        imageFileInput.addEventListener('change', handleImageSelected);
    }

    function handleImageSelected() {
        if (!imageFileInput.files.length) return;
        const file = imageFileInput.files[0];
        const allowedExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
        const ext = '.' + file.name.split('.').pop().toLowerCase();
        if (!allowedExts.includes(ext)) {
            setStatusMsg(mediaStatus, '⚠️ Unsupported format. Please upload a JPG, PNG, GIF, or WebP image.', 'error');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setStatusMsg(mediaStatus, '⚠️ Image is too large. Maximum size is 10MB.', 'error');
            return;
        }
        if (mediaStatus) mediaStatus.style.display = 'none';
        selectedImageFile = file;

        // Show preview
        const reader = new FileReader();
        reader.onload = e => {
            if (imagePreview) imagePreview.src = e.target.result;
            if (imagePreviewWrap) imagePreviewWrap.style.display = 'inline-block';
            if (imageUploadArea) imageUploadArea.style.display = 'none';
        };
        reader.readAsDataURL(file);

        if (imageHintRow) imageHintRow.style.display = 'block';
        if (btnAnalyzeImage) btnAnalyzeImage.style.display = 'inline-flex';
        if (mediaResult) mediaResult.style.display = 'none';
    }

    if (btnRemoveImage) {
        btnRemoveImage.addEventListener('click', () => {
            selectedImageFile = null;
            if (imageFileInput) imageFileInput.value = '';
            if (imagePreviewWrap) imagePreviewWrap.style.display = 'none';
            if (imageUploadArea) imageUploadArea.style.display = 'block';
            if (imageHintRow) imageHintRow.style.display = 'none';
            if (btnAnalyzeImage) btnAnalyzeImage.style.display = 'none';
            if (mediaStatus) mediaStatus.style.display = 'none';
            if (mediaResult) mediaResult.style.display = 'none';
        });
    }

    if (btnAnalyzeImage) {
        btnAnalyzeImage.addEventListener('click', async () => {
            if (!selectedImageFile) return;
            const hint = imageHintInput ? imageHintInput.value.trim() : '';

            if (mediaStatus) mediaStatus.style.display = 'none';
            if (mediaResult) mediaResult.style.display = 'none';
            if (mediaLoading) {
                document.getElementById('mediaLoadingTitle').textContent = 'Analyzing image with AI Vision...';
                document.getElementById('mediaLoadingSubtitle').textContent = 'Reading your image content and generating summary';
                mediaLoading.style.display = 'flex';
            }
            btnAnalyzeImage.disabled = true;

            const formData = new FormData();
            formData.append('file', selectedImageFile);
            if (hint) formData.append('hint', hint);

            try {
                const token = localStorage.getItem('token');
                const res = await fetch(`${API_BASE_URL}/media/summarize-image`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` },
                    body: formData,
                });

                if (mediaLoading) mediaLoading.style.display = 'none';

                if (res.ok) {
                    const data = await res.json();
                    // Show image result
                    const titleEl = document.getElementById('mediaResultTitle');
                    const textEl = document.getElementById('mediaResultText');
                    if (titleEl) titleEl.textContent = `📸 Image Analysis — ${data.fileName}`;
                    if (textEl) textEl.textContent = data.summary;
                    if (mediaImageResult) mediaImageResult.style.display = 'block';
                    if (mediaVideoResult) mediaVideoResult.style.display = 'none';
                    if (mediaResult) mediaResult.style.display = 'block';
                    loadStats();
                } else {
                    const data = await res.json();
                    setStatusMsg(mediaStatus, data.message || '❌ Failed to analyze image.', 'error');
                }
            } catch {
                if (mediaLoading) mediaLoading.style.display = 'none';
                setStatusMsg(mediaStatus, '❌ Server error. Is the backend running?', 'error');
            } finally {
                btnAnalyzeImage.disabled = false;
            }
        });
    }

    if (btnMediaAnalyzeAnother) {
        btnMediaAnalyzeAnother.addEventListener('click', () => {
            selectedImageFile = null;
            if (imageFileInput) imageFileInput.value = '';
            if (imagePreviewWrap) imagePreviewWrap.style.display = 'none';
            if (imageUploadArea) imageUploadArea.style.display = 'block';
            if (imageHintRow) imageHintRow.style.display = 'none';
            if (imageHintInput) imageHintInput.value = '';
            if (btnAnalyzeImage) btnAnalyzeImage.style.display = 'none';
            if (mediaResult) mediaResult.style.display = 'none';
            if (mediaStatus) mediaStatus.style.display = 'none';
        });
    }

    // ============ MEDIA MODE SWITCHER ============

    if (mediaModeImage && mediaModeVideo) {
        mediaModeImage.addEventListener('click', () => {
            mediaModeImage.classList.add('active');
            mediaModeVideo.classList.remove('active');
            mediaPanelImage.style.display = 'block';
            mediaPanelVideo.style.display = 'none';
        });

        mediaModeVideo.addEventListener('click', () => {
            mediaModeVideo.classList.add('active');
            mediaModeImage.classList.remove('active');
            mediaPanelVideo.style.display = 'block';
            mediaPanelImage.style.display = 'none';
        });
    }

    // ============ VIDEO/AUDIO SECTION ============
    const videoUploadArea   = document.getElementById('videoUploadArea');
    const videoFileInput    = document.getElementById('videoFileInput');
    const videoFileInfo     = document.getElementById('videoFileInfo');
    const videoFileName     = document.getElementById('videoFileName');
    const videoFileSize     = document.getElementById('videoFileSize');
    const btnRemoveVideo    = document.getElementById('btnRemoveVideo');
    const btnAnalyzeVideo   = document.getElementById('btnAnalyzeVideo');
    const btnVideoAnalyzeAnother = document.getElementById('btnVideoAnalyzeAnother');
    const transcriptToggle  = document.getElementById('transcriptToggle');
    const transcriptBody    = document.getElementById('transcriptBody');

    if (videoUploadArea && videoFileInput) {
        videoUploadArea.addEventListener('click', () => videoFileInput.click());
        videoUploadArea.addEventListener('dragover', e => { e.preventDefault(); videoUploadArea.classList.add('dragover'); });
        videoUploadArea.addEventListener('dragleave', () => videoUploadArea.classList.remove('dragover'));
        videoUploadArea.addEventListener('drop', e => {
            e.preventDefault();
            videoUploadArea.classList.remove('dragover');
            if (e.dataTransfer.files.length) { videoFileInput.files = e.dataTransfer.files; handleVideoSelected(); }
        });
        videoFileInput.addEventListener('change', handleVideoSelected);
    }

    function handleVideoSelected() {
        if (!videoFileInput.files.length) return;
        const file = videoFileInput.files[0];
        const ext = '.' + file.name.split('.').pop().toLowerCase();

        // MP4 is a video container — Whisper needs audio only
        if (ext === '.mp4' || ext === '.mkv' || ext === '.avi' || ext === '.mov') {
            setStatusMsg(mediaStatus,
                `⚠️ ${ext.toUpperCase()} is a video file — Whisper AI only supports audio. ` +
                `To convert: open VLC → Media → Convert/Save → Add your video → Profile: Audio MP3 → Start. ` +
                `Then upload the .mp3 file here.`, 'error');
            if (videoFileInput) videoFileInput.value = '';
            return;
        }

        const allowedExts = ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.mpeg', '.flac'];
        if (!allowedExts.includes(ext)) {
            setStatusMsg(mediaStatus, `⚠️ Unsupported format. Allowed audio: ${allowedExts.join(', ')}`, 'error');
            return;
        }
        if (file.size > 25 * 1024 * 1024) {
            setStatusMsg(mediaStatus, '⚠️ File too large. Maximum size is 25MB.', 'error');
            return;
        }
        if (mediaStatus) mediaStatus.style.display = 'none';
        selectedVideoFile = file;

        if (videoFileName) videoFileName.textContent = file.name;
        if (videoFileSize) videoFileSize.textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB`;
        if (videoFileInfo) videoFileInfo.style.display = 'flex';
        if (videoUploadArea) videoUploadArea.style.display = 'none';
        if (btnAnalyzeVideo) btnAnalyzeVideo.style.display = 'inline-flex';
        if (mediaResult) mediaResult.style.display = 'none';
    }

    if (btnRemoveVideo) {
        btnRemoveVideo.addEventListener('click', () => {
            selectedVideoFile = null;
            if (videoFileInput) videoFileInput.value = '';
            if (videoFileInfo) videoFileInfo.style.display = 'none';
            if (videoUploadArea) videoUploadArea.style.display = 'block';
            if (btnAnalyzeVideo) btnAnalyzeVideo.style.display = 'none';
            if (mediaResult) mediaResult.style.display = 'none';
            if (mediaStatus) mediaStatus.style.display = 'none';
        });
    }

    if (btnAnalyzeVideo) {
        btnAnalyzeVideo.addEventListener('click', async () => {
            if (!selectedVideoFile) return;

            if (mediaStatus) mediaStatus.style.display = 'none';
            if (mediaResult) mediaResult.style.display = 'none';
            if (mediaLoading) {
                document.getElementById('mediaLoadingTitle').textContent = 'Transcribing audio with Whisper AI...';
                document.getElementById('mediaLoadingSubtitle').textContent = 'Step 1 of 2: Transcription · Step 2: Summarization (may take 30–60s)';
                mediaLoading.style.display = 'flex';
            }
            btnAnalyzeVideo.disabled = true;

            const formData = new FormData();
            formData.append('file', selectedVideoFile);

            try {
                const token = localStorage.getItem('token');
                const res = await fetch(`${API_BASE_URL}/media/summarize-video`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` },
                    body: formData,
                });

                if (mediaLoading) mediaLoading.style.display = 'none';

                if (res.ok) {
                    const data = await res.json();
                    const summaryEl = document.getElementById('mediaVideoSummary');
                    const transcriptEl = document.getElementById('transcriptText');
                    if (summaryEl) summaryEl.textContent = data.summary;
                    if (transcriptEl) transcriptEl.textContent = data.transcript;
                    if (mediaImageResult) mediaImageResult.style.display = 'none';
                    if (mediaVideoResult) mediaVideoResult.style.display = 'block';
                    if (mediaResult) mediaResult.style.display = 'block';
                    // Reset transcript accordion
                    if (transcriptBody) transcriptBody.style.display = 'none';
                    if (transcriptToggle) transcriptToggle.classList.remove('open');
                    loadStats();
                } else {
                    const data = await res.json();
                    setStatusMsg(mediaStatus, data.message || '❌ Failed to process video/audio.', 'error');
                }
            } catch {
                if (mediaLoading) mediaLoading.style.display = 'none';
                setStatusMsg(mediaStatus, '❌ Server error. Is the backend running?', 'error');
            } finally {
                btnAnalyzeVideo.disabled = false;
            }
        });
    }

    // Transcript accordion toggle
    if (transcriptToggle && transcriptBody) {
        transcriptToggle.addEventListener('click', () => {
            const isOpen = transcriptBody.style.display !== 'none';
            transcriptBody.style.display = isOpen ? 'none' : 'block';
            transcriptToggle.classList.toggle('open', !isOpen);
        });
    }

    if (btnVideoAnalyzeAnother) {
        btnVideoAnalyzeAnother.addEventListener('click', () => {
            selectedVideoFile = null;
            if (videoFileInput) videoFileInput.value = '';
            if (videoFileInfo) videoFileInfo.style.display = 'none';
            if (videoUploadArea) videoUploadArea.style.display = 'block';
            if (btnAnalyzeVideo) btnAnalyzeVideo.style.display = 'none';
            if (mediaResult) mediaResult.style.display = 'none';
            if (mediaStatus) mediaStatus.style.display = 'none';
        });
    }

    // Copy result helper
    window.copyMediaResult = async function(type) {
        let text = '';
        if (type === 'video') {
            text = document.getElementById('mediaVideoSummary')?.textContent || '';
        } else {
            text = document.getElementById('mediaResultText')?.textContent || '';
        }
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            showToast('Copied to clipboard!', 'success');
        } catch {
            showToast('Copy failed.', 'error');
        }
    };

    // ================================================================
    // DOCUMENT CHAT (RAG)
    // ================================================================
    const chatDocSelect = document.getElementById('chatDocSelect');

    window.populateChatDropdown = function() {
        if (!chatDocSelect) return;
        const options = `<option value="">-- Choose a document --</option>` + 
            cachedDocs.map(doc => `<option value="${doc.id}">${escapeHtml(doc.fileName)}</option>`).join('');
        chatDocSelect.innerHTML = options;
    };
    const chatWindow = document.getElementById('chatWindow');
    const chatMessages = document.getElementById('chatMessages');
    const chatInput = document.getElementById('chatInput');
    const btnSendChat = document.getElementById('btnSendChat');
    const chatLoading = document.getElementById('chatLoading');

    if (chatDocSelect) {
        chatDocSelect.addEventListener('change', () => {
            if (chatDocSelect.value) {
                chatWindow.style.display = 'flex';
                // Reset chat
                chatMessages.innerHTML = `
                    <div class="chat-message ai-message" style="display: flex; gap: 1rem; align-items: flex-start;">
                        <div class="chat-avatar" style="width: 32px; height: 32px; border-radius: 50%; background: var(--primary); color: white; display: flex; align-items: center; justify-content: center; font-size: 14px;"><i data-lucide="bot"></i></div>
                        <div class="chat-bubble" style="background: white; border: 1px solid var(--border-color); padding: 0.75rem 1rem; border-radius: 12px; border-top-left-radius: 2px; max-width: 80%; line-height: 1.5;">
                            Hello! I'm ready to answer questions about this document. What would you like to know?
                        </div>
                    </div>`;
                if (window.lucide) lucide.createIcons();
            } else {
                chatWindow.style.display = 'none';
            }
        });
    }

    if (btnSendChat && chatInput) {
        const sendMessage = async () => {
            const question = chatInput.value.trim();
            const docId = chatDocSelect ? chatDocSelect.value : null;
            if (!question || !docId) return;

            // Add user message to UI
            chatMessages.innerHTML += `
                <div class="chat-message user-message" style="display: flex; gap: 1rem; align-items: flex-start; flex-direction: row-reverse;">
                    <div class="chat-avatar" style="width: 32px; height: 32px; border-radius: 50%; background: #e2e8f0; color: #475569; display: flex; align-items: center; justify-content: center; font-size: 14px;"><i data-lucide="user"></i></div>
                    <div class="chat-bubble" style="background: var(--primary); color: white; padding: 0.75rem 1rem; border-radius: 12px; border-top-right-radius: 2px; max-width: 80%; line-height: 1.5;">
                        ${escapeHtml(question)}
                    </div>
                </div>`;
            chatInput.value = '';
            chatMessages.scrollTop = chatMessages.scrollHeight;
            if (window.lucide) lucide.createIcons();

            // Show loading
            if (chatLoading) chatLoading.style.display = 'block';
            chatInput.disabled = true;
            btnSendChat.disabled = true;

            try {
                const token = localStorage.getItem('token');
                const res = await fetch(`${API_BASE_URL}/chat/ask`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({ documentId: parseInt(docId), question: question })
                });

                if (chatLoading) chatLoading.style.display = 'none';

                if (res.ok) {
                    const data = await res.json();
                    chatMessages.innerHTML += `
                        <div class="chat-message ai-message" style="display: flex; gap: 1rem; align-items: flex-start;">
                            <div class="chat-avatar" style="width: 32px; height: 32px; border-radius: 50%; background: var(--primary); color: white; display: flex; align-items: center; justify-content: center; font-size: 14px;"><i data-lucide="bot"></i></div>
                            <div class="chat-bubble" style="background: white; border: 1px solid var(--border-color); padding: 0.75rem 1rem; border-radius: 12px; border-top-left-radius: 2px; max-width: 80%; line-height: 1.5;">
                                ${escapeHtml(data.answer).replace(/\n/g, '<br>')}
                            </div>
                        </div>`;
                } else {
                    const error = await res.json();
                    chatMessages.innerHTML += `
                        <div class="chat-message ai-message" style="display: flex; gap: 1rem; align-items: flex-start;">
                            <div class="chat-avatar" style="width: 32px; height: 32px; border-radius: 50%; background: #ef4444; color: white; display: flex; align-items: center; justify-content: center; font-size: 14px;"><i data-lucide="alert-circle"></i></div>
                            <div class="chat-bubble" style="background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; padding: 0.75rem 1rem; border-radius: 12px; border-top-left-radius: 2px; max-width: 80%; line-height: 1.5;">
                                ${escapeHtml(error.message || 'Sorry, an error occurred.')}
                            </div>
                        </div>`;
                }
            } catch (e) {
                if (chatLoading) chatLoading.style.display = 'none';
                chatMessages.innerHTML += `
                    <div class="chat-message ai-message" style="display: flex; gap: 1rem; align-items: flex-start;">
                        <div class="chat-avatar" style="width: 32px; height: 32px; border-radius: 50%; background: #ef4444; color: white; display: flex; align-items: center; justify-content: center; font-size: 14px;"><i data-lucide="alert-circle"></i></div>
                        <div class="chat-bubble" style="background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; padding: 0.75rem 1rem; border-radius: 12px; border-top-left-radius: 2px; max-width: 80%; line-height: 1.5;">
                            Failed to connect to the server.
                        </div>
                    </div>`;
            } finally {
                chatInput.disabled = false;
                btnSendChat.disabled = false;
                chatInput.focus();
                chatMessages.scrollTop = chatMessages.scrollHeight;
                if (window.lucide) lucide.createIcons();
            }
        };

        btnSendChat.addEventListener('click', sendMessage);
        chatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') sendMessage();
        });
    }

});

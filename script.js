// --- IMPORTS ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.9.1/firebase-app.js";
import { 
    getAuth, 
    onAuthStateChanged, 
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut 
} from "https://www.gstatic.com/firebasejs/11.9.1/firebase-auth.js";

// --- FIREBASE CONFIGURATION ---
const firebaseConfig = {
    apiKey: "AIzaSyB0Iaut8WCIsYYKf2io9eMvHWlHaY0fFT8",
    authDomain: "fluent-ai-tutor.firebaseapp.com",
    projectId: "fluent-ai-tutor",
    storageBucket: "fluent-ai-tutor.firebasestorage.app",
    messagingSenderId: "1045892282664",
    appId: "1:1045892282664:web:036874aa12e31872d2f81d"
};

// --- INITIALIZE & SELECTORS ---
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const el = id => document.getElementById(id);

// --- GLOBAL STATE ---
let state = {
    user: null,
    currentMode: 'talk',
    conversationHistory: [],
    dailyMessages: 0,
    gamify: {}
};
let recognition; 
let isCallActive = false;

// --- GAMIFICATION SETUP ---
const achievements = {
    firstWord: { title: "First Step", unlocked: false },
    tenMessages: { title: "Conversation Starter", unlocked: false },
    threeDayStreak: { title: "3-Day Streak!", unlocked: false }
};

// --- SCRIPT ENTRY POINT ---
document.addEventListener('DOMContentLoaded', () => {
    onAuthStateChanged(auth, user => {
        if (user) {
            state.user = user;
            // BUG FIX: When a new user logs in, clear the chat history from any previous session.
            state.conversationHistory = [];
            el('login-modal').classList.add('hidden');
            el('app-container').classList.remove('hidden');
            initializeAppLogic();
        } else {
            state.user = null;
            el('login-modal').classList.remove('hidden');
            el('app-container').classList.add('hidden');
        }
    });
    attachAuthListeners();
});

// --- AUTHENTICATION FLOW ---
function attachAuthListeners() {
    el('show-signup').addEventListener('click', e => { e.preventDefault(); el('login-form').classList.add('hidden'); el('signup-form').classList.remove('hidden'); });
    el('show-login').addEventListener('click', e => { e.preventDefault(); el('signup-form').classList.add('hidden'); el('login-form').classList.remove('hidden'); });

    el('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = el('login-email').value;
        const password = el('login-password').value;
        const errorEl = el('login-error');
        try {
            errorEl.textContent = 'Signing in...';
            await signInWithEmailAndPassword(auth, email, password);
        } catch (error) {
            errorEl.textContent = getFriendlyAuthError(error.code);
        }
    });

    el('signup-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = el('signup-name').value.trim();
        const college = el('signup-college').value.trim();
        const age = el('signup-age').value;
        const email = el('signup-email').value.trim();
        const password = el('signup-password').value;
        const errorEl = el('signup-error');

        if (![name, college, age, email, password].every(Boolean)) {
            errorEl.textContent = 'Please fill out all fields.'; return;
        }
        try {
            errorEl.textContent = 'Creating account...';
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            await saveUserProfile(userCredential.user.uid, name, college, age);
        } catch (error) {
            errorEl.textContent = getFriendlyAuthError(error.code);
        }
    });
}

async function saveUserProfile(userId, name, college, age) {
    await fetch('/save_profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, name, college, age }) });
}

// --- MAIN APP LOGIC & MODE SWITCHING ---
async function initializeAppLogic() {
    try {
        const res = await fetch(`/profile/${state.user.uid}`);
        if (res.ok) {
            const profile = await res.json();
            el('user-greeting').textContent = `Welcome, ${profile.name}!`;
        }
    } catch (e) { console.error("Could not fetch profile", e); }
    
    loadGamifyState();
    updateStreakDisplay();
    
    el('learn-mode-btn').addEventListener('click', () => switchMode('learn'));
    el('talk-mode-btn').addEventListener('click', () => switchMode('talk'));
    el('call-mode-btn').addEventListener('click', () => switchMode('call'));
    el('logout-btn').addEventListener('click', () => {
        isCallActive = false;
        if(recognition) recognition.stop();
        window.speechSynthesis.cancel();
        signOut(auth);
    });
    
    switchMode('talk');
}

function switchMode(mode) {
    state.currentMode = mode;
    isCallActive = false;
    if (recognition) recognition.stop();
    window.speechSynthesis.cancel();
    
    document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'));
    el(`${mode}-mode-btn`).classList.add('active');
    
    const main = el('main-content');
    const footer = el('app-footer');
    main.innerHTML = '';
    footer.innerHTML = '<p>A Product by Boo ❤️</p>';
    
    if (mode === 'learn') renderLearnUI();
    else if (mode === 'talk') renderTalkUI();
    else if (mode === 'call') renderCallUI();
}

// --- UI RENDERERS ---
async function renderLearnUI() {
    el('main-content').innerHTML = `
        <div class="learn-view">
            <div id="quote-card" class="quote-card"><p>Loading an inspiring quote...</p></div>
            <div id="achievements-display" class="achievements-container"></div>
            <div id="daily-goal-display" class="gamify-item" title="Daily Goal">
                <span class="emoji">🎯</span><span id="daily-goal-count">0 / 5</span>
            </div>
        </div>`;
    renderAchievements();
    updateDailyGoalUI();
    try {
        const res = await fetch('https://api.quotable.io/random?tags=wisdom|friendship|life');
        const quote = await res.json();
        el('quote-card').innerHTML = `<blockquote>“${quote.content}”</blockquote><figcaption>— ${quote.author}</figcaption>`;
    } catch(e) { 
        el('quote-card').innerHTML = `<p>Could not load a quote. Let's focus on learning Hindi!</p>`;
    }
}

function renderTalkUI() {
    el('main-content').innerHTML = `<div id="conversation" class="conversation-view"></div>`;
    el('app-footer').innerHTML = `
        <div class="talk-footer">
            <form id="chat-form">
                <input type="text" id="text-input" placeholder="Type your message..." autocomplete="off">
                <button type="button" id="speak-btn" title="Speak"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 16 16"><path d="M5 3a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0V3z"/><path d="M3.5 6.5A.5.5 0 0 1 4 7v1a4 4 0 0 0 8 0V7a.5.5 0 0 1 1 0v1a5 5 0 0 1-4.5 4.975V15h3a.5.5 0 0 1 0 1h-7a.5.5 0 0 1 0-1h3v-2.025A5 5 0 0 1 3 8V7a.5.5 0 0 1 .5-.5z"/></svg></button>
                <button type="submit" id="send-btn" title="Send">➤</button>
            </form>
        </div>`;
    
    // BUG FIX: Re-render chat history when switching back to this tab
    state.conversationHistory.forEach(msg => addMessageToUI(msg.role, msg.content, false));

    el('chat-form').addEventListener('submit', handleTextSubmit);
    el('speak-btn').addEventListener('click', () => handleVoiceInput('tutor'));
}

function renderCallUI() {
    el('main-content').innerHTML = `<div class="call-view"><div id="call-visualizer" class="call-visualizer"><svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" fill="currentColor" viewBox="0 0 16 16"><path d="M3.654 1.328a.678.678 0 0 0-1.015-.063L1.605 2.3c-.483.484-.661 1.169-.45 1.77a17.568 17.568 0 0 0 4.168 6.608 17.569 17.569 0 0 0 6.608 4.168c.601.211 1.286.033 1.77-.45l1.034-1.034a.678.678 0 0 0-.063-1.015l-2.307-1.794a.678.678 0 0 0-.58-.122l-2.19.547a1.745 1.745 0 0 1-1.657-.459L5.482 8.062a1.745 1.745 0 0 1-.46-1.657l.548-2.19a.678.678 0 0 0-.122-.58L3.654 1.328zM1.884.511a1.745 1.745 0 0 1 2.612.163L6.29 2.98c.329.423.445.974.28 1.494l-.547 2.19a.678.678 0 0 0 .178.643l2.457 2.457a.678.678 0 0 0 .644.178l2.189-.547a1.745 1.745 0 0 1 1.494.28l1.707 2.134a1.745 1.745 0 0 1 .163 2.612l-1.034 1.034c-.74.74-1.846 1.065-2.877.702a18.634 18.634 0 0 1-7.01-4.42 18.634 18.634 0 0 1-4.42-7.009c-.363-1.03-.037-2.137.703-2.877L1.885.511z"/></svg></div><p id="call-status" class="call-status">Tap the phone to start calling your friend.</p></div>`;
    el('app-footer').innerHTML = `<p>A Product by Boo ❤️</p>`;
    el('call-visualizer').addEventListener('click', handleCall);
}

// --- GAMIFICATION LOGIC ---
function loadGamifyState() {
    const savedState = JSON.parse(localStorage.getItem(`gamify_${state.user.uid}`)) || {};
    state.gamify = { ...achievements, ...savedState.achievements };
    const today = new Date().toLocaleDateString();
    state.dailyMessages = (savedState.date === today) ? (savedState.dailyMessages || 0) : 0;
}
function saveGamifyState() {
    const today = new Date().toLocaleDateString();
    localStorage.setItem(`gamify_${state.user.uid}`, JSON.stringify({ achievements: state.gamify, dailyMessages: state.dailyMessages, date: today }));
}
function updateDailyGoalUI() {
    const goalEl = el('daily-goal-display');
    if (!goalEl) return;
    goalEl.querySelector('span:last-child').textContent = `${state.dailyMessages} / 5`;
    if (state.dailyMessages >= 5) {
        goalEl.classList.add('unlocked');
    }
}
function renderAchievements() {
    const achievementsContainer = el('achievements-display');
    if(!achievementsContainer) return;
    achievementsContainer.innerHTML = '';
    for (const key in state.gamify) {
        const a = state.gamify[key];
        const elDiv = document.createElement('div');
        elDiv.className = `achievement ${a.unlocked ? 'unlocked' : ''}`;
        elDiv.textContent = a.title;
        achievementsContainer.appendChild(elDiv);
    }
}
function checkAchievements(streak) {
    let updated = false;
    if (state.dailyMessages > 0 && !state.gamify.firstWord.unlocked) { state.gamify.firstWord.unlocked = true; updated = true; }
    if (state.dailyMessages >= 10 && !state.gamify.tenMessages.unlocked) { state.gamify.tenMessages.unlocked = true; updated = true; }
    if (streak >= 3 && !state.gamify.threeDayStreak.unlocked) { state.gamify.threeDayStreak.unlocked = true; updated = true; }
    if (updated) { saveGamifyState(); renderAchievements(); }
}

// --- API & CHAT LOGIC ---
async function updateStreakDisplay() {
    if (!state.user) return;
    try {
        const res = await fetch('/streak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: state.user.uid }) });
        const data = await res.json();
        if (data.streak) { el('streak-count').textContent = data.streak; checkAchievements(data.streak); }
    } catch(e) { console.error("Streak update failed", e); }
}

function handleTextSubmit(e) { 
    e.preventDefault(); 
    const input = el('text-input'); 
    if (input.value.trim()) { 
        sendToBackend(input.value.trim(), 'tutor'); 
        input.value = ''; 
    } 
}

function handleVoiceInput(mode) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { alert("Voice recognition is not supported by your browser."); return; }
    recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.onresult = e => sendToBackend(e.results[0][0].transcript, mode);
    recognition.start();
}

async function sendToBackend(text, mode) {
    const messagePayload = { text: text };
    
    if (mode === 'tutor') {
        updateStreakAndGamify();
        addMessageToUI('user', { text });
        const loadingIndicator = addMessageToUI('ai', { loading: true });
        try {
            const res = await fetch('/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'tutor', message: messagePayload }) });
            const data = await res.json();
            loadingIndicator.remove();
            addMessageToUI('ai', { data });
        } catch (error) { 
            loadingIndicator.innerHTML = `<div class="message-bubble"><div class="explanation">Error connecting to AI tutor.</div></div>`;
        }
    } else if (mode === 'call') {
        try {
            const res = await fetch('/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'call', message: messagePayload }) });
            const data = await res.json();
            speakResponse(data);
        } catch (error) { 
            speakResponse({ hindi_response: "Sorry, I lost the connection.", explanation: null });
        }
    }
}

function addMessageToUI(role, content, shouldAnimate = true) {
    const conversationView = el('conversation');
    if (!conversationView) return;
    
    // BUG FIX: Store the raw content in history, not the element
    if (role === 'user' || (role === 'ai' && !content.loading)) {
        state.conversationHistory.push({ role, content });
    }

    const container = document.createElement('div');
    container.className = `message-container ${role}`;
    if (!shouldAnimate) container.style.animation = 'none';
    
    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';
    
    if (role === 'user') { 
        bubble.textContent = content.text; 
    } else if (role === 'ai') {
        if (content.loading) { 
            bubble.innerHTML = `...`; 
        } else {
            // BUG FIX: Call speech synthesis here for tutor mode
            if (content.data.hindi_response) {
                speakHumanlike(content.data.hindi_response, 'hi-IN');
            }
            const correctionHTML = content.data.correction ? `<div class="correction">💡 ${content.data.correction}</div>` : '';
            bubble.innerHTML = `<div class="hindi">${content.data.hindi_response || ''}</div><div class="roman">${content.data.hindi_romanized || ''}</div><div class="explanation">${content.data.explanation || ''}</div>${correctionHTML}`;
        }
    }
    container.appendChild(bubble);
    conversationView.appendChild(container);
    scrollToBottom();
    return container;
}

// --- CALL MODE LOGIC ---
function handleCall() {
    const viz = el('call-visualizer');
    if (!isCallActive) {
        isCallActive = true;
        el('call-status').textContent = "Tap again to hang up.";
        viz.classList.add('hang-up');
        startListeningForCall();
    } else {
        isCallActive = false;
        if(recognition) recognition.stop();
        window.speechSynthesis.cancel();
        renderCallUI();
    }
}

function startListeningForCall() {
    if (!isCallActive) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { return; }
    recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.continuous = false;
    
    const viz = el('call-visualizer');
    recognition.onstart = () => { el('call-status').textContent = "Listening..."; viz.classList.add('listening'); };
    recognition.onend = () => { viz.classList.remove('listening'); };
    recognition.onresult = e => { if (isCallActive) sendToBackend(e.results[0][0].transcript, 'call'); };
    recognition.start();
}

function speakResponse(data) {
    if (!isCallActive) return;
    el('call-status').textContent = "Your friend is talking...";
    
    const onEnd = () => { if (isCallActive) startListeningForCall(); };
    
    if (data.hindi_response) {
        speakHumanlike(data.hindi_response, 'hi-IN', () => {
            if (data.explanation) { speakHumanlike(data.explanation, 'en-US', onEnd); } 
            else { onEnd(); }
        });
    } else if (data.explanation) {
        speakHumanlike(data.explanation, 'en-US', onEnd);
    } else {
        onEnd();
    }
}

// --- UTILITY HELPERS ---
function speakHumanlike(text, lang, onEndCallback) {
    if (!text || typeof window.speechSynthesis === 'undefined') {
        if (onEndCallback) onEndCallback();
        return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.9 + Math.random() * 0.2;
    utterance.pitch = 1.0 + (Math.random() * 0.2 - 0.1);
    if (onEndCallback) utterance.onend = onEndCallback;
    window.speechSynthesis.speak(utterance);
}

function updateStreakAndGamify() {
    state.dailyMessages++;
    updateDailyGoalUI();
    updateStreakDisplay();
    saveGamifyState();
}

function getFriendlyAuthError(code) {
    switch (code) {
        case 'auth/email-already-in-use': return 'This email is already registered.';
        case 'auth/invalid-email': return 'Please enter a valid email address.';
        case 'auth/weak-password': return 'Password must be at least 6 characters.';
        case 'auth/user-not-found':
        case 'auth/wrong-password': 
        case 'auth/invalid-credential':
            return 'Incorrect email or password.';
        default: return 'An unexpected error occurred. Please try again.';
    }
}

function scrollToBottom() {
    const conversationView = el('conversation');
    if (conversationView) {
        conversationView.scrollTop = conversationView.scrollHeight;
    }
}

// --- INITIAL SCRIPT LOAD ---
attachAuthListeners();
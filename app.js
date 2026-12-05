import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
    getFirestore,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    arrayUnion,
    increment,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// ============================================================================
// 1. CONFIGURATION & CONSTANTS
// ============================================================================
const appId = typeof __app_id !== 'undefined' ? __app_id : 'teamsync-multi-team-planner';
const defaultFirebaseConfig = {
    apiKey: "AIzaSyAgbZZEvFzPRaWzO9pG-BzMmWpRSw45j_M",
    authDomain: "meetami-1.firebaseapp.com",
    projectId: "meetami-1",
    storageBucket: "meetami-1.firebasestorage.app",
    messagingSenderId: "797279267926",
    appId: "1:797279267926:web:0a8a50871f2c8553c01ff7",
    measurementId: "G-E7631KZM85"
};
const firebaseConfig = typeof __firebase_config !== 'undefined'
    ? JSON.parse(__firebase_config)
    : defaultFirebaseConfig;

const STORAGE_KEY_V2 = 'zigurattami_cozy_state_v2';
const STORAGE_KEY_V1 = 'zigurattami_cozy_state_v1';
const LOCAL_ROOMS_STORAGE_KEY = 'zigurattami_local_rooms_v1';
const DEFAULT_ROOM_ID = 'zg_studyplace_main';

const PASSIVE_PATCH_SECONDS = 15 * 60; // 15 minutes checked in = 1 shared patch
const MAX_CATCHUP_SECONDS = 60 * 60;   // Cap passive catch-up to 1h (4 patches) per wake-up
const STALE_MEMBER_MS = 6 * 60 * 60 * 1000;      // 6h inactivity -> "Likely left"
const STALE_SELF_BANNER_MS = 8 * 60 * 60 * 1000; // 8h checked in -> gentle reminder banner
const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;     // 5m quiet heartbeat while tab is open

const MASCOT_AVATARS = ['🐱', '🫘', '🐸', '🐻', '🐰', '🦊'];

const YARN_PALETTE = [
    { id: 'berry',      name: 'Coral Berry', hex: '#E86A58' },
    { id: 'honey',      name: 'Warm Honey',  hex: '#F3BA4A' },
    { id: 'matcha',     name: 'Matcha Leaf', hex: '#65AD7B' },
    { id: 'lavender',   name: 'Soft Lilac',  hex: '#9B82D6' },
    { id: 'sky',        name: 'Cloud Blue',  hex: '#69A8D8' },
    { id: 'terracotta', name: 'Cinnamon',    hex: '#C97B56' }
];

const STITCH_PATTERNS = [
    { id: 'vknit',  label: 'V-Knit',  desc: 'Classic cozy V-stitches' },
    { id: 'ribbed', label: 'Ribbed',  desc: 'Vertical woven stripes' },
    { id: 'cable',  label: 'Cable',   desc: 'Braided warm loops' },
    { id: 'seed',   label: 'Seed',    desc: 'Speckled soft weave' }
];

const MOOD_CHIPS = [
    { id: 'studying', label: 'Studying',     emoji: '📚' },
    { id: 'coffee',   label: 'Coffee break', emoji: '☕' },
    { id: 'deep',     label: 'Deep focus',   emoji: '🎧' },
    { id: 'chat',     label: 'Open to chat', emoji: '💬' }
];

// 15-patch base pyramid coordinates inside a 360x226 stage (centered at x=180)
const STAGE_PATCH_COORDS = [
    // Row 0 (Base - 5 patches)
    { x: 75,  y: 162, w: 42, h: 24, defaultColor: '#E86A58' },
    { x: 117, y: 162, w: 42, h: 24, defaultColor: '#F3BA4A' },
    { x: 159, y: 162, w: 42, h: 24, defaultColor: '#65AD7B' },
    { x: 201, y: 162, w: 42, h: 24, defaultColor: '#9B82D6' },
    { x: 243, y: 162, w: 42, h: 24, defaultColor: '#E86A58' },
    // Row 1 (4 patches)
    { x: 96,  y: 136, w: 42, h: 24, defaultColor: '#9B82D6' },
    { x: 138, y: 136, w: 42, h: 24, defaultColor: '#E86A58' },
    { x: 180, y: 136, w: 42, h: 24, defaultColor: '#F3BA4A' },
    { x: 222, y: 136, w: 42, h: 24, defaultColor: '#65AD7B' },
    // Row 2 (3 patches)
    { x: 117, y: 110, w: 42, h: 24, defaultColor: '#65AD7B' },
    { x: 159, y: 110, w: 42, h: 24, defaultColor: '#9B82D6' },
    { x: 201, y: 110, w: 42, h: 24, defaultColor: '#E86A58' },
    // Row 3 (2 patches)
    { x: 138, y: 84,  w: 42, h: 24, defaultColor: '#F3BA4A' },
    { x: 180, y: 84,  w: 42, h: 24, defaultColor: '#65AD7B' },
    // Row 4 (Summit - 1 patch)
    { x: 154, y: 56,  w: 52, h: 26, defaultColor: '#F3BA4A' }
];

const SKY_THEMES = [
    { id: 'cottage',   minPatches: 0,  cssClass: 'loom-sky-cottage',   label: 'COZY COTTAGE' },
    { id: 'clouds',    minPatches: 15, cssClass: 'loom-sky-clouds',    label: 'CLOUDY DAYDREAM' },
    { id: 'starlight', minPatches: 35, cssClass: 'loom-sky-starlight', label: 'STARLIGHT STUDY' },
    { id: 'aurora',    minPatches: 60, cssClass: 'loom-sky-aurora',    label: 'GOLDEN AURORA' }
];

// ============================================================================
// 2. APPLICATION STATE
// ============================================================================
let state = {
    memberId: 'knit_' + Math.random().toString(36).substring(2, 9),
    memberName: '',
    avatar: '🐱',
    yarnColor: '#E86A58',
    stitchPattern: 'vknit',
    mood: 'studying',
    statusNote: '',
    soundEnabled: true,

    // Studyplace Presence & Passive Knitting
    checkedIn: false,
    checkedInAt: null,
    lastWeaveSyncAt: null,
    passiveWeaveSeconds: 0,
    totalPresentSeconds: 0,
    personalPatchesContributed: 0,

    // Completely Independent Personal Pomodoro State
    durations: { focus: 25, short: 5, long: 15 },
    autoAdvance: false,
    strictFocus: true,
    pomoStats: {
        completedBlocks: 0,
        failedBlocks: 0,
        currentStreak: 0,
        bestStreak: 0,
        totalFocusMinutes: 0
    },
    tasks: [],
    activeTaskId: null
};

// Navigation & UI Runtime State
let activeTab = 'studyplace'; // 'studyplace' | 'loom' | 'focus'
let isRecentlyOutExpanded = false;
let selectedPatchIndex = null;
let lastAnimatedPatchIndex = -1;
let shouldCheckInAfterProfileSave = false;
let staleSelfDismissed = false;

// Pomodoro Runtime State (Independent)
let currentMode = 'focus'; // 'focus' | 'short' | 'long'
let remainingSeconds = 25 * 60;
let totalModeSeconds = 25 * 60;
let isRunning = false;
let timerInterval = null;
let endTimestamp = null;
let lastBlockWasLost = false;
let lastLostStreakCount = 0;
let ignoreNextScreenLeave = false;
let pendingRemoveTaskId = null;
let lastScreenTouchTime = 0;
let lastEdgeSwipeTime = 0;
let visibleBlurTimestamp = 0;
let visibleBlurTimer = null;
let wakeLockSentinel = null;

// Presence & Heartbeat Timers
let presenceInterval = null;
let lastHeartbeatAt = 0;
let isCommittingPatches = false;

// Firebase & Studyplace Room State
let db = null;
let auth = null;
let currentUser = null;
let currentRoomId = DEFAULT_ROOM_ID;
let currentRoomData = null;
let unsubscribeRoom = null;
let useLocalMemoryFallback = false;
let localRoomsCache = {};

// ============================================================================
// 3. INITIALIZATION & PERSISTENCE
// ============================================================================
async function initApp() {
    loadLocalState();
    loadLocalRoomsCache();

    totalModeSeconds = (state.durations[currentMode] || 25) * 60;
    remainingSeconds = totalModeSeconds;

    const urlParams = new URLSearchParams(window.location.search);
    const roomFromUrl = urlParams.get('room');
    currentRoomId = roomFromUrl && roomFromUrl.trim() ? roomFromUrl.trim() : DEFAULT_ROOM_ID;

    setupKeyboardShortcuts();
    setupStrictFocusGuard();
    setupPresenceTicker();
    renderAll();

    try {
        const app = initializeApp(firebaseConfig);
        db = getFirestore(app);
        auth = getAuth(app);

        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
            await signInWithCustomToken(auth, __initial_auth_token);
        } else {
            await signInAnonymously(auth);
        }

        onAuthStateChanged(auth, async (user) => {
            currentUser = user;
            if (user && currentRoomId) {
                await ensureAndSubscribeRoom(currentRoomId);
            }
        });
    } catch (err) {
        console.warn("Using local persistence fallback:", err.message);
        useLocalMemoryFallback = true;
        await ensureAndSubscribeRoom(currentRoomId);
    }
}

function loadLocalState() {
    try {
        const savedV2 = localStorage.getItem(STORAGE_KEY_V2);
        if (savedV2) {
            const parsed = JSON.parse(savedV2);
            state = {
                ...state,
                ...parsed,
                durations: { ...state.durations, ...(parsed.durations || {}) },
                pomoStats: { ...state.pomoStats, ...(parsed.pomoStats || {}) },
                tasks: Array.isArray(parsed.tasks) ? parsed.tasks : []
            };
            return;
        }

        // Seamless migration from v1
        const savedV1 = localStorage.getItem(STORAGE_KEY_V1);
        if (savedV1) {
            const v1 = JSON.parse(savedV1);
            state.memberId = v1.memberId || state.memberId;
            state.memberName = v1.memberName || '';
            state.soundEnabled = v1.soundEnabled !== undefined ? v1.soundEnabled : true;
            state.autoAdvance = Boolean(v1.autoAdvance);
            state.strictFocus = v1.strictFocus !== undefined ? v1.strictFocus : true;
            state.durations = { ...state.durations, ...(v1.durations || {}) };
            state.tasks = Array.isArray(v1.tasks) ? v1.tasks : [];
            state.activeTaskId = v1.activeTaskId || null;
            state.pomoStats = {
                completedBlocks: v1.completedBlocks || 0,
                failedBlocks: v1.failedBlocks || 0,
                currentStreak: v1.currentStreak || 0,
                bestStreak: v1.bestStreak || 0,
                totalFocusMinutes: v1.totalFocusMinutes || 0
            };
            persistLocalState();
        }
    } catch (e) {
        // Ignore storage restrictions
    }
}

function persistLocalState() {
    try {
        localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
    } catch (e) {
        // Ignore storage restrictions
    }
}

function loadLocalRoomsCache() {
    try {
        const raw = localStorage.getItem(LOCAL_ROOMS_STORAGE_KEY);
        if (raw) localRoomsCache = JSON.parse(raw) || {};
    } catch (e) {
        localRoomsCache = {};
    }
}

function persistLocalRoomsCache() {
    try {
        localStorage.setItem(LOCAL_ROOMS_STORAGE_KEY, JSON.stringify(localRoomsCache));
    } catch (e) {}
}

function setupKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            ['profile-sheet', 'circle-sheet', 'settings-sheet', 'disable-strict-sheet', 'reset-stats-sheet'].forEach(id => {
                document.getElementById(id)?.classList.add('hidden');
            });
            return;
        }

        const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if (activeTab === 'focus') {
            if (e.code === 'Space') {
                e.preventDefault();
                window.toggleTimer();
            } else if (e.key === 'r' || e.key === 'R') {
                e.preventDefault();
                window.resetCurrentTimer();
            }
        }
    });
}

// ============================================================================
// 4. FIRESTORE STUDYPLACE SYNC (ATOMIC UPDATES)
// ============================================================================
function getStudyRoomDocRef(roomId) {
    return doc(db, 'artifacts', appId, 'public', 'data', 'zigurattami_rooms', roomId);
}

function buildDefaultRoomDoc(roomId, titleOverride = null) {
    const defaultTitle = roomId === DEFAULT_ROOM_ID ? 'Main Studyplace' : 'Cozy Study Circle';
    return {
        id: roomId,
        title: titleOverride || defaultTitle,
        createdAt: Date.now(),
        members: {},
        ziggurat: {
            patches: [],
            totalPatches: 0
        }
    };
}

async function ensureAndSubscribeRoom(roomId) {
    if (unsubscribeRoom) {
        unsubscribeRoom();
        unsubscribeRoom = null;
    }

    if (useLocalMemoryFallback) {
        if (!localRoomsCache[roomId]) {
            if (roomId === DEFAULT_ROOM_ID) {
                localRoomsCache[roomId] = buildDefaultRoomDoc(roomId, 'Main Studyplace');
                persistLocalRoomsCache();
            } else {
                showToast("Study circle not found — switched to Main Studyplace", "warning");
                currentRoomId = DEFAULT_ROOM_ID;
                updateRoomUrlParam(null);
                if (!localRoomsCache[DEFAULT_ROOM_ID]) {
                    localRoomsCache[DEFAULT_ROOM_ID] = buildDefaultRoomDoc(DEFAULT_ROOM_ID, 'Main Studyplace');
                    persistLocalRoomsCache();
                }
            }
        }
        currentRoomData = localRoomsCache[currentRoomId];
        reconcileSelfPresenceFromRoom();
        renderAll();
        return;
    }

    if (!currentUser || !db) return;

    const roomRef = getStudyRoomDocRef(roomId);
    try {
        const snap = await getDoc(roomRef);
        if (!snap.exists()) {
            if (roomId === DEFAULT_ROOM_ID) {
                const docData = buildDefaultRoomDoc(DEFAULT_ROOM_ID, 'Main Studyplace');
                await setDoc(roomRef, docData, { merge: true });
            } else {
                showToast("Study circle not found — returning to Main Studyplace", "warning");
                currentRoomId = DEFAULT_ROOM_ID;
                updateRoomUrlParam(null);
                await ensureAndSubscribeRoom(DEFAULT_ROOM_ID);
                return;
            }
        }
    } catch (err) {
        console.warn("Falling back to local room mode:", err.message);
        useLocalMemoryFallback = true;
        await ensureAndSubscribeRoom(roomId);
        return;
    }

    unsubscribeRoom = onSnapshot(
        roomRef,
        (snap) => {
            if (!snap.exists()) {
                if (roomId !== DEFAULT_ROOM_ID) {
                    showToast("Study circle closed — returning to Main Studyplace", "info");
                    window.switchToMainStudyplace();
                }
                return;
            }
            const data = snap.data();
            // Normalize legacy room docs that don't have ziggurat object yet
            if (!data.ziggurat) {
                data.ziggurat = { patches: [], totalPatches: 0 };
            }
            if (!Array.isArray(data.ziggurat.patches)) {
                data.ziggurat.patches = [];
            }
            currentRoomData = data;
            reconcileSelfPresenceFromRoom();
            // Silent, calm re-render (no noisy sounds/toasts on remote changes)
            renderAll();
        },
        (err) => {
            console.error("Room snapshot error:", err);
        }
    );
}

function reconcileSelfPresenceFromRoom() {
    if (!currentRoomData || !currentRoomData.members) return;
    const remoteMe = currentRoomData.members[state.memberId];
    // If another user gently checked us out as stale while we were away
    if (remoteMe && remoteMe.checkedIn === false && state.checkedIn) {
        const checkedOutRecently = remoteMe.checkedOutAt && state.checkedInAt && remoteMe.checkedOutAt >= state.checkedInAt;
        if (checkedOutRecently) {
            state.checkedIn = false;
            state.checkedInAt = null;
            state.lastWeaveSyncAt = null;
            state.passiveWeaveSeconds = 0;
            persistLocalState();
        }
    }
}

function buildSelfMemberPayload(overrides = {}) {
    const now = Date.now();
    return {
        id: state.memberId,
        name: state.memberName || 'Friend',
        avatar: state.avatar || '🐱',
        yarnColor: state.yarnColor || '#E86A58',
        stitchPattern: state.stitchPattern || 'vknit',
        mood: state.mood || 'studying',
        statusNote: state.statusNote || '',
        checkedIn: Boolean(state.checkedIn),
        checkedInAt: state.checkedIn ? (state.checkedInAt || now) : null,
        checkedOutAt: !state.checkedIn ? (overrides.checkedOutAt || now) : null,
        patchesContributed: state.personalPatchesContributed || 0,
        updatedAt: now,
        ...overrides
    };
}

async function atomicUpdateSelfMember(overrides = {}) {
    if (!currentRoomId || !state.memberName) return;
    const payload = buildSelfMemberPayload(overrides);

    if (useLocalMemoryFallback) {
        if (!localRoomsCache[currentRoomId]) {
            localRoomsCache[currentRoomId] = buildDefaultRoomDoc(currentRoomId);
        }
        localRoomsCache[currentRoomId].members = localRoomsCache[currentRoomId].members || {};
        localRoomsCache[currentRoomId].members[state.memberId] = payload;
        persistLocalRoomsCache();
        currentRoomData = localRoomsCache[currentRoomId];
        renderAll();
        return;
    }

    if (!currentUser || !db) return;
    const roomRef = getStudyRoomDocRef(currentRoomId);
    try {
        await updateDoc(roomRef, {
            [`members.${state.memberId}`]: payload
        });
    } catch (err) {
        try {
            await setDoc(roomRef, { members: { [state.memberId]: payload } }, { merge: true });
        } catch (err2) {
            console.error("Failed to sync member presence:", err2);
        }
    }
}

async function atomicCommitSharedPatches(patchObjects) {
    if (!patchObjects || patchObjects.length === 0 || !currentRoomId) return;

    if (useLocalMemoryFallback) {
        if (!localRoomsCache[currentRoomId]) {
            localRoomsCache[currentRoomId] = buildDefaultRoomDoc(currentRoomId);
        }
        const room = localRoomsCache[currentRoomId];
        if (!room.ziggurat) room.ziggurat = { patches: [], totalPatches: 0 };
        if (!Array.isArray(room.ziggurat.patches)) room.ziggurat.patches = [];
        room.ziggurat.patches.push(...patchObjects);
        room.ziggurat.totalPatches = room.ziggurat.patches.length;
        if (room.members && room.members[state.memberId]) {
            room.members[state.memberId].patchesContributed = (room.members[state.memberId].patchesContributed || 0) + patchObjects.length;
            room.members[state.memberId].updatedAt = Date.now();
        }
        persistLocalRoomsCache();
        currentRoomData = room;
        lastAnimatedPatchIndex = room.ziggurat.patches.length - 1;
        renderAll();
        return;
    }

    if (!currentUser || !db) return;
    const roomRef = getStudyRoomDocRef(currentRoomId);
    const currentLen = currentRoomData?.ziggurat?.patches?.length || 0;
    lastAnimatedPatchIndex = currentLen + patchObjects.length - 1;

    try {
        await updateDoc(roomRef, {
            'ziggurat.patches': arrayUnion(...patchObjects),
            'ziggurat.totalPatches': increment(patchObjects.length),
            [`members.${state.memberId}.patchesContributed`]: increment(patchObjects.length),
            [`members.${state.memberId}.updatedAt`]: Date.now()
        });
    } catch (err) {
        console.error("Failed to commit shared patches:", err);
    }
}

// ============================================================================
// 5. CHECK-IN / CHECK-OUT & PASSIVE KNITTING ENGINE
// ============================================================================
window.handlePrimaryCheckInTap = function() {
    if (!state.memberName || !state.memberName.trim()) {
        shouldCheckInAfterProfileSave = true;
        window.openProfileSheet(true);
        return;
    }
    checkInSelf();
};

async function checkInSelf() {
    const now = Date.now();
    state.checkedIn = true;
    state.checkedInAt = now;
    state.lastWeaveSyncAt = now;
    state.passiveWeaveSeconds = state.passiveWeaveSeconds || 0;
    staleSelfDismissed = false;
    lastHeartbeatAt = now;
    persistLocalState();

    playGentleCheckInChime();
    if (navigator.vibrate) {
        try { navigator.vibrate(12); } catch (e) {}
    }

    renderAll();
    await atomicUpdateSelfMember({ checkedIn: true, checkedInAt: now, checkedOutAt: null });
    showToast("Checked in! Put your phone down & study calmly 🧶", "success");
}

window.checkOutSelf = async function() {
    // Settle any final elapsed time before checking out
    await processPassiveKnittingClock(true);

    const now = Date.now();
    state.checkedIn = false;
    state.checkedInAt = null;
    state.lastWeaveSyncAt = null;
    state.passiveWeaveSeconds = 0;
    staleSelfDismissed = false;
    persistLocalState();

    if (navigator.vibrate) {
        try { navigator.vibrate(8); } catch (e) {}
    }

    renderAll();
    await atomicUpdateSelfMember({ checkedIn: false, checkedInAt: null, checkedOutAt: now });
    showToast("Checked out — great study session!", "info");
};

window.confirmStillHere = async function() {
    staleSelfDismissed = true;
    const now = Date.now();
    state.lastWeaveSyncAt = now;
    lastHeartbeatAt = now;
    persistLocalState();
    renderAll();
    await atomicUpdateSelfMember({ updatedAt: now });
    showToast("Welcome back! Still checked in 🐾", "success");
};

window.checkOutStaleMember = async function(memberId) {
    if (!currentRoomData || !currentRoomData.members || !currentRoomData.members[memberId]) return;
    const targetName = currentRoomData.members[memberId].name || 'Member';
    const now = Date.now();

    if (useLocalMemoryFallback) {
        currentRoomData.members[memberId].checkedIn = false;
        currentRoomData.members[memberId].checkedOutAt = now;
        currentRoomData.members[memberId].updatedAt = now;
        persistLocalRoomsCache();
        renderAll();
        showToast(`Marked ${targetName} as checked out`, "info");
        return;
    }

    if (!currentUser || !db) return;
    try {
        await updateDoc(getStudyRoomDocRef(currentRoomId), {
            [`members.${memberId}.checkedIn`]: false,
            [`members.${memberId}.checkedOutAt`]: now,
            [`members.${memberId}.updatedAt`]: now
        });
        showToast(`Marked ${targetName} as checked out`, "info");
    } catch (err) {
        console.error("Failed to check out stale member:", err);
    }
};

window.selectMoodChip = async function(moodId) {
    state.mood = moodId;
    persistLocalState();
    renderMoodChips();
    if (state.checkedIn) {
        await atomicUpdateSelfMember({ mood: moodId });
    }
};

window.handleSaveStatusNote = async function(e) {
    e.preventDefault();
    const input = document.getElementById('status-note-input');
    if (!input) return;
    state.statusNote = input.value.trim();
    persistLocalState();
    input.blur();
    if (state.checkedIn) {
        await atomicUpdateSelfMember({ statusNote: state.statusNote });
        showToast(state.statusNote ? "Study note updated" : "Study note cleared", "success");
    }
};

function setupPresenceTicker() {
    if (presenceInterval) clearInterval(presenceInterval);
    // Calm 5-second cadence so UI stays tranquil and battery-friendly
    presenceInterval = setInterval(() => {
        if (state.checkedIn) {
            processPassiveKnittingClock(false);
        }
    }, 5000);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && state.checkedIn) {
            processPassiveKnittingClock(false);
        }
    });
}

async function processPassiveKnittingClock(isCheckingOut = false) {
    if (!state.checkedIn) return;
    const now = Date.now();
    const lastSync = state.lastWeaveSyncAt || state.checkedInAt || now;
    const rawElapsedSec = Math.max(0, Math.floor((now - lastSync) / 1000));

    if (rawElapsedSec > 0) {
        const effectiveSec = Math.min(rawElapsedSec, MAX_CATCHUP_SECONDS);
        state.passiveWeaveSeconds = (state.passiveWeaveSeconds || 0) + effectiveSec;
        state.totalPresentSeconds = (state.totalPresentSeconds || 0) + effectiveSec;
        state.lastWeaveSyncAt = now;
    }

    const patchesEarned = Math.floor(state.passiveWeaveSeconds / PASSIVE_PATCH_SECONDS);
    if (patchesEarned > 0 && !isCommittingPatches) {
        isCommittingPatches = true;
        try {
            const countToCommit = Math.min(patchesEarned, 4);
            state.passiveWeaveSeconds = state.passiveWeaveSeconds % PASSIVE_PATCH_SECONDS;
            state.personalPatchesContributed = (state.personalPatchesContributed || 0) + countToCommit;
            persistLocalState();

            const newPatches = [];
            for (let i = 0; i < countToCommit; i++) {
                newPatches.push({
                    id: 'pt_' + now.toString(36) + '_' + Math.random().toString(36).substring(2, 6),
                    color: state.yarnColor || '#E86A58',
                    pattern: state.stitchPattern || 'vknit',
                    knittedBy: state.memberName || 'Friend',
                    knittedById: state.memberId,
                    avatar: state.avatar || '🐱',
                    note: state.statusNote || '',
                    mood: state.mood || 'studying',
                    createdAt: now + i
                });
            }
            await atomicCommitSharedPatches(newPatches);
        } finally {
            isCommittingPatches = false;
        }
    } else {
        persistLocalState();
    }

    // Quiet 5-minute heartbeat so active studyplace members never look stale
    if (!isCheckingOut && (now - lastHeartbeatAt) >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = now;
        atomicUpdateSelfMember({ updatedAt: now });
    }

    renderCheckInHeroAndPresence();
    renderPassiveProgressBar();
    if (activeTab === 'studyplace') renderMultiplayerPreviewLoom();
    if (activeTab === 'loom') renderFullInfiniteTower();
}

// ============================================================================
// 6. PROFILE, STYLE STUDIO & CIRCLE NAVIGATION
// ============================================================================
window.switchTab = function(tabName) {
    if (!['studyplace', 'loom', 'focus'].includes(tabName)) return;
    activeTab = tabName;

    ['studyplace', 'loom', 'focus'].forEach(t => {
        const view = document.getElementById(`view-${t}`);
        if (view) view.classList.toggle('hidden', t !== tabName);

        const mBtn = document.getElementById(`mnav-${t}`);
        if (mBtn) {
            mBtn.className = t === tabName
                ? 'mnav-btn min-h-[46px] py-2 px-2 rounded-2xl border-2 border-cocoa bg-cocoa text-cloud text-[11px] font-bold flex items-center justify-center gap-1.5 transition'
                : 'mnav-btn min-h-[46px] py-2 px-2 rounded-2xl border-2 border-cocoa/30 bg-cream text-cocoa text-[11px] font-bold flex items-center justify-center gap-1.5 transition';
        }

        const dBtn = document.getElementById(`dnav-${t}`);
        if (dBtn) {
            dBtn.className = t === tabName
                ? 'dnav-btn px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wide transition flex items-center gap-1.5 bg-cocoa text-cloud'
                : 'dnav-btn px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wide transition flex items-center gap-1.5 text-cocoa hover:bg-cloud/70';
        }
    });

    window.scrollTo({ top: 0, behavior: 'instant' });
    updateFloatingPomoPill();
    if (tabName === 'loom') {
        renderFullInfiniteTower();
        scrollTowerToTopLatest();
    }
};

window.openProfileSheet = function(fromCheckIn = false) {
    shouldCheckInAfterProfileSave = Boolean(fromCheckIn);
    const titleEl = document.getElementById('profile-sheet-title');
    const submitEl = document.getElementById('profile-sheet-submit');
    const nameInput = document.getElementById('profile-name-input');

    if (titleEl) titleEl.textContent = fromCheckIn ? 'QUICK CHECK-IN PROFILE' : 'EDIT YOUR PROFILE';
    if (submitEl) submitEl.textContent = (fromCheckIn || !state.checkedIn) ? 'Save & Check In' : 'Save Profile';
    if (nameInput) nameInput.value = state.memberName || '';

    renderStylePickers();
    document.getElementById('profile-sheet').classList.remove('hidden');
    setTimeout(() => nameInput?.focus(), 120);
};

window.handleSaveProfileSheet = async function(e) {
    e.preventDefault();
    const nameInput = document.getElementById('profile-name-input');
    const name = nameInput ? nameInput.value.trim() : '';
    if (!name) return;

    state.memberName = name;
    persistLocalState();
    window.closeSheet('profile-sheet');

    if (shouldCheckInAfterProfileSave || !state.checkedIn) {
        shouldCheckInAfterProfileSave = false;
        await checkInSelf();
    } else {
        renderAll();
        await atomicUpdateSelfMember({ name: state.memberName, avatar: state.avatar, yarnColor: state.yarnColor });
        showToast("Profile updated!", "success");
    }
};

window.selectAvatar = async function(emoji) {
    state.avatar = emoji;
    persistLocalState();
    renderStylePickers();
    renderCheckInHeroAndPresence();
    renderMultiplayerPreviewLoom();
    if (state.checkedIn && state.memberName) {
        await atomicUpdateSelfMember({ avatar: emoji });
    }
};

window.selectYarnColor = async function(hex) {
    state.yarnColor = hex;
    persistLocalState();
    renderStylePickers();
    renderMultiplayerPreviewLoom();
    if (state.checkedIn && state.memberName) {
        await atomicUpdateSelfMember({ yarnColor: hex });
    }
};

window.selectStitchPattern = async function(patternId) {
    state.stitchPattern = patternId;
    persistLocalState();
    renderStylePickers();
    if (state.checkedIn && state.memberName) {
        await atomicUpdateSelfMember({ stitchPattern: patternId });
    }
};

window.toggleRecentlyOutDrawer = function() {
    isRecentlyOutExpanded = !isRecentlyOutExpanded;
    const list = document.getElementById('recently-out-list');
    const chevron = document.getElementById('recently-out-chevron');
    if (list) list.classList.toggle('hidden', !isRecentlyOutExpanded);
    if (chevron) chevron.classList.toggle('rotate-180', isRecentlyOutExpanded);
};

window.openCircleSheet = function() {
    const titleEl = document.getElementById('sheet-current-room-title');
    const idEl = document.getElementById('sheet-current-room-id');
    const mainBtn = document.getElementById('sheet-return-main-btn');

    if (titleEl) titleEl.textContent = currentRoomData?.title || 'Main Studyplace';
    if (idEl) idEl.textContent = currentRoomId;
    if (mainBtn) mainBtn.disabled = (currentRoomId === DEFAULT_ROOM_ID);

    document.getElementById('circle-sheet').classList.remove('hidden');
};

window.switchToMainStudyplace = async function() {
    window.closeSheet('circle-sheet');
    currentRoomId = DEFAULT_ROOM_ID;
    updateRoomUrlParam(null);
    await ensureAndSubscribeRoom(DEFAULT_ROOM_ID);
    showToast("Switched to Main Studyplace", "info");
};

window.handleCreateStudyRoom = async function(e) {
    e.preventDefault();
    const titleInput = document.getElementById('new-room-title');
    const title = titleInput ? titleInput.value.trim() : '';
    if (!title) return;

    const newId = 'zg_' + Math.random().toString(36).substring(2, 10);
    const roomDoc = buildDefaultRoomDoc(newId, title);
    if (state.memberName && state.checkedIn) {
        roomDoc.members[state.memberId] = buildSelfMemberPayload();
    }

    if (useLocalMemoryFallback) {
        localRoomsCache[newId] = roomDoc;
        persistLocalRoomsCache();
    } else if (currentUser && db) {
        await setDoc(getStudyRoomDocRef(newId), roomDoc);
    }

    if (titleInput) titleInput.value = '';
    currentRoomId = newId;
    updateRoomUrlParam(newId);
    window.closeSheet('circle-sheet');
    await ensureAndSubscribeRoom(newId);
    showToast(`Created circle "${title}"`, "success");
};

window.handleOpenExistingRoomCode = async function(e) {
    e.preventDefault();
    const input = document.getElementById('join-room-code-input');
    const raw = input ? input.value.trim() : '';
    if (!raw) return;

    let extractedId = raw;
    try {
        if (raw.includes('room=')) {
            const url = new URL(raw.startsWith('http') ? raw : 'https://dummy.local/' + raw);
            extractedId = url.searchParams.get('room') || raw;
        }
    } catch (err) {
        const match = raw.match(/room=([a-zA-Z0-9_-]+)/);
        if (match) extractedId = match[1];
    }

    extractedId = extractedId.trim();
    if (!extractedId) return;

    if (input) input.value = '';
    currentRoomId = extractedId;
    updateRoomUrlParam(extractedId);
    window.closeSheet('circle-sheet');
    await ensureAndSubscribeRoom(extractedId);
};

window.shareOrCopyRoomLink = async function() {
    let shareUrl = window.location.href;
    try {
        const url = new URL(window.location.href);
        if (currentRoomId && currentRoomId !== DEFAULT_ROOM_ID) {
            url.searchParams.set('room', currentRoomId);
        } else {
            url.searchParams.delete('room');
        }
        shareUrl = url.toString();
    } catch (e) {}

    if (navigator.share && isTouchMobileDevice()) {
        try {
            await navigator.share({
                title: `Zigurattami // ${currentRoomData?.title || 'Main Studyplace'}`,
                text: 'Check in at the studyplace & knit together:',
                url: shareUrl
            });
            return;
        } catch (err) {
            // Fall back to clipboard
        }
    }

    try {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Invite link copied! 🧶", "success");
    } catch (err) {
        const tempInput = document.createElement('textarea');
        tempInput.value = shareUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
        showToast("Invite link copied! 🧶", "success");
    }
};

function updateRoomUrlParam(roomId) {
    try {
        const url = new URL(window.location.href);
        if (roomId && roomId !== DEFAULT_ROOM_ID) {
            url.searchParams.set('room', roomId);
        } else {
            url.searchParams.delete('room');
        }
        window.history.replaceState({}, '', url.toString());
    } catch (e) {}
}

window.closeSheet = function(sheetId) {
    document.getElementById(sheetId)?.classList.add('hidden');
};

window.handleBackdropClose = function(e, sheetId) {
    if (e.target && e.target.id === sheetId) {
        window.closeSheet(sheetId);
    }
};

// ============================================================================
// 7. INFINITE ZIGGURAT & MULTIPLAYER LOOM RENDERING
// ============================================================================
function getSkyThemeForCount(patchCount) {
    let active = SKY_THEMES[0];
    for (const theme of SKY_THEMES) {
        if (patchCount >= theme.minPatches) active = theme;
    }
    return active;
}

function buildStitchPatternDefs(svgIdPrefix) {
    return `
        <linearGradient id="${svgIdPrefix}-yarn-grad" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="#E86A58" />
            <stop offset="55%" stop-color="#F3BA4A" />
            <stop offset="100%" stop-color="#FAD4CE" />
        </linearGradient>
        <radialGradient id="${svgIdPrefix}-needle-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#FFFDF9" stop-opacity="1" />
            <stop offset="55%" stop-color="#F3BA4A" stop-opacity="0.7" />
            <stop offset="100%" stop-color="#E86A58" stop-opacity="0" />
        </radialGradient>
        <pattern id="${svgIdPrefix}-pat-vknit" width="12" height="10" patternUnits="userSpaceOnUse">
            <path d="M2,3 L6,7 L10,3" fill="none" stroke="#FFFDF9" stroke-opacity="0.55" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
        </pattern>
        <pattern id="${svgIdPrefix}-pat-ribbed" width="8" height="10" patternUnits="userSpaceOnUse">
            <line x1="2" y1="1" x2="2" y2="9" stroke="#FFFDF9" stroke-opacity="0.45" stroke-width="1.4" stroke-linecap="round" />
            <line x1="6" y1="1" x2="6" y2="9" stroke="#3B2820" stroke-opacity="0.16" stroke-width="1.2" stroke-linecap="round" />
        </pattern>
        <pattern id="${svgIdPrefix}-pat-cable" width="14" height="12" patternUnits="userSpaceOnUse">
            <path d="M2,2 Q7,6 2,10 M12,2 Q7,6 12,10" fill="none" stroke="#FFFDF9" stroke-opacity="0.55" stroke-width="1.4" stroke-linecap="round" />
        </pattern>
        <pattern id="${svgIdPrefix}-pat-seed" width="10" height="10" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.1" fill="#FFFDF9" fill-opacity="0.6" />
            <circle cx="8" cy="7.5" r="1.1" fill="#3B2820" fill-opacity="0.22" />
        </pattern>
    `;
}

function buildSkyDecorLayer(themeId, width = 360, topY = 0, height = 220) {
    if (themeId === 'clouds') {
        return `
            <g class="sky-cloud-drift" opacity="0.85">
                <path d="M36,${topY + 34} Q42,${topY + 22} 54,${topY + 25} Q62,${topY + 18} 72,${topY + 25} Q82,${topY + 24} 84,${topY + 34} Z" fill="#FFFDF9" stroke="#3B2820" stroke-width="1.2" />
                <path d="M270,${topY + 46} Q278,${topY + 34} 290,${topY + 37} Q300,${topY + 30} 310,${topY + 37} Q320,${topY + 37} 322,${topY + 46} Z" fill="#FFFDF9" stroke="#3B2820" stroke-width="1.2" />
            </g>
        `;
    }
    if (themeId === 'starlight' || themeId === 'aurora') {
        const stars = [
            { x: 34, y: topY + 24, r: 1.8 }, { x: 88, y: topY + 42, r: 1.4 },
            { x: 142, y: topY + 18, r: 1.6 }, { x: 228, y: topY + 22, r: 1.9 },
            { x: 286, y: topY + 38, r: 1.5 }, { x: 326, y: topY + 20, r: 1.7 }
        ];
        const auroraRibbon = themeId === 'aurora'
            ? `<path d="M0,${topY + 42} Q90,${topY + 12} 180,${topY + 38} T360,${topY + 28}" fill="none" stroke="#A6D8B4" stroke-opacity="0.32" stroke-width="14" stroke-linecap="round" />`
            : '';
        return auroraRibbon + stars.map((s, i) => `
            <circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="#F3BA4A" class="sky-star-twinkle" style="animation-delay:${i * 0.5}s" />
        `).join('');
    }
    return '';
}

function renderBuiltPatchSvg(coords, patchData, globalIdx, svgPrefix) {
    const color = patchData?.color || coords.defaultColor;
    const pat = ['vknit', 'ribbed', 'cable', 'seed'].includes(patchData?.pattern) ? patchData.pattern : 'vknit';
    const numLabel = String(globalIdx + 1).padStart(2, '0');
    const isSelected = selectedPatchIndex === globalIdx;
    const isAnimated = lastAnimatedPatchIndex === globalIdx;
    const cx = coords.x + coords.w / 2;
    const cy = coords.y + coords.h / 2;

    return `
        <g onclick="inspectPatch(${globalIdx})" class="cursor-pointer ${isAnimated ? 'knitted-patch-placed' : ''}">
            <rect x="${coords.x}" y="${coords.y}" width="${coords.w}" height="${coords.h}" rx="6"
                fill="${color}" stroke="${isSelected ? '#FFFDF9' : '#3B2820'}" stroke-width="${isSelected ? '2.6' : '1.8'}" />
            <rect x="${coords.x + 1}" y="${coords.y + 1}" width="${coords.w - 2}" height="${coords.h - 2}" rx="5"
                fill="url(#${svgPrefix}-pat-${pat})" />
            ${isSelected ? `<rect x="${coords.x - 1.5}" y="${coords.y - 1.5}" width="${coords.w + 3}" height="${coords.h + 3}" rx="7.5" fill="none" stroke="#3B2820" stroke-width="1.5" stroke-dasharray="3 2" />` : ''}
            <text x="${cx}" y="${cy + 3.5}" text-anchor="middle"
                font-family="Fredoka, sans-serif" font-size="8.5" font-weight="bold" fill="#FFFDF9" stroke="#3B2820" stroke-width="0.45">${numLabel}</text>
        </g>
    `;
}

function renderTargetPatchSvg(coords, globalIdx, activeFraction, svgPrefix) {
    const numLabel = String(globalIdx + 1).padStart(2, '0');
    const fillH = activeFraction > 0 ? Math.max(3, Math.round(coords.h * activeFraction)) : 0;
    const fillY = coords.y + (coords.h - fillH);
    const needleX = coords.x + 7 + ((coords.w - 14) * ((Math.sin(Date.now() / 1200) + 1) / 2));

    return {
        needleX,
        needleY: fillH > 0 ? fillY : coords.y + coords.h - 5,
        svg: `
            <g>
                <rect x="${coords.x}" y="${coords.y}" width="${coords.w}" height="${coords.h}" rx="6"
                    fill="#FFFDF9" stroke="#E86A58" stroke-width="1.8" stroke-dasharray="3.5 2.5"
                    class="${activeFraction === 0 ? 'knitted-active-target' : ''}" />
                ${fillH > 0 ? `
                    <rect x="${coords.x + 1.5}" y="${fillY}" width="${coords.w - 3}" height="${Math.max(2, fillH - 1.5)}" rx="4"
                        fill="url(#${svgPrefix}-yarn-grad)" class="cozy-stone-glow" />
                    <line x1="${coords.x + 3}" y1="${fillY}" x2="${coords.x + coords.w - 3}" y2="${fillY}"
                        stroke="#FFFDF9" stroke-width="1.6" stroke-linecap="round" />
                    <circle cx="${needleX.toFixed(1)}" cy="${fillY}" r="4.5" fill="url(#${svgPrefix}-needle-glow)" class="cozy-lantern-halo" />
                    <circle cx="${needleX.toFixed(1)}" cy="${fillY}" r="1.8" fill="#FFFDF9" stroke="#3B2820" stroke-width="0.9" />
                ` : ''}
                <text x="${coords.x + coords.w / 2}" y="${coords.y + coords.h / 2 + 3.5}" text-anchor="middle"
                    font-family="Fredoka, sans-serif" font-size="8.5" font-weight="bold" fill="#3B2820">${numLabel}</text>
            </g>
        `
    };
}

function renderMochiAndFagiolinoSvg(someoneIsKnitting) {
    const bodyAnim = someoneIsKnitting ? 'knitter-active-bob' : 'knitter-sleepy-bob';
    const needleL = someoneIsKnitting ? 'needle-active-l' : '';
    const needleR = someoneIsKnitting ? 'needle-active-r' : '';

    const mochi = `
        <g transform="translate(8, 126)">
            <g class="${bodyAnim}">
                <path d="M12,62 Q-2,55 4,43 Q8,37 13,44" fill="#F3BA4A" stroke="#3B2820" stroke-width="2" stroke-linecap="round" />
                <ellipse cx="26" cy="54" rx="17" ry="18" fill="#FFFDF9" stroke="#3B2820" stroke-width="2" />
                <ellipse cx="27" cy="57" rx="10" ry="11" fill="#FAD4CE" opacity="0.55" />
                <polygon points="12,26 14,12 22,21" fill="#FFFDF9" stroke="#3B2820" stroke-width="2" stroke-linejoin="round" />
                <polygon points="40,26 38,12 30,21" fill="#FFFDF9" stroke="#3B2820" stroke-width="2" stroke-linejoin="round" />
                <polygon points="14,24 15.5,15.5 20.5,21" fill="#FAD4CE" />
                <polygon points="38,24 36.5,15.5 31.5,21" fill="#FAD4CE" />
                <ellipse cx="26" cy="31" rx="17" ry="14" fill="#FFFDF9" stroke="#3B2820" stroke-width="2" />
                <path d="M13,24 A13,11 0 0,1 24,18 L21,26 Z" fill="#F3BA4A" />
                ${someoneIsKnitting ? `
                    <circle cx="20" cy="30" r="2" fill="#3B2820" />
                    <circle cx="32" cy="30" r="2" fill="#3B2820" />
                    <circle cx="20.7" cy="29.3" r="0.7" fill="#FFFDF9" />
                    <circle cx="32.7" cy="29.3" r="0.7" fill="#FFFDF9" />
                ` : `
                    <path d="M17.5,30.5 Q20,33 22.5,30.5" fill="none" stroke="#3B2820" stroke-width="1.8" stroke-linecap="round" />
                    <path d="M29.5,30.5 Q32,33 34.5,30.5" fill="none" stroke="#3B2820" stroke-width="1.8" stroke-linecap="round" />
                    <text x="41" y="15" font-family="Fredoka, sans-serif" font-size="9" font-weight="bold" fill="#7D6357">zZz</text>
                `}
                <ellipse cx="26" cy="33" rx="1.8" ry="1.2" fill="#E86A58" />
                <path d="M23.5,35 Q26,37.2 26,34.5 Q26,37.2 28.5,35" fill="none" stroke="#3B2820" stroke-width="1.4" stroke-linecap="round" />
                <circle cx="16" cy="33.5" r="2.4" fill="#FAD4CE" />
                <circle cx="36" cy="33.5" r="2.4" fill="#FAD4CE" />
                <g class="${needleL}">
                    <line x1="16" y1="56" x2="43" y2="39" stroke="#C68B59" stroke-width="2.2" stroke-linecap="round" />
                    <circle cx="43.5" cy="38.5" r="2" fill="#E86A58" stroke="#3B2820" stroke-width="1.2" />
                    <line x1="38" y1="56" x2="14" y2="39" stroke="#C68B59" stroke-width="2.2" stroke-linecap="round" />
                    <circle cx="13.5" cy="38.5" r="2" fill="#E86A58" stroke="#3B2820" stroke-width="1.2" />
                    <circle cx="18" cy="51" r="4.2" fill="#FFFDF9" stroke="#3B2820" stroke-width="1.8" />
                    <circle cx="35" cy="51" r="4.2" fill="#FFFDF9" stroke="#3B2820" stroke-width="1.8" />
                </g>
                <circle cx="46" cy="65" r="6.8" fill="#E86A58" stroke="#3B2820" stroke-width="1.8" />
                <path d="M41,62 Q46,65 51,61 M41,67 Q46,64 51,68" fill="none" stroke="#3B2820" stroke-width="1.1" />
            </g>
        </g>
    `;

    const fagiolino = `
        <g transform="translate(298, 128)">
            <g class="${bodyAnim}">
                <ellipse cx="21" cy="68" rx="4.5" ry="2.8" fill="#3B2820" />
                <ellipse cx="33" cy="68" rx="4.5" ry="2.8" fill="#3B2820" />
                <path d="M27,20 C39,20 44,31 42,45 C40,58 37,66 26,66 C16,66 13,57 14,47 C15,40 18,38 17,32 C16,25 20,20 27,20 Z"
                    fill="#F6EAD7" stroke="#3B2820" stroke-width="2" />
                <path d="M34,27 Q37,33 36,41" fill="none" stroke="#FFFDF9" stroke-width="2.2" stroke-linecap="round" />
                <path d="M16,24 Q27,11 39,24 Z" fill="#65AD7B" stroke="#3B2820" stroke-width="1.8" stroke-linejoin="round" />
                <rect x="15" y="22" width="25" height="4.5" rx="2.2" fill="#F3BA4A" stroke="#3B2820" stroke-width="1.6" />
                <circle cx="27.5" cy="12" r="3.5" fill="#E86A58" stroke="#3B2820" stroke-width="1.6" />
                ${someoneIsKnitting ? `
                    <circle cx="22" cy="34" r="1.9" fill="#3B2820" />
                    <circle cx="32" cy="34" r="1.9" fill="#3B2820" />
                    <circle cx="22.6" cy="33.3" r="0.6" fill="#FFFDF9" />
                    <circle cx="32.6" cy="33.3" r="0.6" fill="#FFFDF9" />
                ` : `
                    <path d="M19.5,34.5 Q22,36.8 24.5,34.5" fill="none" stroke="#3B2820" stroke-width="1.7" stroke-linecap="round" />
                    <path d="M29.5,34.5 Q32,36.8 34.5,34.5" fill="none" stroke="#3B2820" stroke-width="1.7" stroke-linecap="round" />
                `}
                <path d="M24.5,37.5 Q27,40 29.5,37.5" fill="none" stroke="#3B2820" stroke-width="1.5" stroke-linecap="round" />
                <circle cx="18.5" cy="36.5" r="2.2" fill="#FAD4CE" />
                <circle cx="35.5" cy="36.5" r="2.2" fill="#FAD4CE" />
                <g class="${needleR}">
                    <line x1="13" y1="50" x2="36" y2="38" stroke="#C68B59" stroke-width="2.1" stroke-linecap="round" />
                    <circle cx="36.5" cy="37.5" r="1.9" fill="#9B82D6" stroke="#3B2820" stroke-width="1.2" />
                    <line x1="33" y1="51" x2="10" y2="39" stroke="#C68B59" stroke-width="2.1" stroke-linecap="round" />
                    <circle cx="9.5" cy="38.5" r="1.9" fill="#9B82D6" stroke="#3B2820" stroke-width="1.2" />
                    <circle cx="16" cy="48" r="3.4" fill="#F6EAD7" stroke="#3B2820" stroke-width="1.7" />
                    <circle cx="31" cy="48" r="3.4" fill="#F6EAD7" stroke="#3B2820" stroke-width="1.7" />
                </g>
                <circle cx="7" cy="63" r="6.5" fill="#65AD7B" stroke="#3B2820" stroke-width="1.8" />
                <path d="M2,60 Q7,63 12,59 M2,65 Q7,62 12,66" fill="none" stroke="#3B2820" stroke-width="1.1" />
            </g>
        </g>
    `;

    return mochi + fagiolino;
}

function getActiveCheckedInMembers() {
    const membersObj = currentRoomData?.members || {};
    return Object.values(membersObj)
        .filter(m => m && m.checkedIn === true)
        .sort((a, b) => {
            if (a.id === state.memberId) return -1;
            if (b.id === state.memberId) return 1;
            return (a.checkedInAt || 0) - (b.checkedInAt || 0);
        });
}

function renderMultiplayerPreviewLoom() {
    const patches = currentRoomData?.ziggurat?.patches || [];
    const totalCount = patches.length;
    const stageIndex = Math.floor(totalCount / 15);
    const stageStart = stageIndex * 15;
    const stagePatches = patches.slice(stageStart, stageStart + 15);
    const activeStageSlot = totalCount % 15;

    const skyTheme = getSkyThemeForCount(totalCount);
    const skyContainer = document.getElementById('loom-preview-sky');
    if (skyContainer) {
        skyContainer.className = `${skyTheme.cssClass} border-2 border-cocoa rounded-2xl p-2 relative overflow-hidden`;
    }

    const tierLabel = document.getElementById('loom-preview-tier-label');
    const patchBadge = document.getElementById('loom-preview-patch-count');
    if (tierLabel) {
        tierLabel.textContent = `STAGE ${stageIndex + 1} // ${skyTheme.label}`;
    }
    if (patchBadge) {
        patchBadge.textContent = `${totalCount} ${totalCount === 1 ? 'PATCH' : 'PATCHES'}`;
    }

    const defsEl = document.getElementById('loom-preview-defs');
    const skyLayer = document.getElementById('loom-preview-sky-layer');
    const blocksLayer = document.getElementById('loom-preview-blocks-layer');
    const strandsLayer = document.getElementById('loom-preview-strands-layer');
    const artisansLayer = document.getElementById('loom-preview-artisans-layer');

    if (defsEl && !defsEl.dataset.ready) {
        defsEl.innerHTML = buildStitchPatternDefs('prev');
        defsEl.dataset.ready = '1';
    }
    if (skyLayer) {
        skyLayer.innerHTML = buildSkyDecorLayer(skyTheme.id, 360, 0, 226);
    }

    // Active weaving fraction based on self if checked in, or gentle 0.25 glow if others are knitting
    const activeMembers = getActiveCheckedInMembers();
    const someoneIsKnitting = activeMembers.length > 0;
    const selfFraction = state.checkedIn
        ? Math.max(0.08, Math.min(0.98, (state.passiveWeaveSeconds || 0) / PASSIVE_PATCH_SECONDS))
        : (someoneIsKnitting ? 0.28 : 0);

    let blocksHtml = '';
    let targetNeedle = { x: 180, y: 162 };

    STAGE_PATCH_COORDS.forEach((coords, slotIdx) => {
        const globalIdx = stageStart + slotIdx;
        if (slotIdx < stagePatches.length) {
            blocksHtml += renderBuiltPatchSvg(coords, stagePatches[slotIdx], globalIdx, 'prev');
        } else if (slotIdx === activeStageSlot) {
            const target = renderTargetPatchSvg(coords, globalIdx, selfFraction, 'prev');
            targetNeedle = { x: target.needleX, y: target.needleY };
            blocksHtml += target.svg;
        } else {
            const numLabel = String(globalIdx + 1).padStart(2, '0');
            blocksHtml += `
                <g opacity="0.48">
                    <rect x="${coords.x}" y="${coords.y}" width="${coords.w}" height="${coords.h}" rx="6"
                        fill="#F6EAD7" stroke="#3B2820" stroke-width="1.2" stroke-dasharray="2.5 2.5" />
                    <text x="${coords.x + coords.w / 2}" y="${coords.y + coords.h / 2 + 3.5}" text-anchor="middle"
                        font-family="Fredoka, sans-serif" font-size="8" font-weight="600" fill="#7D6357">${numLabel}</text>
                </g>
            `;
        }
    });

    // Cozy row tassels on Stage base corners (outer transform + inner animation group)
    blocksHtml += `
        <g transform="translate(72, 184)">
            <g class="tassel-sway">
                <line x1="0" y1="0" x2="0" y2="7" stroke="#E86A58" stroke-width="2" stroke-linecap="round" />
                <circle cx="0" cy="8" r="2.2" fill="#F3BA4A" stroke="#3B2820" stroke-width="1" />
            </g>
        </g>
        <g transform="translate(288, 184)">
            <g class="tassel-sway">
                <line x1="0" y1="0" x2="0" y2="7" stroke="#65AD7B" stroke-width="2" stroke-linecap="round" />
                <circle cx="0" cy="8" r="2.2" fill="#F3BA4A" stroke="#3B2820" stroke-width="1" />
            </g>
        </g>
    `;

    if (blocksLayer) blocksLayer.innerHTML = blocksHtml;

    // Render Mochi, Fagiolino + Multiplayer Mini Knitters on the Rug
    const seatSlots = [
        { x: 82,  y: 192 },
        { x: 278, y: 192 },
        { x: 118, y: 198 },
        { x: 242, y: 198 },
        { x: 152, y: 201 },
        { x: 208, y: 201 }
    ];

    let strandsHtml = '';
    if (someoneIsKnitting) {
        // Gentle Mochi & Fagiolino yarn strands
        strandsHtml += `
            <path d="M54,191 Q105,165 ${targetNeedle.x.toFixed(1)},${targetNeedle.y.toFixed(1)}"
                fill="none" stroke="#E86A58" stroke-width="1.6" stroke-dasharray="4 3" class="yarn-strand-live" />
            <path d="M305,191 Q255,165 ${targetNeedle.x.toFixed(1)},${targetNeedle.y.toFixed(1)}"
                fill="none" stroke="#65AD7B" stroke-width="1.6" stroke-dasharray="4 3" class="yarn-strand-live" />
        `;
    }

    let miniKnittersHtml = '';
    const visibleMembers = activeMembers.slice(0, seatSlots.length);
    visibleMembers.forEach((m, idx) => {
        const seat = seatSlots[idx];
        const yarn = m.yarnColor || '#E86A58';
        const shortName = (m.name || 'Friend').slice(0, 8);
        const isMe = m.id === state.memberId;

        strandsHtml += `
            <path d="M${seat.x + 11},${seat.y + 3} Q${(seat.x + targetNeedle.x) / 2},${Math.min(seat.y, targetNeedle.y) - 10} ${targetNeedle.x.toFixed(1)},${targetNeedle.y.toFixed(1)}"
                fill="none" stroke="${yarn}" stroke-width="1.7" class="yarn-strand-live" />
        `;

        miniKnittersHtml += `
            <g transform="translate(${seat.x}, ${seat.y})">
                <g class="mini-knitter-bob" style="animation-delay:${idx * 0.35}s">
                    <!-- Cushion & Yarn Ball -->
                    <ellipse cx="0" cy="4" rx="13" ry="8" fill="${isMe ? '#F3BA4A' : '#FFFDF9'}" stroke="#3B2820" stroke-width="1.7" />
                    <circle cx="12" cy="5" r="4.2" fill="${yarn}" stroke="#3B2820" stroke-width="1.3" />
                    <!-- Tiny Knitting Needles -->
                    <line x1="-10" y1="6" x2="7" y2="-3" stroke="#C68B59" stroke-width="1.6" stroke-linecap="round" />
                    <line x1="10" y1="6" x2="-7" y2="-3" stroke="#C68B59" stroke-width="1.6" stroke-linecap="round" />
                    <!-- Mascot Emoji -->
                    <text x="0" y="3" text-anchor="middle" font-size="13">${escapeHtml(m.avatar || '🐱')}</text>
                    <!-- Tiny Name Pill -->
                    <rect x="-17" y="10" width="34" height="10.5" rx="5" fill="${isMe ? '#3B2820' : '#FFFDF9'}" stroke="#3B2820" stroke-width="1" />
                    <text x="0" y="17.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-size="6.8" font-weight="bold"
                        fill="${isMe ? '#FFFDF9' : '#3B2820'}">${escapeHtml(shortName)}</text>
                </g>
            </g>
        `;
    });

    if (activeMembers.length > seatSlots.length) {
        const extra = activeMembers.length - seatSlots.length;
        miniKnittersHtml += `
            <g transform="translate(180, 206)">
                <rect x="-18" y="-7" width="36" height="13" rx="6.5" fill="#65AD7B" stroke="#3B2820" stroke-width="1.4" />
                <text x="0" y="2" text-anchor="middle" font-family="Fredoka, sans-serif" font-size="7.5" font-weight="bold" fill="#FFFDF9">+${extra} here</text>
            </g>
        `;
    }

    if (strandsLayer) strandsLayer.innerHTML = strandsHtml;
    if (artisansLayer) artisansLayer.innerHTML = renderMochiAndFagiolinoSvg(someoneIsKnitting) + miniKnittersHtml;

    renderPatchInspector();
}

function renderFullInfiniteTower() {
    const patches = currentRoomData?.ziggurat?.patches || [];
    const totalCount = patches.length;
    const stageCount = Math.max(1, Math.floor(totalCount / 15) + 1);
    const stageHeight = 165;
    const topPadding = 46;
    const bottomPadding = 34;
    const svgHeight = topPadding + stageCount * stageHeight + bottomPadding;

    const skyTheme = getSkyThemeForCount(totalCount);
    const container = document.getElementById('full-tower-container');
    const themeBadge = document.getElementById('full-tower-theme-badge');
    if (container) {
        container.className = `${skyTheme.cssClass} border-2 border-cocoa rounded-2xl p-2 max-h-[56dvh] overflow-y-auto`;
    }
    if (themeBadge) {
        themeBadge.textContent = skyTheme.label;
    }

    const svg = document.getElementById('full-tower-svg');
    const defsEl = document.getElementById('full-tower-defs');
    const skyLayer = document.getElementById('full-tower-sky-layer');
    const blocksLayer = document.getElementById('full-tower-blocks-layer');

    if (svg) svg.setAttribute('viewBox', `0 0 360 ${svgHeight}`);
    if (defsEl && !defsEl.dataset.ready) {
        defsEl.innerHTML = buildStitchPatternDefs('full');
        defsEl.dataset.ready = '1';
    }
    if (skyLayer) {
        skyLayer.innerHTML = buildSkyDecorLayer(skyTheme.id, 360, 0, svgHeight);
    }

    const selfFraction = state.checkedIn
        ? Math.max(0.08, Math.min(0.98, (state.passiveWeaveSeconds || 0) / PASSIVE_PATCH_SECONDS))
        : 0;

    let html = '';
    // Base rug at bottom
    const baseRugY = svgHeight - 20;
    html += `<ellipse cx="180" cy="${baseRugY}" rx="146" ry="11" fill="#F6EAD7" stroke="#3B2820" stroke-width="2" />`;

    for (let s = 0; s < stageCount; s++) {
        const stageBottomY = svgHeight - bottomPadding - s * stageHeight;
        // Stage platform divider sitting cleanly beneath Stage s's Row 0
        if (s > 0) {
            html += `
                <rect x="64" y="${stageBottomY + 3}" width="232" height="6" rx="3" fill="#FFFDF9" stroke="#3B2820" stroke-width="1.6" />
                <text x="180" y="${stageBottomY + 19}" text-anchor="middle" font-family="Fredoka, sans-serif" font-size="8" font-weight="bold" fill="#7D6357">STAGE ${s + 1}</text>
            `;
        }

        STAGE_PATCH_COORDS.forEach((baseCoord, slotIdx) => {
            const globalIdx = s * 15 + slotIdx;
            // Offset y relative to baseCoord's bottom (186 in template)
            const yOffset = stageBottomY - 186;
            const coords = {
                ...baseCoord,
                y: baseCoord.y + yOffset
            };

            if (globalIdx < totalCount) {
                html += renderBuiltPatchSvg(coords, patches[globalIdx], globalIdx, 'full');
            } else if (globalIdx === totalCount) {
                html += renderTargetPatchSvg(coords, globalIdx, selfFraction, 'full').svg;
            } else {
                const numLabel = String(globalIdx + 1).padStart(2, '0');
                html += `
                    <g opacity="0.42">
                        <rect x="${coords.x}" y="${coords.y}" width="${coords.w}" height="${coords.h}" rx="6"
                            fill="#F6EAD7" stroke="#3B2820" stroke-width="1.2" stroke-dasharray="2.5 2.5" />
                        <text x="${coords.x + coords.w / 2}" y="${coords.y + coords.h / 2 + 3.5}" text-anchor="middle"
                            font-family="Fredoka, sans-serif" font-size="8" font-weight="600" fill="#7D6357">${numLabel}</text>
                    </g>
                `;
            }
        });
    }

    if (blocksLayer) blocksLayer.innerHTML = html;

    // Update milestone badges
    SKY_THEMES.forEach(t => {
        const el = document.getElementById(`milestone-${t.id}`);
        if (!el) return;
        const unlocked = totalCount >= t.minPatches;
        el.className = unlocked
            ? 'p-2 rounded-xl border-2 border-cocoa bg-honey/35 text-[10px] font-bold shadow-plush-sm'
            : 'p-2 rounded-xl border border-cocoa/30 bg-cream text-[10px] font-bold opacity-55';
    });

    // Monument stats
    const totalRows = Math.ceil(totalCount / 3);
    const sharedPatchesEl = document.getElementById('stat-shared-patches');
    const sharedRowsEl = document.getElementById('stat-shared-rows');
    const personalPatchesEl = document.getElementById('stat-personal-patches');
    const personalTimeEl = document.getElementById('stat-personal-studytime');
    if (sharedPatchesEl) sharedPatchesEl.textContent = String(totalCount);
    if (sharedRowsEl) sharedRowsEl.textContent = String(totalRows);
    if (personalPatchesEl) personalPatchesEl.textContent = String(state.personalPatchesContributed || 0);
    if (personalTimeEl) personalTimeEl.textContent = formatCalmMinutes(Math.floor((state.totalPresentSeconds || 0) / 60));

    renderPatchInspector();
}

function scrollTowerToTopLatest() {
    const container = document.getElementById('full-tower-container');
    if (container) container.scrollTop = 0;
}

window.inspectPatch = function(globalIdx) {
    selectedPatchIndex = (selectedPatchIndex === globalIdx) ? null : globalIdx;
    renderMultiplayerPreviewLoom();
    if (activeTab === 'loom') renderFullInfiniteTower();
};

window.clearSelectedPatch = function() {
    selectedPatchIndex = null;
    renderPatchInspector();
    renderMultiplayerPreviewLoom();
    if (activeTab === 'loom') renderFullInfiniteTower();
};

function renderPatchInspector() {
    const patches = currentRoomData?.ziggurat?.patches || [];
    const patch = (selectedPatchIndex !== null && patches[selectedPatchIndex]) ? patches[selectedPatchIndex] : null;

    ['preview', 'full'].forEach(prefix => {
        const box = document.getElementById(`${prefix}-patch-inspector`);
        if (!box) return;
        if (!patch) {
            box.classList.add('hidden');
            return;
        }
        box.classList.remove('hidden');
        const avEl = document.getElementById(`${prefix}-inspector-avatar`);
        const titleEl = document.getElementById(`${prefix}-inspector-title`);
        const metaEl = document.getElementById(`${prefix}-inspector-meta`);

        if (avEl) avEl.textContent = patch.avatar || '🐱';
        if (titleEl) {
            const notePart = patch.note ? ` • "${patch.note}"` : '';
            titleEl.textContent = `Patch #${String(selectedPatchIndex + 1).padStart(2, '0')} by ${patch.knittedBy || 'Friend'}${notePart}`;
        }
        if (metaEl) {
            const whenStr = patch.createdAt ? formatRelativeTime(patch.createdAt) : 'Earlier';
            metaEl.textContent = `Knitted ${whenStr} at the studyplace`;
        }
    });
}

// ============================================================================
// 8. RENDERING: HEADER, CHECK-IN, ROSTER, STYLE STUDIO
// ============================================================================
function renderAll() {
    renderSoundIcon();
    renderHeader();
    renderCheckInHeroAndPresence();
    renderMoodChips();
    renderMultiplayerPreviewLoom();
    renderPassiveProgressBar();
    if (activeTab === 'loom') {
        renderFullInfiniteTower();
    }
    renderStylePickers();
    renderTimerUI(false);
    renderTasksList();
    updateFloatingPomoPill();
}

function renderSoundIcon() {
    const icon = document.getElementById('sound-icon');
    if (!icon) return;
    icon.className = state.soundEnabled
        ? 'fa-solid fa-volume-high text-cocoa'
        : 'fa-solid fa-volume-xmark text-cocoaMuted';
}

function renderHeader() {
    const activeMembers = getActiveCheckedInMembers();
    const roomTitleEl = document.getElementById('header-room-name');
    const hereCountEl = document.getElementById('header-here-count');
    const mHereBadge = document.getElementById('mnav-here-badge');
    const mPatchesBadge = document.getElementById('mnav-patches-badge');

    if (roomTitleEl) roomTitleEl.textContent = currentRoomData?.title || 'Main Studyplace';
    if (hereCountEl) hereCountEl.textContent = `${activeMembers.length} here`;
    if (mHereBadge) mHereBadge.textContent = String(activeMembers.length);
    if (mPatchesBadge) mPatchesBadge.textContent = String(currentRoomData?.ziggurat?.patches?.length || 0);
}

function renderCheckInHeroAndPresence() {
    const stateOut = document.getElementById('checkin-state-out');
    const stateIn = document.getElementById('checkin-state-in');
    const staleBanner = document.getElementById('stale-self-banner');

    if (stateOut && stateIn) {
        stateOut.classList.toggle('hidden', Boolean(state.checkedIn));
        stateIn.classList.toggle('hidden', !state.checkedIn);
    }

    const outAvatar = document.getElementById('out-avatar-preview');
    const outName = document.getElementById('out-name-preview');
    const inAvatar = document.getElementById('in-avatar-preview');
    const inName = document.getElementById('in-name-preview');
    const inDuration = document.getElementById('in-duration-label');
    const noteInput = document.getElementById('status-note-input');

    if (outAvatar) outAvatar.textContent = state.avatar || '🐱';
    if (outName) outName.textContent = state.memberName || 'Welcome, Friend';
    if (inAvatar) inAvatar.textContent = state.avatar || '🐱';
    if (inName) inName.textContent = state.memberName || 'Friend';

    if (state.checkedIn && state.checkedInAt) {
        const minsHere = Math.max(0, Math.floor((Date.now() - state.checkedInAt) / 60000));
        if (inDuration) inDuration.textContent = `HERE • ${formatCalmMinutes(minsHere)}`;

        const elapsedMs = Date.now() - state.checkedInAt;
        if (staleBanner) {
            const showStale = !staleSelfDismissed && elapsedMs > STALE_SELF_BANNER_MS;
            staleBanner.classList.toggle('hidden', !showStale);
            const hrsEl = document.getElementById('stale-self-hours');
            if (hrsEl) hrsEl.textContent = `${Math.floor(elapsedMs / 3600000)} hours`;
        }
    } else if (staleBanner) {
        staleBanner.classList.add('hidden');
    }

    if (noteInput && document.activeElement !== noteInput) {
        noteInput.value = state.statusNote || '';
    }

    // Render Who's Here Now & Recently Checked Out
    const activeMembers = getActiveCheckedInMembers();
    const rosterBadge = document.getElementById('roster-here-badge');
    const hereList = document.getElementById('here-now-list');
    if (rosterBadge) rosterBadge.textContent = String(activeMembers.length);

    if (hereList) {
        if (activeMembers.length === 0) {
            hereList.innerHTML = `
                <div class="text-center py-5 px-3 rounded-2xl bg-cream border-2 border-dashed border-cocoa/25">
                    <div class="text-2xl mb-1">🫖</div>
                    <p class="text-xs font-semibold text-cocoaMuted">Nobody is checked in right now.</p>
                    <p class="text-[11px] text-cocoaMuted mt-0.5">Tap <strong>Check In</strong> above when you arrive!</p>
                </div>
            `;
        } else {
            const now = Date.now();
            hereList.innerHTML = activeMembers.map(m => {
                const isMe = m.id === state.memberId;
                const minsHere = Math.max(0, Math.floor((now - (m.checkedInAt || now)) / 60000));
                const lastActive = m.updatedAt || m.checkedInAt || now;
                const isStale = !isMe && (now - lastActive) > STALE_MEMBER_MS;
                const moodObj = MOOD_CHIPS.find(c => c.id === m.mood) || MOOD_CHIPS[0];
                const yarnColor = m.yarnColor || '#E86A58';

                return `
                    <div class="p-3 rounded-2xl border-2 ${isMe ? 'bg-matcha-100/50 border-cocoa shadow-plush-sm' : 'bg-cream border-cocoa/35'} flex items-center justify-between gap-2.5">
                        <div class="flex items-center gap-2.5 min-w-0 flex-1">
                            <div class="relative w-10 h-10 rounded-xl bg-cloud border-2 border-cocoa flex items-center justify-center text-xl shrink-0">
                                <span>${escapeHtml(m.avatar || '🐱')}</span>
                                <span class="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-cocoa" style="background-color:${escapeHtml(yarnColor)}"></span>
                            </div>
                            <div class="min-w-0 flex-1">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="font-bold text-xs sm:text-sm text-cocoa truncate">${escapeHtml(m.name || 'Friend')}</span>
                                    ${isMe ? '<span class="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-cocoa text-cloud">YOU</span>' : ''}
                                    <span class="text-[10px] font-semibold px-2 py-0.2 rounded-full bg-cloud border border-cocoa/30 text-cocoa">
                                        ${moodObj.emoji} ${moodObj.label}
                                    </span>
                                    ${isStale ? '<span class="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-honey/60 border border-cocoa text-cocoa">Likely left</span>' : ''}
                                </div>
                                <div class="text-[11px] text-cocoaMuted truncate mt-0.5">
                                    ${m.statusNote ? `"${escapeHtml(m.statusNote)}" • ` : ''}Here ${formatCalmMinutes(minsHere)}
                                </div>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            ${isStale ? `
                                <button type="button" onclick="checkOutStaleMember('${escapeJsString(m.id)}')"
                                    class="btn-plush px-2.5 py-1.5 rounded-xl bg-cloud text-cocoa text-[10px] font-bold">
                                    Check out
                                </button>
                            ` : `
                                <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-cloud border border-cocoa/30 text-cocoaMuted">
                                    ${m.patchesContributed || 0} 🧶
                                </span>
                            `}
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    // Recently Checked Out
    const recentOutSection = document.getElementById('recently-out-section');
    const recentOutLabel = document.getElementById('recently-out-toggle-label');
    const recentOutList = document.getElementById('recently-out-list');
    const membersObj = currentRoomData?.members || {};
    const recentlyOut = Object.values(membersObj)
        .filter(m => m && m.checkedIn === false && m.checkedOutAt && (Date.now() - m.checkedOutAt) < 24 * 3600 * 1000)
        .sort((a, b) => (b.checkedOutAt || 0) - (a.checkedOutAt || 0))
        .slice(0, 10);

    if (recentOutSection && recentOutLabel && recentOutList) {
        if (recentlyOut.length === 0) {
            recentOutSection.classList.add('hidden');
        } else {
            recentOutSection.classList.remove('hidden');
            recentOutLabel.textContent = `Recently checked out (${recentlyOut.length})`;
            recentOutList.innerHTML = recentlyOut.map(m => `
                <div class="px-3 py-2 rounded-xl bg-cream/70 border border-cocoa/20 flex items-center justify-between gap-2 text-xs text-cocoaMuted">
                    <div class="flex items-center gap-2 min-w-0">
                        <span>${escapeHtml(m.avatar || '🐱')}</span>
                        <span class="font-semibold text-cocoa truncate">${escapeHtml(m.name || 'Friend')}</span>
                    </div>
                    <span class="text-[10px] shrink-0">Left ${formatRelativeTime(m.checkedOutAt)}</span>
                </div>
            `).join('');
        }
    }
}

function renderMoodChips() {
    const bar = document.getElementById('mood-chips-bar');
    if (!bar) return;
    bar.innerHTML = MOOD_CHIPS.map(chip => {
        const active = state.mood === chip.id;
        return `
            <button type="button" onclick="selectMoodChip('${chip.id}')"
                class="shrink-0 min-h-[34px] px-2.5 py-1 rounded-xl border-2 text-[11px] font-bold transition flex items-center gap-1 ${
                    active
                        ? 'bg-honey/60 border-cocoa text-cocoa shadow-plush-sm'
                        : 'bg-cream border-cocoa/25 text-cocoaMuted hover:border-cocoa'
                }">
                <span>${chip.emoji}</span>
                <span>${chip.label}</span>
            </button>
        `;
    }).join('');
}

function renderPassiveProgressBar() {
    const labelEl = document.getElementById('passive-weave-label');
    const pctEl = document.getElementById('passive-weave-pct');
    const barEl = document.getElementById('passive-weave-bar');
    if (!labelEl || !pctEl || !barEl) return;

    if (!state.checkedIn) {
        labelEl.textContent = 'Check in to weave patches passively';
        pctEl.textContent = 'AWAY';
        barEl.style.width = '0%';
        return;
    }

    const sec = state.passiveWeaveSeconds || 0;
    const pct = Math.min(100, Math.round((sec / PASSIVE_PATCH_SECONDS) * 100));
    const minsLeft = Math.max(1, Math.ceil((PASSIVE_PATCH_SECONDS - sec) / 60));
    labelEl.textContent = `Weaving next shared patch • ~${minsLeft}m left`;
    pctEl.textContent = `${pct}%`;
    barEl.style.width = `${pct}%`;
}

function renderStylePickers() {
    // Avatar pickers (Studio + Onboarding Sheet)
    ['studio-avatar-picker', 'sheet-avatar-picker'].forEach(elId => {
        const container = document.getElementById(elId);
        if (!container) return;
        container.innerHTML = MASCOT_AVATARS.map(av => {
            const active = state.avatar === av;
            return `
                <button type="button" onclick="selectAvatar('${av}')"
                    class="min-h-[44px] rounded-2xl border-2 text-xl flex items-center justify-center transition ${
                        active ? 'bg-honey/55 border-cocoa shadow-plush-sm scale-105' : 'bg-cream border-cocoa/30 hover:border-cocoa'
                    }">
                    ${av}
                </button>
            `;
        }).join('');
    });

    // Yarn color pickers
    ['studio-yarn-picker', 'sheet-yarn-picker'].forEach(elId => {
        const container = document.getElementById(elId);
        if (!container) return;
        container.innerHTML = YARN_PALETTE.map(y => {
            const active = state.yarnColor === y.hex;
            return `
                <button type="button" onclick="selectYarnColor('${y.hex}')" title="${y.name}" aria-label="${y.name}"
                    class="min-h-[42px] rounded-2xl border-2 flex items-center justify-center transition ${
                        active ? 'border-cocoa shadow-plush-sm scale-105 bg-biscuit' : 'border-cocoa/30 bg-cream'
                    }">
                    <span class="w-6 h-6 rounded-full border-2 border-cocoa" style="background-color:${y.hex}"></span>
                </button>
            `;
        }).join('');
    });

    // Stitch pattern picker (Studio tab)
    const stitchContainer = document.getElementById('studio-stitch-picker');
    if (stitchContainer) {
        stitchContainer.innerHTML = STITCH_PATTERNS.map(p => {
            const active = state.stitchPattern === p.id;
            return `
                <button type="button" onclick="selectStitchPattern('${p.id}')"
                    class="min-h-[50px] p-2.5 rounded-2xl border-2 text-left transition ${
                        active ? 'bg-honey/45 border-cocoa shadow-plush-sm' : 'bg-cream border-cocoa/30 hover:border-cocoa'
                    }">
                    <div class="text-xs font-bold text-cocoa">${p.label}</div>
                    <div class="text-[10px] text-cocoaMuted leading-tight">${p.desc}</div>
                </button>
            `;
        }).join('');
    }
}

// ============================================================================
// 9. SECONDARY INDEPENDENT POMODORO ENGINE & STRICT FOCUS
// ============================================================================
function isTouchMobileDevice() {
    const coarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
    const ipadDesktopMode = (navigator.maxTouchPoints || 0) > 1 && window.innerWidth <= 1024;
    return Boolean(coarsePointer || mobileUa || ipadDesktopMode);
}

async function requestScreenWakeLock() {
    if (!('wakeLock' in navigator) || wakeLockSentinel) return;
    try {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
    } catch (err) {}
}

function releaseScreenWakeLock() {
    if (!wakeLockSentinel) return;
    try { wakeLockSentinel.release().catch(() => {}); } catch (err) {}
    wakeLockSentinel = null;
}

function syncRunningTimerWithClock() {
    if (!isRunning || !endTimestamp) return;
    remainingSeconds = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
    renderTimerUI(true);
    updateFloatingPomoPill();
    if (remainingSeconds <= 0) {
        completeCurrentPhase();
    }
}

function clearMobileLeaveTimers() {
    if (visibleBlurTimer) {
        clearTimeout(visibleBlurTimer);
        visibleBlurTimer = null;
    }
}

function setupStrictFocusGuard() {
    window.addEventListener('touchstart', (e) => {
        const now = Date.now();
        lastScreenTouchTime = now;
        if (e.touches && e.touches.length > 0) {
            const touch = e.touches[0];
            const vh = window.innerHeight || document.documentElement.clientHeight || 800;
            if (touch.clientY <= 48 || touch.clientY >= vh - 60) {
                lastEdgeSwipeTime = now;
            }
        }
    }, { passive: true, capture: true });

    window.addEventListener('blur', () => {
        if (ignoreNextScreenLeave) {
            ignoreNextScreenLeave = false;
            return;
        }
        const activeTag = document.activeElement ? document.activeElement.tagName.toUpperCase() : '';
        if (activeTag === 'SELECT') return;

        if (!isTouchMobileDevice()) {
            handleFocusBrokenByLeavingScreen();
            return;
        }
        if (!state.strictFocus || !isRunning || currentMode !== 'focus') return;

        if (!document.hidden) {
            visibleBlurTimestamp = Date.now();
            clearMobileLeaveTimers();
            visibleBlurTimer = setTimeout(() => {
                visibleBlurTimer = null;
                if (!document.hidden && visibleBlurTimestamp > 0) {
                    visibleBlurTimestamp = 0;
                    handleFocusBrokenByLeavingScreen();
                }
            }, 140);
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            if (!isTouchMobileDevice()) {
                handleFocusBrokenByLeavingScreen();
                return;
            }
            if (!state.strictFocus || !isRunning || currentMode !== 'focus') return;

            clearMobileLeaveTimers();
            const now = Date.now();
            const hadVisibleBlurBeforeHide = visibleBlurTimestamp > 0 && (now - visibleBlurTimestamp) < 2000;
            const hadRecentEdgeGesture = (now - lastEdgeSwipeTime) < 1500;
            const hadRecentScreenTouch = (now - lastScreenTouchTime) < 900;
            visibleBlurTimestamp = 0;

            if (hadVisibleBlurBeforeHide || hadRecentEdgeGesture || hadRecentScreenTouch) {
                handleFocusBrokenByLeavingScreen();
            }
        } else {
            clearMobileLeaveTimers();
            visibleBlurTimestamp = 0;
            syncRunningTimerWithClock();
            if (isRunning && currentMode === 'focus') requestScreenWakeLock();
        }
    });

    window.addEventListener('focus', () => {
        clearMobileLeaveTimers();
        visibleBlurTimestamp = 0;
        syncRunningTimerWithClock();
    });
}

function handleFocusBrokenByLeavingScreen() {
    if (!state.strictFocus || !isRunning || currentMode !== 'focus') return;

    isRunning = false;
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
    endTimestamp = null;
    releaseScreenWakeLock();

    state.pomoStats.failedBlocks = (state.pomoStats.failedBlocks || 0) + 1;
    lastLostStreakCount = state.pomoStats.currentStreak || 0;
    state.pomoStats.currentStreak = 0;
    lastBlockWasLost = true;

    totalModeSeconds = (state.durations.focus || 25) * 60;
    remainingSeconds = totalModeSeconds;

    persistLocalState();
    playYarnSnapSound();

    const clockCard = document.getElementById('clock-face-container');
    if (clockCard) {
        clockCard.classList.remove('streak-broken-shake');
        clockCard.getBoundingClientRect();
        clockCard.classList.add('streak-broken-shake');
    }

    renderTimerUI(false);
    updateFloatingPomoPill();
}

function startTimer() {
    if (isRunning) return;
    if (remainingSeconds <= 0) remainingSeconds = totalModeSeconds;

    if (currentMode === 'focus') {
        lastBlockWasLost = false;
        requestScreenWakeLock();
    }

    isRunning = true;
    endTimestamp = Date.now() + remainingSeconds * 1000;
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(syncRunningTimerWithClock, 250);

    renderTimerUI(false);
    updateFloatingPomoPill();
}

function pauseTimer() {
    isRunning = false;
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
    endTimestamp = null;
    releaseScreenWakeLock();

    renderTimerUI(false);
    updateFloatingPomoPill();
}

window.toggleTimer = function() {
    if (isRunning) pauseTimer();
    else startTimer();
};

window.resetCurrentTimer = function() {
    pauseTimer();
    totalModeSeconds = (state.durations[currentMode] || 25) * 60;
    remainingSeconds = totalModeSeconds;
    renderTimerUI(false);
    updateFloatingPomoPill();
};

window.switchTimerMode = function(mode) {
    if (!['focus', 'short', 'long'].includes(mode)) return;
    if (isRunning) pauseTimer();
    currentMode = mode;
    totalModeSeconds = (state.durations[mode] || 25) * 60;
    remainingSeconds = totalModeSeconds;
    renderTimerUI(false);
    updateFloatingPomoPill();
};

window.adjustMinutes = function(deltaMin) {
    if (isRunning) {
        showToast("Pause the timer before adjusting minutes", "warning");
        return;
    }
    const currentMins = Math.round(remainingSeconds / 60);
    const nextMins = Math.max(1, Math.min(120, currentMins + deltaMin));
    totalModeSeconds = nextMins * 60;
    remainingSeconds = totalModeSeconds;
    renderTimerUI(false);
};

function completeCurrentPhase() {
    isRunning = false;
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
    endTimestamp = null;
    releaseScreenWakeLock();

    playCozyCompletionChime();

    if (currentMode === 'focus') {
        state.pomoStats.completedBlocks = (state.pomoStats.completedBlocks || 0) + 1;
        state.pomoStats.currentStreak = (state.pomoStats.currentStreak || 0) + 1;
        state.pomoStats.bestStreak = Math.max(state.pomoStats.bestStreak || 0, state.pomoStats.currentStreak);
        state.pomoStats.totalFocusMinutes = (state.pomoStats.totalFocusMinutes || 0) + Math.max(1, Math.round(totalModeSeconds / 60));
        lastBlockWasLost = false;

        if (state.activeTaskId) {
            const activeTask = state.tasks.find(t => t.id === state.activeTaskId);
            if (activeTask) activeTask.completedPomos = (activeTask.completedPomos || 0) + 1;
        }

        persistLocalState();

        currentMode = (state.pomoStats.completedBlocks % 4 === 0) ? 'long' : 'short';
        totalModeSeconds = (state.durations[currentMode] || 5) * 60;
        remainingSeconds = totalModeSeconds;

        renderTimerUI(false);
        renderTasksList();
        updateFloatingPomoPill();
        showToast("Focus session complete! Time for a short tea break 🍵", "success");

        if (state.autoAdvance) startTimer();
    } else {
        currentMode = 'focus';
        totalModeSeconds = (state.durations.focus || 25) * 60;
        remainingSeconds = totalModeSeconds;

        renderTimerUI(false);
        updateFloatingPomoPill();
        showToast("Break over! Ready for your next Focus block", "info");

        if (state.autoAdvance) startTimer();
    }
}

window.dismissBlockLostBanner = function() {
    lastBlockWasLost = false;
    renderTimerUI(false);
};

window.handleStrictFocusClick = function() {
    const canToggle = !isRunning && remainingSeconds === totalModeSeconds;
    if (!canToggle) {
        showToast("Reset the timer first to change Strict Focus", "warning");
        return;
    }
    if (state.strictFocus) {
        document.getElementById('disable-strict-sheet').classList.remove('hidden');
    } else {
        state.strictFocus = true;
        persistLocalState();
        renderTimerUI(false);
        showToast("Strict Focus enabled", "success");
    }
};

window.confirmDisableStrictFocus = function() {
    state.strictFocus = false;
    persistLocalState();
    window.closeSheet('disable-strict-sheet');
    renderTimerUI(false);
    showToast("Relaxed mode enabled — free tab switching", "info");
};

window.toggleAutoAdvance = function() {
    const cb = document.getElementById('auto-advance-checkbox');
    state.autoAdvance = Boolean(cb && cb.checked);
    persistLocalState();
};

window.openSettingsSheet = function() {
    document.getElementById('setting-focus-min').value = state.durations.focus || 25;
    document.getElementById('setting-short-min').value = state.durations.short || 5;
    document.getElementById('setting-long-min').value = state.durations.long || 15;
    document.getElementById('settings-sheet').classList.remove('hidden');
};

window.applyDurationPreset = function(focusMin, shortMin, longMin) {
    document.getElementById('setting-focus-min').value = focusMin;
    document.getElementById('setting-short-min').value = shortMin;
    document.getElementById('setting-long-min').value = longMin;
};

window.handleSaveSettings = function(e) {
    e.preventDefault();
    const f = Math.max(1, Math.min(120, parseInt(document.getElementById('setting-focus-min').value, 10) || 25));
    const s = Math.max(1, Math.min(60, parseInt(document.getElementById('setting-short-min').value, 10) || 5));
    const l = Math.max(1, Math.min(90, parseInt(document.getElementById('setting-long-min').value, 10) || 15));

    state.durations = { focus: f, short: s, long: l };
    persistLocalState();

    if (!isRunning) {
        totalModeSeconds = (state.durations[currentMode] || 25) * 60;
        remainingSeconds = totalModeSeconds;
    }

    window.closeSheet('settings-sheet');
    renderTimerUI(false);
    showToast(`Durations updated (${f}/${s}/${l} min)`, "success");
};

window.openResetStatsSheet = function() {
    document.getElementById('reset-stats-sheet').classList.remove('hidden');
};

window.executeResetStats = function() {
    window.closeSheet('reset-stats-sheet');
    state.pomoStats = {
        completedBlocks: 0,
        failedBlocks: 0,
        currentStreak: 0,
        bestStreak: 0,
        totalFocusMinutes: 0
    };
    lastBlockWasLost = false;
    persistLocalState();
    renderTimerUI(false);
    showToast("Personal focus stats reset", "info");
};

function renderTimerUI(isTickUpdate = false) {
    const modeMap = {
        focus: { btn: document.getElementById('mode-btn-focus'), activeBg: 'bg-berry text-cloud' },
        short: { btn: document.getElementById('mode-btn-short'), activeBg: 'bg-matcha-700 text-cloud' },
        long:  { btn: document.getElementById('mode-btn-long'),  activeBg: 'bg-lavender text-cloud' }
    };

    if (!isTickUpdate) {
        Object.keys(modeMap).forEach(m => {
            const { btn, activeBg } = modeMap[m];
            if (!btn) return;
            btn.className = m === currentMode
                ? `min-h-[40px] py-2 px-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 border-2 border-cocoa shadow-plush-sm ${activeBg}`
                : 'min-h-[40px] py-2 px-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 text-cocoa hover:bg-cloud/70';
        });
    }

    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    const displayEl = document.getElementById('timer-display');
    if (displayEl) displayEl.textContent = timeStr;

    document.title = isRunning
        ? `${timeStr} // ZIGURATTAMI`
        : 'ZIGURATTAMI // Cozy Studyplace & Knitting Loom';

    const ratio = totalModeSeconds > 0
        ? Math.max(0, Math.min(1, (totalModeSeconds - remainingSeconds) / totalModeSeconds))
        : 0;
    const progressBar = document.getElementById('timer-progress-bar');
    if (progressBar) {
        progressBar.style.width = `${(ratio * 100).toFixed(1)}%`;
        progressBar.className = `h-full rounded-full transition-all duration-300 ${
            currentMode === 'focus' ? 'bg-berry' : currentMode === 'short' ? 'bg-matcha-500' : 'bg-lavender'
        }`;
    }

    if (isTickUpdate) return;

    const statusTag = document.getElementById('clock-status-tag');
    const presetTag = document.getElementById('clock-preset-tag');
    const streakPill = document.getElementById('pomo-streak-pill');
    if (statusTag) {
        statusTag.textContent = isRunning
            ? (currentMode === 'focus' ? '🧶 FOCUSING...' : '🍵 TAKING A BREAK...')
            : (lastBlockWasLost ? '😿 INTERRUPTED' : '🐾 READY');
    }
    if (presetTag) presetTag.textContent = `${state.durations[currentMode] || 25}:00 ${currentMode.toUpperCase()}`;
    if (streakPill) streakPill.textContent = `STREAK: ${state.pomoStats.currentStreak || 0}`;

    const lostBanner = document.getElementById('block-lost-banner');
    if (lostBanner) {
        lostBanner.classList.toggle('hidden', !lastBlockWasLost);
        const lostBadge = document.getElementById('streak-lost-delta-badge');
        const lostDetail = document.getElementById('streak-lost-detail-text');
        if (lostBadge) {
            lostBadge.textContent = lastLostStreakCount > 0 ? `STREAK ${lastLostStreakCount} → 0` : 'STREAK RESET TO 0';
        }
        if (lostDetail) {
            lostDetail.textContent = lastLostStreakCount > 0
                ? `You left the screen while Strict Focus was on. Your ${lastLostStreakCount}-session streak reset to 0.`
                : `You left the screen while Strict Focus was on.`;
        }
    }

    const activeTask = state.tasks.find(t => t.id === state.activeTaskId);
    const activeTitleEl = document.getElementById('active-task-title-text');
    const activeBadgeEl = document.getElementById('active-task-pomo-badge');
    if (activeTitleEl && activeBadgeEl) {
        if (activeTask) {
            activeTitleEl.textContent = activeTask.title;
            activeBadgeEl.textContent = `${activeTask.completedPomos || 0}/${activeTask.estPomos} done`;
        } else {
            activeTitleEl.textContent = 'Personal Study Session';
            activeBadgeEl.textContent = `${state.pomoStats.completedBlocks || 0} total`;
        }
    }

    const startBtn = document.getElementById('start-pause-btn');
    const startIcon = document.getElementById('start-pause-icon');
    const startLabel = document.getElementById('start-pause-label');
    if (startBtn && startIcon && startLabel) {
        if (isRunning) {
            startBtn.className = 'col-span-9 btn-plush min-h-[52px] py-3 px-4 rounded-2xl bg-cocoa text-cloud text-base font-bold tracking-wide flex items-center justify-center gap-2';
            startIcon.className = 'fa-solid fa-pause';
            startLabel.textContent = 'Pause';
        } else {
            const btnColor = currentMode === 'focus' ? 'bg-berry' : currentMode === 'short' ? 'bg-matcha-700' : 'bg-lavender';
            startBtn.className = `col-span-9 btn-plush min-h-[52px] py-3 px-4 rounded-2xl ${btnColor} text-cloud text-base font-bold tracking-wide flex items-center justify-center gap-2`;
            startIcon.className = 'fa-solid fa-play';
            startLabel.textContent = currentMode === 'focus' ? 'Start Focus' : 'Start Break';
        }
    }

    const canToggleStrict = !isRunning && remainingSeconds === totalModeSeconds;
    const strictBtn = document.getElementById('strict-focus-toggle-btn');
    const strictIcon = document.getElementById('strict-focus-icon');
    const strictLabel = document.getElementById('strict-focus-label');
    if (strictBtn && strictIcon && strictLabel) {
        const onMobile = isTouchMobileDevice();
        strictBtn.disabled = !canToggleStrict;
        if (state.strictFocus) {
            strictBtn.className = 'btn-plush min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-cloud text-cocoa font-bold transition truncate';
            strictIcon.className = onMobile ? 'fa-solid fa-mobile-screen text-berry shrink-0' : 'fa-solid fa-eye text-berry shrink-0';
            strictLabel.textContent = onMobile ? 'STRICT: LOCK OK' : 'STRICT FOCUS: ON';
        } else {
            strictBtn.className = 'btn-plush min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-honey/50 text-cocoa font-bold transition truncate';
            strictIcon.className = 'fa-solid fa-mug-hot text-matcha-700 shrink-0';
            strictLabel.textContent = 'RELAXED: FREE TAB';
        }
    }

    const autoCb = document.getElementById('auto-advance-checkbox');
    if (autoCb) autoCb.checked = Boolean(state.autoAdvance);

    const pBlocks = document.getElementById('pomo-stat-blocks');
    const pBest = document.getElementById('pomo-stat-best');
    const pMins = document.getElementById('pomo-stat-mins');
    if (pBlocks) pBlocks.textContent = String(state.pomoStats.completedBlocks || 0);
    if (pBest) pBest.textContent = String(state.pomoStats.bestStreak || 0);
    if (pMins) pMins.textContent = formatCalmMinutes(state.pomoStats.totalFocusMinutes || 0);
}

function updateFloatingPomoPill() {
    const pill = document.getElementById('floating-pomo-pill');
    const timeEl = document.getElementById('mini-pomo-time');
    const iconEl = document.getElementById('mini-pomo-icon');
    const toggleIcon = document.getElementById('mini-pomo-toggle-icon');
    const mFocusDot = document.getElementById('mnav-focus-dot');
    const dFocusDot = document.getElementById('dnav-focus-dot');

    if (mFocusDot) mFocusDot.classList.toggle('hidden', !isRunning);
    if (dFocusDot) dFocusDot.classList.toggle('hidden', !isRunning);

    if (!pill) return;
    const showPill = isRunning && activeTab !== 'focus';
    pill.classList.toggle('hidden', !showPill);

    if (showPill) {
        const mins = Math.floor(remainingSeconds / 60);
        const secs = remainingSeconds % 60;
        if (timeEl) timeEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        if (iconEl) iconEl.textContent = currentMode === 'focus' ? '🧶' : currentMode === 'short' ? '🍵' : '💤';
        if (toggleIcon) toggleIcon.className = isRunning ? 'fa-solid fa-pause' : 'fa-solid fa-play';
    }
}

// ============================================================================
// 10. STUDY PATTERNS (TASKS)
// ============================================================================
window.handleAddTask = function(e) {
    e.preventDefault();
    const input = document.getElementById('new-task-input');
    const estSelect = document.getElementById('new-task-est');
    const title = input.value.trim();
    const estPomos = parseInt(estSelect.value, 10) || 2;
    if (!title) return;

    const newTask = {
        id: 'tsk_' + Math.random().toString(36).substring(2, 9),
        title,
        estPomos,
        completedPomos: 0,
        done: false
    };

    state.tasks.unshift(newTask);
    if (!state.activeTaskId) state.activeTaskId = newTask.id;

    input.value = '';
    persistLocalState();
    renderTasksList();
    renderTimerUI(false);
};

window.selectActiveTask = function(taskId) {
    state.activeTaskId = (state.activeTaskId === taskId) ? null : taskId;
    persistLocalState();
    renderTasksList();
    renderTimerUI(false);
};

window.toggleTaskDone = function(taskId, domEvent) {
    if (domEvent) domEvent.stopPropagation();
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;
    task.done = !task.done;
    persistLocalState();
    renderTasksList();
};

window.promptRemoveTask = function(taskId, domEvent) {
    if (domEvent) domEvent.stopPropagation();
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;
    pendingRemoveTaskId = taskId;
    document.getElementById('remove-task-banner-name').textContent = `"${task.title}"`;
    document.getElementById('remove-task-banner').classList.remove('hidden');
};

window.cancelRemoveTask = function() {
    pendingRemoveTaskId = null;
    document.getElementById('remove-task-banner').classList.add('hidden');
};

window.confirmRemoveTask = function() {
    const taskId = pendingRemoveTaskId;
    window.cancelRemoveTask();
    if (!taskId) return;

    state.tasks = state.tasks.filter(t => t.id !== taskId);
    if (state.activeTaskId === taskId) state.activeTaskId = state.tasks[0]?.id || null;
    persistLocalState();
    renderTasksList();
    renderTimerUI(false);
};

function renderTasksList() {
    const listEl = document.getElementById('tasks-list');
    const countBadge = document.getElementById('tasks-count-badge');
    if (!listEl || !countBadge) return;

    countBadge.textContent = `${state.tasks.length} ${state.tasks.length === 1 ? 'TOPIC' : 'TOPICS'}`;

    if (state.tasks.length === 0) {
        listEl.innerHTML = `<p class="text-xs text-cocoaMuted italic text-center py-4">No study topics yet. Add one above when you want a plan!</p>`;
        return;
    }

    listEl.innerHTML = '';
    state.tasks.forEach(task => {
        const isActive = task.id === state.activeTaskId;
        const row = document.createElement('div');
        row.onclick = () => window.selectActiveTask(task.id);
        row.className = `p-2.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between gap-2 ${
            isActive ? 'bg-honey/35 border-cocoa shadow-plush-sm' : 'bg-cream hover:bg-biscuit/70 border-cocoa/30'
        }`;

        row.innerHTML = `
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
                <button type="button" onclick="toggleTaskDone('${task.id}', event)" title="Mark completed"
                    class="w-7 h-7 rounded-xl border-2 border-cocoa flex items-center justify-center shrink-0 ${
                        task.done ? 'bg-matcha-500 text-cloud' : 'bg-cloud text-transparent hover:text-cocoaMuted'
                    }">
                    <i class="fa-solid fa-check text-[10px]"></i>
                </button>
                <div class="min-w-0 flex-1">
                    <div class="text-xs font-bold truncate ${task.done ? 'line-through text-cocoaMuted' : 'text-cocoa'}">
                        ${escapeHtml(task.title)}
                    </div>
                    ${isActive ? '<div class="text-[10px] uppercase text-berry font-bold">🐾 ACTIVE TOPIC</div>' : ''}
                </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <span class="px-2 py-0.5 rounded-full text-[10px] bg-cloud border border-cocoa/40 text-cocoa font-bold">
                    ${task.completedPomos || 0}/${task.estPomos} ⏱️
                </span>
                <button type="button" onclick="promptRemoveTask('${task.id}', event)" title="Remove topic"
                    class="p-1.5 text-cocoaMuted hover:text-berry transition">
                    <i class="fa-solid fa-xmark text-xs"></i>
                </button>
            </div>
        `;
        listEl.appendChild(row);
    });
}

// ============================================================================
// 11. AUDIO, TOASTS & FORMATTING HELPERS
// ============================================================================
window.toggleSound = function() {
    state.soundEnabled = !state.soundEnabled;
    persistLocalState();
    renderSoundIcon();
    showToast(state.soundEnabled ? "Gentle chimes enabled" : "Chimes muted", "info");
};

function playGentleCheckInChime() {
    if (!state.soundEnabled || typeof Tone === 'undefined') return;
    try {
        const synth = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'sine' },
            envelope: { attack: 0.02, decay: 0.25, sustain: 0.05, release: 0.5 }
        }).toDestination();
        synth.volume.value = -10;
        const now = Tone.now();
        synth.triggerAttackRelease('G4', '16n', now);
        synth.triggerAttackRelease('D5', '8n', now + 0.09);
        setTimeout(() => { try { synth.dispose(); } catch (e) {} }, 1000);
    } catch (e) {}
}

function playCozyCompletionChime() {
    if (!state.soundEnabled || typeof Tone === 'undefined') return;
    try {
        const synth = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'sine' },
            envelope: { attack: 0.02, decay: 0.3, sustain: 0.1, release: 0.7 }
        }).toDestination();
        synth.volume.value = -7;
        const now = Tone.now();
        synth.triggerAttackRelease('C5', '8n', now);
        synth.triggerAttackRelease('E5', '8n', now + 0.12);
        synth.triggerAttackRelease('G5', '8n', now + 0.24);
        synth.triggerAttackRelease('C6', '4n', now + 0.36);
        setTimeout(() => { try { synth.dispose(); } catch (e) {} }, 1500);
    } catch (e) {}
}

function playYarnSnapSound() {
    if (!state.soundEnabled || typeof Tone === 'undefined') return;
    try {
        const synth = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.01, decay: 0.22, sustain: 0.05, release: 0.4 }
        }).toDestination();
        synth.volume.value = -8;
        const now = Tone.now();
        synth.triggerAttackRelease('E4', '16n', now);
        synth.triggerAttackRelease('C4', '8n', now + 0.11);
        synth.triggerAttackRelease('A3', '4n', now + 0.23);
        setTimeout(() => { try { synth.dispose(); } catch (e) {} }, 1200);
    } catch (e) {}
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    let accentBar = 'bg-lavender';
    if (type === 'success') accentBar = 'bg-matcha-500';
    else if (type === 'warning') accentBar = 'bg-honey';
    else if (type === 'error') accentBar = 'bg-berry';

    toast.className = 'pointer-events-auto flex items-stretch bg-cloud text-cocoa border-2 border-cocoa shadow-plush rounded-2xl text-xs transition-all duration-300 overflow-hidden max-w-sm';
    toast.innerHTML = `
        <div class="w-2.5 ${accentBar} border-r-2 border-cocoa shrink-0"></div>
        <div class="px-3.5 py-2.5 font-bold">${escapeHtml(message)}</div>
    `;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => toast.remove(), 280);
    }, 2600);
}

function formatCalmMinutes(totalMins) {
    if (totalMins < 60) return `${totalMins}m`;
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatRelativeTime(timestamp) {
    const diffMin = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
    if (diffMin < 1) return 'just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function escapeJsString(str) {
    return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

window.addEventListener('DOMContentLoaded', initApp);

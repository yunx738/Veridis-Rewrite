/** Owns host DOM observation, Diff-button projection, and chat-input rewriting. Finalized message text is not mutated here. */
import { getAppContext } from '../host/appContext.js';
import { streamingRuntimeState } from '../host/streamingState.js';
import { programRuntimeState } from '../rules/state.js';
import { applyScopedReplacements, buildProcessors } from '../rules/engine.js';
import { isAllowedChatInputElement, isProtectedNode } from './protection.js';
import { syncPersonaDescriptionProtectionControl } from '../ui/personaProtection.js';
import { getLatestTrackableDiffIndices, isAssistantMessage } from '../diff/tracking.js';
import { resolveMessageIndexFromDomNode } from './message.js';

let isPurifying = false;

export function initPersonaProtectionObserver() {
    syncPersonaDescriptionProtectionControl();
    let personaSyncScheduled = false;
    const schedulePersonaSync = (force = false) => {
        if (personaSyncScheduled) return;
        personaSyncScheduled = true;
        const run = () => {
            personaSyncScheduled = false;
            if (typeof document !== 'undefined' && document.hidden) return;
            syncPersonaDescriptionProtectionControl({ force });
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
        else setTimeout(run, 16);
    };
    const onVisibilityChange = () => {
        if (!document.hidden) syncPersonaDescriptionProtectionControl({ force: true });
    };
    const onInteraction = () => schedulePersonaSync(false);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('click', onInteraction, true);
    const personaProtectionIntervalId = setInterval(() => {
        if (document.hidden) return;
        syncPersonaDescriptionProtectionControl();
    }, 4000);
    window.addEventListener('beforeunload', () => {
        clearInterval(personaProtectionIntervalId);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        document.removeEventListener('click', onInteraction, true);
    }, { once: true });
}

function collectMessageNodes(node, bucket) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches?.('.mes')) bucket.push(node);
    node.querySelectorAll?.('.mes').forEach((mes) => bucket.push(mes));
}

function collectDiffButtonIndex(messageNode, retainedDiffIndices, touchedMessageIndices) {
    const { chat } = getAppContext();
    const index = resolveMessageIndexFromDomNode(messageNode);
    if (index < 0 || !Array.isArray(chat) || !isAssistantMessage(chat[index])) return -1;
    if (!retainedDiffIndices.has(index) || touchedMessageIndices.has(index)) return -1;
    touchedMessageIndices.add(index);
    return index;
}

export function initDomObserver({ injectDiffButtons }) {
    const chatObserver = new MutationObserver((mutations) => {
        if (isPurifying || streamingRuntimeState.isStreamingGeneration === true) return;

        const messageNodes = [];
        for (let mi = 0; mi < mutations.length; mi++) {
            const addedNodes = mutations[mi].addedNodes;
            for (let ni = 0; ni < addedNodes.length; ni++) {
                const node = addedNodes[ni];
                if (node.nodeType === 1) {
                    collectMessageNodes(node, messageNodes);
                }
            }
        }
        if (messageNodes.length === 0) return;

        const retainedDiffIndices = new Set(getLatestTrackableDiffIndices());
        const touchedMessageIndices = new Set();
        isPurifying = true;
        try {
            for (let i = 0; i < messageNodes.length; i++) {
                collectDiffButtonIndex(messageNodes[i], retainedDiffIndices, touchedMessageIndices);
            }
            if (touchedMessageIndices.size > 0) {
                injectDiffButtons([...touchedMessageIndices]);
            }
        } finally {
            if (touchedMessageIndices.size > 0) chatObserver.takeRecords();
            isPurifying = false;
        }
    });

    const chatEl = document.getElementById('chat');
    if (chatEl) chatObserver.observe(chatEl, { childList: true, subtree: true });

    let currentTheaterShadow = null;
    const theaterIntervalId = setInterval(() => {
        if (document.hidden) return;
        const theaterRoot = document.getElementById('t-output-content');
        const theaterHost = theaterRoot ? theaterRoot.querySelector('.t-shadow-host') : null;
        if (theaterHost && theaterHost.shadowRoot) {
            if (currentTheaterShadow !== theaterHost) {
                chatObserver.observe(theaterHost.shadowRoot, { childList: true, subtree: true });
                currentTheaterShadow = theaterHost;
            }
        } else {
            currentTheaterShadow = null;
        }
    }, 2500);
    window.addEventListener('beforeunload', () => clearInterval(theaterIntervalId), { once: true });

    let isChatInputComposing = false;
    const purifyChatInput = (el) => {
        if (!isAllowedChatInputElement(el)) return;
        const originalVal = el.value || '';
        if (!originalVal) return;
        const processors = buildProcessors();
        if (processors.length === 0) return;
        if (isProtectedNode(el)) return;
        const cleanedVal = applyScopedReplacements(originalVal);
        if (originalVal !== cleanedVal) {
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const nextStart = typeof start === 'number'
                ? (start === end && start === originalVal.length
                    ? cleanedVal.length
                    : Math.min(start, cleanedVal.length))
                : null;
            const nextEnd = typeof end === 'number'
                ? (start === end ? nextStart : Math.min(end, cleanedVal.length))
                : nextStart;
            isPurifying = true;
            try {
                el.value = cleanedVal;
                if (nextStart !== null) {
                    try { el.setSelectionRange(nextStart, nextEnd ?? nextStart); } catch (err) {}
                }
            } finally {
                isPurifying = false;
            }
        }
    };
    const onCompositionStart = (e) => {
        if (isAllowedChatInputElement(e.target)) isChatInputComposing = true;
    };
    const onCompositionEnd = (e) => {
        if (!isAllowedChatInputElement(e.target)) return;
        isChatInputComposing = false;
        purifyChatInput(e.target);
    };
    const onChatInput = (e) => {
        if (!isAllowedChatInputElement(e.target)) return;
        if (isChatInputComposing || e.isComposing) return;
        purifyChatInput(e.target);
    };
    document.addEventListener('compositionstart', onCompositionStart, true);
    document.addEventListener('compositionend', onCompositionEnd, true);
    document.addEventListener('input', onChatInput, true);
    window.addEventListener('beforeunload', () => {
        document.removeEventListener('compositionstart', onCompositionStart, true);
        document.removeEventListener('compositionend', onCompositionEnd, true);
        document.removeEventListener('input', onChatInput, true);
    }, { once: true });
}

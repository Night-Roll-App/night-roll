// Public API of the AI library. Browser ES modules, no build step: import
// from "<vendored path>/web/index.js".
export { aiSSE } from "./sse.js";
export {
  aiStorage, aiDeviceId, aiBaseUrl, aiReqHeaders, aiUrlOf, aiHeadersOf, aiHostKindOf,
  aiRemoteBackend, aiBrowserBackend, aiPickBackend,
  AI_PROBE_MS, aiPickModel, aiProbe,
  AI_WEBLLM_URL, AI_BROWSER_MODELS, aiWebllmLoad, aiEngineFor, aiHasWebGPU, aiBrowserProbe,
  aiHostsAllowed, aiHostAllowed, aiHostConsent,
} from "./backends.js";
export {
  AI_LOCAL_SOFT, AI_TOTAL_CAP, aiStorageKeys, aiChatKey, aiStripContext,
  aiStoreGet, aiIsChatStore, aiChatKeys, aiUnsavedCount, aiRevertToSaved, aiEvictOthers, aiStoreSave,
  aiPendingIndex, aiPendingAll, aiJobId,
  aiSeenKey, aiSeenGet, aiSeenMax, aiSeenSet, aiSeenAdvance, aiSeenPending, aiSeenStage, aiSeenCommit, aiSeenDrop,
  aiDraftKey, aiDraftRead, aiDraftWrite, aiDraftClear, aiLogMarkdown,
} from "./store.js";
export {
  aiHash, aiSentKey, aiSentGet, aiSentPending, aiSentStage, aiSentStageBars, AI_SENT_BARS_CAP, aiSentCommit, aiSentDrop, aiSentReset,
  aiEpochKey, aiEpochGet, aiEpochSet, aiEpochNote, aiCachedBlock,
} from "./ctx-cache.js";
export {
  aiBridgeGet, aiBridgePost, aiJobsSupported, aiJobGet, aiJobKill, aiInboxFetch, aiStatusFetch,
  aiSessionGet, aiSessionDelete, aiSessionCompact, aiTerminalPost, aiTerminalPrefsGet, aiTerminalPrefsSet, aiDeskFetch, aiDeskPost, aiDeskOneOff, aiAppState, aiDeploy,
} from "./bridge-client.js";
export {
  AI_SHOT_MAX, AI_MAX_SHOT_SIDE, AI_MAX_SHOT_KEEP_BYTES, aiB64Bytes, aiShotLine, aiShotUpload, aiShotOutgoing, aiShotDisplayText,
  aiPrepImage, aiCanCaptureTab, aiShotCaptureTab,
} from "./attach.js";
export { AI_TEXT, aiText, aiPartial, aiFinish, aiFail, aiRun, aiSendText, aiTerminalSend, aiRepending, aiResumeSoon, aiResume } from "./client.js";
export { aiOffline, aiReachSet, aiSendHeld, aiWaitAfterFail, aiProbeTimeoutMs, AI_REACH_RETRY_MS } from "./reach.js";
export {
  AI_WINDOW_IDS, AI_WINDOW_CSS, aiEl, aiCss, aiTab, aiClock, aiGrow, aiScrollEnd, aiFocusIfKeyboard,
  aiDraftSaveNow, aiDraftSaveSoon, aiDraftLoad, aiDraftDrop, aiFillBubble, aiBubble, aiShowThinking,
  aiTabSet, aiTabRestore, aiTabButtons, aiRenderLog, aiWindowBind, aiTicksApply, aiInboxTake, aiNoteImages, aiReplyQuote,
} from "./window.js";
export { AI_TICK_LABEL, AI_ROUTINE_RE, aiTickOf, aiNoteRoutine, aiTickMark, aiTicksMerge, aiTickCss, aiTickDraw, aiTicksRedraw } from "./ticks.js";
export { aiDeskApp, aiDeskOn, aiDeskMode, aiDeskGet, aiDeskSave, aiDeskMerge, aiDeskPoll, aiDeskLines, aiDeskSend } from "./desk.js";
export { AI_FORWARD_DONE_CAP, aiForwardIsChat, aiForwardMine, aiForwardGet, aiForwardSave, aiForwardPending, aiForwardTake, aiForwardRetry, aiForwardSendNow, aiForwardDismiss } from "./forward.js";
export {
  AI_AGENT_FINISHED, AI_AGENTS_OLDER_PAGE, AI_AGENTS_IDS, AI_AGENTS_CSS, aiAgentFinished, aiAgentFinishTime, aiAgentsOrder, aiAgentsBox, aiAgentsMerge,
  aiAgentsLive, aiAgentsDone, aiAgentsFinishedCount, aiAgentsHasOlder, aiAgentsTabGet, aiAgentsTabSet, aiAgentFinishedText, aiAgentElapsed,
  aiAgentsPoll, aiAgentsLoadOlder, aiAgentsRender,
  AI_AGENT_GROUPS, AI_AGENT_ICONS, aiAgentEnded, aiAgentShow, aiAgentBar, aiAgentFallbackShow, aiAgentSpan, aiAgentAgo, aiAgentLine, aiAgentsGroup, aiAgentsLook, aiAgentsWorking, aiAgentsWorkingOrder, aiAgentRank, aiAgentsIdle, aiAgentsTabTitles,
  AI_AGENT_IMAGES_SHOWN, aiAgentImages,
} from "./agents.js";
export { AI_CARD_CSS, AI_CARD_TEXT, aiQuestionCards, aiQuestionOnTap, aiQuestionBody, aiQuestionBodyFor, aiQuestionAnswer, aiQuestionCardsDraw } from "./cards.js";

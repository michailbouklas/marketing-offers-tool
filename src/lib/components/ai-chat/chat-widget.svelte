<script lang="ts">
  import { Chat } from "@ai-sdk/svelte";
  import { DefaultChatTransport } from "ai";
  import { Portal } from "bits-ui";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import CopyMessageButton from "$lib/components/ai-chat/copy-message-button.svelte";
  import MessageTimestamp from "$lib/components/ai-chat/message-timestamp.svelte";
  import UserMessageActions from "$lib/components/ai-chat/user-message-actions.svelte";
  import {
    EXCEL_TOOL_PART_TYPE,
    excelErrorText,
    excelOutput,
  } from "$lib/components/ai-chat/excel-tool";
  import {
    THREEJS_REPORT_TOOL_PART_TYPE,
    threeJsReportErrorText,
    threeJsReportOutput,
  } from "$lib/components/ai-chat/threejs-report-tool";
  import { renderMarkdown } from "$lib/components/ai-chat/markdown";
  import SessionList, {
    type ChatSession,
  } from "$lib/components/ai-chat/session-list.svelte";
  import ToolPart from "$lib/components/ai-chat/tool-part.svelte";
  import { hasVisiblePart } from "$lib/components/ai-chat/tool-part";
  import AttachmentComposer from "$lib/components/ai-chat/attachment-composer.svelte";
  import MessageAttachments from "$lib/components/ai-chat/message-attachments.svelte";
  import {
    attachmentPartsOf,
    parseAttachmentText,
    toMessageParts,
    typedTextOf,
  } from "$lib/components/ai-chat/attachments";
  import { toast } from "svelte-sonner";
  import ChartColumnIcon from "@lucide/svelte/icons/chart-column";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FileSpreadsheetIcon from "@lucide/svelte/icons/file-spreadsheet";
  import HistoryIcon from "@lucide/svelte/icons/history";
  import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
  import Minimize2Icon from "@lucide/svelte/icons/minimize-2";
  import SendHorizontalIcon from "@lucide/svelte/icons/send-horizontal";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import SquarePenIcon from "@lucide/svelte/icons/square-pen";
  import XIcon from "@lucide/svelte/icons/x";

  interface Props {
    /** Backend agent this section routes its messages to. */
    agentId: string;
    title?: string;
    /** Greeting shown before the first message. */
    greeting?: string;
    placeholder?: string;
    /**
     * Optional page state (e.g. the current filters) sent with every message
     * as `context`; the server validates it and passes it to agents that opt
     * in (`pageContext` in the chat registry) as a hint for defaults.
     */
    context?: Record<string, unknown>;
    /** Bind to open the panel from the page (e.g. a menu action). */
    open?: boolean;
  }

  let {
    agentId,
    title = "AI Assistant",
    greeting = "Hi! Ask me anything about this page's data.",
    placeholder = "Ask a question…",
    context,
    open = $bindable(false),
  }: Props = $props();
  let maximized = $state(false);
  let input = $state("");
  let scrollContainer: HTMLDivElement | null = $state(null);
  let textareaRef: HTMLTextAreaElement | null = $state(null);
  let historyRequested = false;
  let historyOpen = $state(false);
  let sessions = $state<ChatSession[]>([]);
  // Conversations are keyed client-side; the server namespaces the key per
  // agent + user, so a fresh key = a fresh thread while old ones stay stored.
  let sessionKey = $state<string>(crypto.randomUUID());

  const chat = new Chat({
    transport: new DefaultChatTransport({
      api: "/api/ai/chat",
      // Memory-backed agents: the server loads the thread history itself, so
      // only the new message travels (Mastra's documented useChat pattern).
      // Replaying the client copy made Mastra overwrite the stored assistant
      // turns with reasoning-less versions, which OpenAI's Responses API then
      // rejected on the next turn ("message ... was provided without its
      // required 'reasoning' item").
      prepareSendMessagesRequest: ({ messages, body }) => ({
        body: { ...body, messages: messages.slice(-1) },
      }),
    }),
  });

  async function fetchSessions() {
    try {
      const response = await fetch(
        `/api/ai/chat?agentId=${encodeURIComponent(agentId)}`,
      );

      if (response.ok) {
        sessions = ((await response.json()) as { sessions: ChatSession[] })
          .sessions;
      }
    } catch {
      // Best effort — the history menu just stays empty.
    }
  }

  // Recalls a stored conversation and renders it as-is.
  async function loadSession(key: string) {
    if (busy) {
      return;
    }

    try {
      const response = await fetch(
        `/api/ai/chat?agentId=${encodeURIComponent(agentId)}&session=${encodeURIComponent(key)}`,
      );

      if (!response.ok) {
        return;
      }

      const history = (await response.json()) as typeof chat.messages;
      sessionKey = key;
      chat.messages = history;
    } catch {
      // Best effort — keep the current conversation on failure.
    } finally {
      historyOpen = false;
    }
  }

  // "Clear": start a fresh thread. The previous conversation stays in the
  // database and remains recallable from the history menu.
  function newConversation() {
    if (busy) {
      return;
    }

    sessionKey = crypto.randomUUID();
    chat.messages = [];
    historyOpen = false;
  }

  // After a delete: refresh the list, and if the open conversation was the
  // one removed, reset to a fresh thread (same as newConversation).
  async function handleDeleted(key: string) {
    if (key === sessionKey) {
      sessionKey = crypto.randomUUID();
      chat.messages = [];
    }

    await fetchSessions();
  }

  /**
   * Fresh thread, and no resume of the last one on open (e.g. a page action
   * that brings its own context). Earlier threads stay in the history menu.
   */
  export async function startNewConversation() {
    historyRequested = true;
    skipResume = true;
    // A reply still streaming belongs to the old thread: stop it first.
    if (busy) await chat.stop();
    sessionKey = crypto.randomUUID();
    chat.messages = [];
    historyOpen = false;
  }
  let skipResume = false;

  // On first open, resume the most recent conversation (if any).
  $effect(() => {
    if (open && !historyRequested) {
      historyRequested = true;
      void (async () => {
        await fetchSessions();

        if (sessions.length > 0 && !skipResume) {
          await loadSession(sessions[0].key);
        }
      })();
    }
  });

  // Titles are AI-generated shortly after the first exchange, so refresh the
  // list every time the history menu opens.
  $effect(() => {
    if (historyOpen) {
      void fetchSessions();
    }
  });

  const busy = $derived(
    chat.status === "submitted" || chat.status === "streaming",
  );

  // Streaming starts with reasoning parts we do not render, so keep "Thinking"
  // up until the answer shows its first text or tool card.
  const awaitingFirstOutput = $derived.by(() => {
    const last = chat.messages.at(-1);
    return busy && !(last?.role === "assistant" && hasVisiblePart(last.parts));
  });

  let pendingFiles = $state<File[]>([]);
  let preparingFiles = $state(false);

  // Attachments go first, then the typed text (if any) — same as Claude.
  function send(parts: (typeof chat.messages)[number]["parts"], text: string) {
    // agentId/sessionKey ride along per request (instead of on the transport)
    // so they are read at send time, keeping them reactive.
    void chat.sendMessage(
      { parts: [...parts, ...(text ? [{ type: "text" as const, text }] : [])] },
      { body: { agentId, sessionKey, ...(context ? { context } : {}) } },
    );
  }

  async function handleSubmit(event?: SubmitEvent) {
    event?.preventDefault();
    const text = input.trim();

    if ((!text && pendingFiles.length === 0) || busy || preparingFiles) {
      return;
    }

    preparingFiles = true;
    try {
      send(await toMessageParts(pendingFiles), text);
      input = "";
      pendingFiles = [];
    } catch (cause) {
      toast.error(
        `Could not read the attachment: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      preparingFiles = false;
    }
  }

  // Enter sends, Shift+Enter inserts a newline — same as Claude.
  function handleInputKeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  }

  let editingMessageId = $state<string | null>(null);
  let editDraft = $state("");

  // Typed text only — converted attachments render as chips, not text.
  function messageText(message: (typeof chat.messages)[number]) {
    return typedTextOf(message.parts);
  }

  // Re-asks from this user message: the conversation is truncated to just
  // before it and the same text + attachments are submitted again.
  function retryMessage(messageIndex: number) {
    const message = chat.messages[messageIndex];
    const text = messageText(message);
    const attachments = attachmentPartsOf(message.parts);

    if ((!text && attachments.length === 0) || busy) {
      return;
    }

    cancelEditing();
    chat.messages = chat.messages.slice(0, messageIndex);
    send(attachments, text);
  }

  function startEditing(message: (typeof chat.messages)[number]) {
    if (busy) {
      return;
    }

    editingMessageId = message.id;
    editDraft = messageText(message);
  }

  function cancelEditing() {
    editingMessageId = null;
    editDraft = "";
  }

  // Sending an edit truncates the conversation from the edited message on and
  // submits the new text, so the answer is regenerated for the edited prompt.
  function submitEdit(messageIndex: number) {
    const text = editDraft.trim();
    // The edited message keeps its attachments.
    const attachments = attachmentPartsOf(chat.messages[messageIndex].parts);

    if ((!text && attachments.length === 0) || busy) {
      return;
    }

    chat.messages = chat.messages.slice(0, messageIndex);
    cancelEditing();
    send(attachments, text);
  }

  function handleEditKeydown(event: KeyboardEvent, messageIndex: number) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitEdit(messageIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEditing();
    }
  }

  // Grow the composer with its content (capped; scrolls beyond the cap).
  // Explicit height also covers browsers without `field-sizing: content`.
  $effect(() => {
    void input;

    if (textareaRef) {
      textareaRef.style.height = "auto";
      textareaRef.style.height = `${Math.min(textareaRef.scrollHeight, 160)}px`;
    }
  });

  // Lock the page behind the panel while it is open so scrolling inside the
  // conversation never scrolls the app underneath.
  $effect(() => {
    if (!open) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  });

  // Keep the newest message in view while the answer streams in.
  $effect(() => {
    void chat.messages.at(-1)?.parts.length;
    void chat.status;

    if (scrollContainer) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
    }
  });
</script>

<!-- Portaled to <body>: pages that mount the widget inside an `isolate`/
  stacking-context wrapper (e.g. the invoices hero background) would otherwise
  paint it below the sidebar (z-10) and top nav (z-40). -->
<Portal>
  {#if open}
    <Card.Root
      class={[
        "fixed right-6 bottom-24 z-50 flex max-h-[calc(100dvh-8rem)] max-w-[calc(100vw-3rem)] flex-col gap-0 overflow-hidden p-0 shadow-xl",
        maximized ? "h-[calc(100dvh-8rem)] w-[90vw]" : "h-[36rem] w-[26rem]",
      ].join(" ")}
    >
      <div class="flex items-center gap-2 border-b px-4 py-3">
        <SparklesIcon class="text-primary size-4" />
        <span class="text-sm font-semibold">{title}</span>
        <div class="ml-auto flex items-center gap-1">
          <Popover.Root bind:open={historyOpen}>
            <Popover.Trigger>
              {#snippet child({ props })}
                <Button
                  {...props}
                  variant="ghost"
                  size="icon"
                  class="size-7"
                  aria-label="Conversation history"
                >
                  <HistoryIcon class="size-4" />
                </Button>
              {/snippet}
            </Popover.Trigger>
            <Popover.Content align="end" class="w-72 p-1">
              <div class="max-h-64 overflow-y-auto overscroll-contain">
                <SessionList
                  {agentId}
                  {sessions}
                  activeKey={sessionKey}
                  disabled={busy}
                  onSelect={loadSession}
                  onDeleted={handleDeleted}
                />
              </div>
            </Popover.Content>
          </Popover.Root>
          <Button
            variant="ghost"
            size="icon"
            class="size-7"
            aria-label="New conversation"
            disabled={busy}
            onclick={newConversation}
          >
            <SquarePenIcon class="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            class="size-7"
            aria-label={maximized ? "Restore chat size" : "Maximize chat"}
            onclick={() => (maximized = !maximized)}
          >
            {#if maximized}
              <Minimize2Icon class="size-4" />
            {:else}
              <Maximize2Icon class="size-4" />
            {/if}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            class="size-7"
            aria-label="Close chat"
            onclick={() => (open = false)}
          >
            <XIcon class="size-4" />
          </Button>
        </div>
      </div>

      <div
        bind:this={scrollContainer}
        class="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3"
      >
        {#if chat.messages.length === 0}
          <p class="text-muted-foreground text-sm">{greeting}</p>
        {/if}

        {#each chat.messages as message, messageIndex (message.id ?? messageIndex)}
          {#if message.role === "user"}
            {@const userText = messageText(message)}
            {#if editingMessageId === message.id}
              <div class="bg-muted/30 space-y-2 rounded-lg border p-2">
                <Textarea
                  bind:value={editDraft}
                  class="min-h-14 resize-none text-sm"
                  aria-label="Edit message"
                  onkeydown={(event) => handleEditKeydown(event, messageIndex)}
                />
                <div class="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onclick={cancelEditing}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={(!editDraft.trim() &&
                      attachmentPartsOf(message.parts).length === 0) ||
                      busy}
                    onclick={() => submitEdit(messageIndex)}
                  >
                    Send
                  </Button>
                </div>
              </div>
            {:else}
              <div class="space-y-1">
                <MessageAttachments
                  parts={message.parts}
                  {agentId}
                  {sessionKey}
                />
                {#if userText}
                  <div class="flex justify-end">
                    <div
                      class="bg-primary text-primary-foreground max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap"
                    >
                      {#each message.parts as part, partIndex (partIndex)}
                        {#if part.type === "text" && !parseAttachmentText(part.text)}{part.text}{/if}
                      {/each}
                    </div>
                  </div>
                {/if}
                <UserMessageActions
                  text={userText}
                  metadata={message.metadata}
                  disabled={busy}
                  onRetry={() => retryMessage(messageIndex)}
                  onEdit={() => startEditing(message)}
                />
              </div>
            {/if}
          {:else if message.role === "assistant"}
            {@const answerMarkdown = message.parts
              .flatMap((part) => (part.type === "text" ? [part.text] : []))
              .join("\n\n")}
            <div class="space-y-1">
              {#each message.parts as part, partIndex (partIndex)}
                {#if part.type === "text"}
                  <div
                    class="prose prose-sm dark:prose-invert prose-p:my-1.5 prose-table:my-2 prose-th:px-2 prose-td:px-2 max-w-none text-sm"
                  >
                    <!-- eslint-disable-next-line svelte/no-at-html-tags — sanitized in renderMarkdown -->
                    {@html renderMarkdown(part.text)}
                  </div>
                {:else if part.type === EXCEL_TOOL_PART_TYPE}
                  {@const output = excelOutput(part)}
                  {@const errorText = excelErrorText(part)}
                  {#if output?.ok}
                    <a
                      href={output.downloadUrl}
                      download={output.filename}
                      class="bg-muted hover:bg-accent inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
                    >
                      <FileSpreadsheetIcon class="text-primary size-3.5" />
                      {output.filename}
                    </a>
                  {:else if output || errorText}
                    <p class="text-destructive text-xs">
                      Excel export failed: {errorText ??
                        (output && !output.ok ? output.error : "unknown error")}
                    </p>
                  {:else}
                    <p
                      class="text-muted-foreground flex animate-pulse items-center gap-1.5 text-xs"
                    >
                      <FileSpreadsheetIcon class="size-3" />
                      Generating Excel…
                    </p>
                  {/if}
                {:else if part.type === THREEJS_REPORT_TOOL_PART_TYPE}
                  {@const report = threeJsReportOutput(part)}
                  {@const reportError = threeJsReportErrorText(part)}
                  {#if report?.ok}
                    <span class="inline-flex items-center gap-1">
                      <a
                        href={report.openUrl}
                        target="_blank"
                        rel="noopener"
                        title="Open the interactive 3D report in a new tab"
                        class="bg-muted hover:bg-accent inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
                      >
                        <ChartColumnIcon class="text-primary size-3.5" />
                        {report.filename}
                      </a>
                      <a
                        href={report.downloadUrl}
                        download={report.filename}
                        aria-label="Download report"
                        title="Download report"
                        class="bg-muted hover:bg-accent inline-flex items-center rounded-md border p-1.5"
                      >
                        <DownloadIcon class="size-3.5" />
                      </a>
                    </span>
                  {:else if report || reportError}
                    <p class="text-destructive text-xs">
                      3D report failed: {reportError ??
                        (report && !report.ok ? report.error : "unknown error")}
                    </p>
                  {:else}
                    <p
                      class="text-muted-foreground flex animate-pulse items-center gap-1.5 text-xs"
                    >
                      <ChartColumnIcon class="size-3" />
                      Building 3D report…
                    </p>
                  {/if}
                {:else if part.type.startsWith("tool-") || part.type === "dynamic-tool"}
                  <ToolPart {part} />
                {/if}
              {/each}
              {#if answerMarkdown && !(messageIndex === chat.messages.length - 1 && busy)}
                <div class="flex items-center gap-1.5">
                  <CopyMessageButton text={answerMarkdown} />
                  <MessageTimestamp metadata={message.metadata} />
                </div>
              {/if}
            </div>
          {/if}
        {/each}

        {#if awaitingFirstOutput}
          <p
            role="status"
            aria-live="polite"
            class="text-muted-foreground flex items-center gap-1 text-sm"
          >
            Thinking
            <span class="flex gap-0.5" aria-hidden="true">
              <span class="size-1 animate-bounce rounded-full bg-current"
              ></span>
              <span
                class="size-1 animate-bounce rounded-full bg-current [animation-delay:150ms]"
              ></span>
              <span
                class="size-1 animate-bounce rounded-full bg-current [animation-delay:300ms]"
              ></span>
            </span>
          </p>
        {/if}

        {#if chat.status === "error"}
          <p class="text-destructive text-sm">
            Something went wrong{chat.error?.message
              ? `: ${chat.error.message}`
              : ""}. Please try again.
          </p>
        {/if}
      </div>

      <form class="border-t px-4 py-3" onsubmit={handleSubmit}>
        <AttachmentComposer
          bind:files={pendingFiles}
          disabled={busy || preparingFiles}
        >
          <Textarea
            bind:ref={textareaRef}
            bind:value={input}
            {placeholder}
            rows={1}
            autocomplete="off"
            class="max-h-40 min-h-9 flex-1 resize-none overflow-y-auto"
            onkeydown={handleInputKeydown}
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send message"
            disabled={busy ||
              preparingFiles ||
              (input.trim().length === 0 && pendingFiles.length === 0)}
          >
            <SendHorizontalIcon class="size-4" />
          </Button>
        </AttachmentComposer>
      </form>
    </Card.Root>
  {/if}

  <Button
    size="icon"
    class="fixed right-6 bottom-6 z-50 size-12 rounded-full shadow-lg"
    aria-label={open ? "Close AI assistant" : "Open AI assistant"}
    onclick={() => (open = !open)}
  >
    <SparklesIcon class="size-5" />
  </Button>
</Portal>

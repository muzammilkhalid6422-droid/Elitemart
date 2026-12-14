import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowUpRight, MessageCircle, Send, Sparkles, X } from "lucide-react";
import api from "../../services/api";
import "./HelpDesk.css";

const MAX_MESSAGE_LENGTH = 1000;

const support = {
  user: {
    greeting: "Hi! I can help you track an order, check out, or understand payment options.",
    suggestions: ["How do I track my order?", "How do I check out?", "How do I submit payment proof?"],
  },
  seller: {
    greeting: "Hi! I can help you list products, check stock, and manage your shop orders.",
    suggestions: ["How do I add a product?", "How do I check stock?", "How do I update an order status?"],
  },
};

export default function HelpDesk({ role }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const activeRequest = useRef(null);
  const launcher = useRef(null);
  const closeButton = useRef(null);
  const transcript = useRef(null);
  const { greeting, suggestions } = support[role];

  useEffect(() => () => {
    activeRequest.current?.abort();
  }, []);

  useEffect(() => {
    if (open) closeButton.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open && transcript.current) {
      transcript.current.scrollTop = transcript.current.scrollHeight;
    }
  }, [open, messages, pending]);

  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };

  const ask = async (value) => {
    const question = value.trim();
    if (!question || activeRequest.current) return;

    const request = new AbortController();
    activeRequest.current = request;
    setPending(question);
    setDraft("");
    setError("");

    const userMessage = { role: "user", content: question };
    const history = [...messages.slice(-8), userMessage].map(({ role: messageRole, content }) => ({
      role: messageRole,
      content: content.slice(0, MAX_MESSAGE_LENGTH),
    }));

    try {
      const { data } = await api.post("/help-desk/chat", { messages: history }, {
        authRole: role,
        signal: request.signal,
      });
      setMessages((current) => [
        ...current,
        userMessage,
        { role: "assistant", content: data.reply, link: data.link, mode: data.mode },
      ]);
    } catch (requestError) {
      if (request.signal.aborted) return;

      setDraft((current) => current || question);
      setError(requestError.response?.status === 401
        ? "Please sign in again to use the help desk."
        : "Couldn’t send your message. Please try again.");
    } finally {
      activeRequest.current = null;
      if (!request.signal.aborted) setPending("");
    }
  };

  return createPortal(
    <div className="help-desk">
      {open && (
        <section
          className="help-desk-panel"
          id="help-desk-panel"
          role="dialog"
          aria-labelledby="help-desk-title"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
            }
          }}
        >
          <header className="help-desk-header">
            <div className="help-desk-mark"><Sparkles size={20} aria-hidden="true" /></div>
            <div className="help-desk-heading">
              <h2 id="help-desk-title">AI Help Desk</h2>
              <p>{role === "seller" ? "Seller support" : "Shopping support"}</p>
            </div>
            <button type="button" className="help-desk-close" onClick={close} ref={closeButton} aria-label="Close help desk">
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          <div className="help-desk-transcript" role="log" aria-label="Support conversation" ref={transcript}>
            <div className="help-desk-message"><p>{greeting}</p></div>
            {messages.map((message, index) => (
              <div className={`help-desk-message is-${message.role}`} key={index}>
                <p>{message.content}</p>
                {message.link && (
                  <Link to={message.link.path} onClick={close}>
                    {message.link.label}<ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                )}
                {message.mode === "guide" && <small>Quick guide</small>}
              </div>
            ))}
            {pending && (
              <>
                <div className="help-desk-message is-user"><p>{pending}</p></div>
                <div className="help-desk-message help-desk-pending">Finding an answer…</div>
              </>
            )}
          </div>

          {!messages.length && !pending && (
            <div className="help-desk-suggestions" aria-label="Suggested questions">
              {suggestions.map((question) => (
                <button type="button" onClick={() => ask(question)} key={question}>{question}</button>
              ))}
            </div>
          )}

          <form className="help-desk-form" onSubmit={(event) => { event.preventDefault(); ask(draft); }}>
            {error && <p className="help-desk-error" role="alert">{error}</p>}
            <div className="help-desk-compose">
              <input
                type="text"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={MAX_MESSAGE_LENGTH}
                aria-label="Type a support question"
                placeholder="Ask in English or Roman Urdu"
                autoComplete="off"
              />
              <button type="submit" aria-label="Send message" disabled={!draft.trim() || Boolean(pending)}>
                <Send size={18} aria-hidden="true" />
              </button>
            </div>
            <p>Keep passwords, OTPs and payment details out of chat.</p>
          </form>
        </section>
      )}

      <button
        type="button"
        className="help-desk-launcher"
        onClick={() => open ? close() : setOpen(true)}
        ref={launcher}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? "help-desk-panel" : undefined}
      >
        <MessageCircle size={19} aria-hidden="true" />
        <span>AI Help Desk</span>
      </button>
    </div>,
    document.body
  );
}

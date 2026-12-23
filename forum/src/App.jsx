import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Bell, BookOpen, Bookmark, ChevronDown, Compass, Flag, Home,
  Info, MessageCircle, Monitor, Moon, Pencil, Plus, Search, Settings, Share2, Shield, Sun,
  ThumbsUp, Trash2, Users, X
} from "lucide-react";
import {
  MAX_AVATAR_DATA_URL_LENGTH,
  MAX_POST_IMAGE_DATA_URL_LENGTH,
  resizeImageFile,
} from "./lib/image.js";
import { callServerless, getTelegramWebApp } from "./lib/serverless.js";

const POST_LIMIT = 5000;
const COMMENT_LIMIT = 3000;

const navItems = [
  { id: "feed", label: "Лента", icon: Home },
  { id: "sections", label: "Обзор", icon: Compass },
  { id: "materials", label: "Материалы", icon: BookOpen },
  { id: "create", label: "Создать", icon: Plus },
  { id: "notifications", label: "Уведомления", icon: Bell },
  { id: "profile", label: "Профиль", icon: Settings },
];

const faqItems = [
  ["Что такое Mellow?", "Mellow — сеть самостоятельных проектов. У каждого проекта своё назначение и отдельная серверная логика."],
  ["Что такое Mellow Forum?", "Mellow Forum — анонимный Mini App для публикаций, обсуждений и учебных материалов."],
  ["Как связаны форум и бот расписания?", "Приложения связаны переходами: выбранную в профиле форума группу можно передать боту при его открытии. Их базы и серверная логика остаются отдельными."],
  ["Почему форум и бот работают отдельно?", "У них разные задачи и серверные приложения. Форум хранит свой выбор группы и учебные материалы в отдельной базе, а переход в бота передаёт выбранную группу через Telegram deep link."],
  ["Является ли форум анонимным?", "Для других участников автор публикации и комментария отображается как «Аноним». Это публичная анонимность, а не обещание анонимности перед Telegram или серверной платформой."],
  ["Видят ли другие пользователи мой Telegram-профиль?", "Нет. Форум не показывает username, имя или фотографию Telegram и не запрашивает номер телефона. В публичных ответах API не передаются Telegram ID."],
  ["Какие данные обрабатываются технически?", "Telegram Serverless проверяет initData, а сервер использует Telegram ID из проверенного ctx.initData.user для авторства, реакций, закладок, ограничения частоты запросов и защиты жалоб от повторов. Этот ID не включается в публичные ответы форума."],
  ["Кто может читать мои публикации?", "Публикации и комментарии доступны участникам, которые могут открыть Mini App. Не размещайте в них личные, секретные или чувствительные сведения."],
  ["Нужно ли указывать настоящее имя?", "Нет. Регистрация с именем, username, фотографией или статусом студента не требуется."],
  ["Как создать публикацию?", "Откройте ленту, нажмите «Создать запись», введите текст и при желании укажите тематический раздел. Пустые публикации запрещены; максимум — 5000 символов."],
  ["Как удалить свою публикацию?", "Откройте публикацию и используйте действие удаления. Её текст удаляется из публичного доступа; техническая запись остаётся, чтобы сохранить целостность базы. Сервер проверяет авторство по подтверждённому Telegram ID."],
  ["Можно ли оставлять комментарии?", "Да. Можно комментировать публикации и отвечать на комментарии. Все авторы отображаются как «Аноним»; комментарии ограничены 3000 символами."],
  ["Как работают лайки и закладки?", "Лайк и закладка сохраняются в базе форума; повторные записи одного пользователя для публикации предотвращаются уникальными индексами. Закладки доступны в отдельном разделе."],
  ["Как пожаловаться на публикацию?", "Откройте публикацию или комментарий, нажмите «Пожаловаться» и выберите причину. Повторная жалоба от того же пользователя на тот же объект не создаётся."],
  ["Какие правила действуют на форуме?", "Утверждённый свод правил пока не опубликован. Не размещайте чужие персональные данные, угрозы, незаконный контент и спам; не используйте форум для травли."],
  ["Кто создал Mellow?", "Подтверждённая информация об авторах или создателях в материалах проекта не указана, поэтому мы не называем конкретных людей."],
  ["Где хранятся данные форума?", "Серверная часть использует базу SQLite, предоставляемую Telegram Serverless. Точное физическое расположение, сроки хранения и отдельная политика хранения здесь не подтверждены."],
];

function errorMessage(error) {
  const message = error?.message || error?.description || error?.parameters?.description;
  if (!message) return "Не удалось выполнить запрос. Попробуйте ещё раз.";
  if (/server(?:less)? error|internal server|unexpected error/i.test(message)) {
    return "Ошибка серверной части форума. Данные не изменены. Повторите попытку.";
  }
  return message;
}

function createRequestKey() {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) throw new Error("Браузер не поддерживает безопасные запросы.");
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function commentTree(comments) {
  const byId = new Map(comments.map((comment) => [comment.id, { ...comment, replies: [] }]));
  const roots = [];
  for (const comment of byId.values()) {
    const parent = byId.get(comment.parentId);
    if (parent) parent.replies.push(comment);
    else roots.push(comment);
  }
  return roots;
}

function PrefixBadges({ prefixes = [] }) {
  if (!Array.isArray(prefixes) || prefixes.length === 0) return null;
  return (
    <span className="prefix-badges">
      {prefixes.map((prefix) => (
        <span className="prefix-badge" key={prefix.id} style={{ color: prefix.color, borderColor: prefix.color }}>
          {prefix.icon && <span aria-hidden="true">{prefix.icon}</span>}{prefix.name}
        </span>
      ))}
    </span>
  );
}

function CommentNode({ comment, onReply, onDelete, onReport, onOpenUser, busyCommentId, postingComment }) {
  return (
    <article className="comment-item">
      <div className="comment-avatar" aria-hidden="true">{comment.avatarUrl ? <img src={comment.avatarUrl} alt="" /> : (comment.author || "У").slice(0, 1).toUpperCase()}</div>
      <div className="comment-content">
        <div className="comment-heading"><button type="button" className="author-link" onClick={() => onOpenUser(comment.authorId)}><b>{comment.author || "Участник"}</b></button><PrefixBadges prefixes={comment.prefixes}/><time>{formatDate(comment.createdAt)}</time></div>
        <p>{comment.body}</p>
        <div className="comment-actions">
          <button type="button" disabled={postingComment} onClick={() => onReply(comment.id)}>Ответить</button>
          {comment.isMine
            ? <button type="button" disabled={postingComment || busyCommentId !== null} onClick={() => onDelete(comment.id)}>Удалить</button>
            : <button type="button" disabled={postingComment} onClick={() => onReport({ targetType: "comment", targetId: comment.id })}>Пожаловаться</button>}
        </div>
        {comment.replies.map((reply) => <CommentNode
          key={reply.id}
          comment={reply}
          onReply={onReply}
          onDelete={onDelete}
          onReport={onReport}
          onOpenUser={onOpenUser}
          busyCommentId={busyCommentId}
          postingComment={postingComment}
        />)}
      </div>
    </article>
  );
}

function App() {
  const [active, setActive] = useState("feed");
  const [themeChoice, setThemeChoice] = useState(() => localStorage.getItem("mellow-theme") || "system");
  const [authState, setAuthState] = useState("loading");
  const [authError, setAuthError] = useState("");
  const [authRetry, setAuthRetry] = useState(0);
  const [profileData, setProfileData] = useState(null);
  const [profileDraft, setProfileDraft] = useState({ displayName: "", username: "", bio: "" });
  const [profileError, setProfileError] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [collegeGroups, setCollegeGroups] = useState([]);
  const [collegeGroupsState, setCollegeGroupsState] = useState("idle");
  const [collegeGroupDraft, setCollegeGroupDraft] = useState("");
  const [collegeGroupSaving, setCollegeGroupSaving] = useState(false);
  const [collegeGroupError, setCollegeGroupError] = useState("");
  const [materialsData, setMaterialsData] = useState({ categories: [], total: 0, items: [] });
  const [materialsState, setMaterialsState] = useState("idle");
  const [materialsError, setMaterialsError] = useState("");
  const [reloadMaterials, setReloadMaterials] = useState(0);
  const [materialsQuery, setMaterialsQuery] = useState("");
  const [materialsCategory, setMaterialsCategory] = useState("");
  const [materialsPage, setMaterialsPage] = useState(0);
  const [materialComposerOpen, setMaterialComposerOpen] = useState(false);
  const [materialDraft, setMaterialDraft] = useState({ title: "", category: "", keywords: "", content: "" });
  const [materialSubmitting, setMaterialSubmitting] = useState(false);
  const [materialSubmitError, setMaterialSubmitError] = useState("");
  const [materialSubmitted, setMaterialSubmitted] = useState(false);
  const [feedMode, setFeedMode] = useState("all");
  const [publicUserId, setPublicUserId] = useState(null);
  const [publicProfile, setPublicProfile] = useState(null);
  const [publicProfileState, setPublicProfileState] = useState("idle");
  const [publicProfileError, setPublicProfileError] = useState("");
  const [publicProfilePosts, setPublicProfilePosts] = useState([]);
  const [profilePosts, setProfilePosts] = useState([]);
  const [socialList, setSocialList] = useState(null);
  const [socialListItems, setSocialListItems] = useState([]);
  const [socialListState, setSocialListState] = useState("idle");
  const [socialListError, setSocialListError] = useState("");
  const [followStatus, setFollowStatus] = useState("none");
  const [socialBusy, setSocialBusy] = useState(false);
  const [draftMediaUrl, setDraftMediaUrl] = useState(null);
  const [publicProfileReload, setPublicProfileReload] = useState(0);
  const [permissions, setPermissions] = useState(null);
  const [adminReports, setAdminReports] = useState([]);
  const [adminMaterialQueue, setAdminMaterialQueue] = useState([]);
  const [moderationLog, setModerationLog] = useState([]);
  const [adminState, setAdminState] = useState("idle");
  const [adminError, setAdminError] = useState("");
  const [notificationsData, setNotificationsData] = useState({ unreadCount: 0, items: [] });
  const [notificationsState, setNotificationsState] = useState("idle");
  const [notificationsError, setNotificationsError] = useState("");
  const [pollVoting, setPollVoting] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [followRequests, setFollowRequests] = useState([]);
  const [followRequestsError, setFollowRequestsError] = useState("");
  const [adminSections, setAdminSections] = useState([]);
  const [adminPrefixes, setAdminPrefixes] = useState([]);
  const [adminNewSection, setAdminNewSection] = useState("");
  const [adminNewPrefix, setAdminNewPrefix] = useState("");
  const [adminNewPrefixColor, setAdminNewPrefixColor] = useState("#5d7cf2");
  const [adminNewPrefixIcon, setAdminNewPrefixIcon] = useState("");
  const [adminNewPrefixOrder, setAdminNewPrefixOrder] = useState(0);
  const [adminPrefixEdits, setAdminPrefixEdits] = useState({});
  const [adminPrefixBusy, setAdminPrefixBusy] = useState(false);
  const [adminUserQuery, setAdminUserQuery] = useState("");
  const [adminUserResults, setAdminUserResults] = useState([]);
  const [adminUserSearchState, setAdminUserSearchState] = useState("idle");
  const [adminSelectedUser, setAdminSelectedUser] = useState(null);
  const [adminSelectedRole, setAdminSelectedRole] = useState("");
  const [adminUserBusy, setAdminUserBusy] = useState(false);
  const [adminUserError, setAdminUserError] = useState("");
  const [adminActionReason, setAdminActionReason] = useState("");
  const [adminPrefixDuration, setAdminPrefixDuration] = useState("0");
  const [feedItems, setFeedItems] = useState([]);
  const [feedState, setFeedState] = useState("idle");
  const [feedError, setFeedError] = useState("");
  const [reloadFeed, setReloadFeed] = useState(0);
  const [sections, setSections] = useState([]);
  const [sectionsState, setSectionsState] = useState("idle");
  const [sectionsError, setSectionsError] = useState("");
  const [reloadSections, setReloadSections] = useState(0);
  const [selectedSection, setSelectedSection] = useState("");
  const [query, setQuery] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftSection, setDraftSection] = useState("");
  const [draftPostType, setDraftPostType] = useState("post");
  const [draftPollOptions, setDraftPollOptions] = useState(["", ""]);
  const [postRequestKey, setPostRequestKey] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");
  const [busyActions, setBusyActions] = useState({});
  const [actionError, setActionError] = useState("");
  const [postId, setPostId] = useState(null);
  const [postReturnPage, setPostReturnPage] = useState("feed");
  const [selectedPost, setSelectedPost] = useState(null);
  const [postState, setPostState] = useState("idle");
  const [postError, setPostError] = useState("");
  const [reloadPost, setReloadPost] = useState(0);
  const [editingPost, setEditingPost] = useState(false);
  const [editDraft, setEditDraft] = useState("");
  const [editSection, setEditSection] = useState("");
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentRequestKey, setCommentRequestKey] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [commentError, setCommentError] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [busyCommentId, setBusyCommentId] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState("spam");
  const [reportStatus, setReportStatus] = useState("idle");
  const [reportError, setReportError] = useState("");
  const [reporting, setReporting] = useState(false);
  const inFlightActions = useRef(new Set());

  function acquireActionLock(key) {
    if (inFlightActions.current.has(key)) return false;
    inFlightActions.current.add(key);
    return true;
  }

  function releaseActionLock(key) {
    inFlightActions.current.delete(key);
  }

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      setAuthState("loading");
      setAuthError("");
      try {
        getTelegramWebApp();
        const profile = await callServerless("getProfile");
        const userPermissions = await callServerless("getUserPermissions");
        const notificationSummary = await callServerless("getNotifications", { limit: 1 });
        if (!cancelled) {
          setProfileData(profile);
          setPermissions(userPermissions);
          setNotificationsData((current) => ({ ...current, unreadCount: notificationSummary.unreadCount }));
          setProfileDraft({
            displayName: profile.displayName || "",
            username: profile.username || "",
            bio: profile.bio || "",
          });
          setCollegeGroupDraft(profile.collegeGroupId ? String(profile.collegeGroupId) : "");
          setThemeChoice(profile.theme || "system");
        }
        if (!cancelled) setAuthState("ready");
      } catch (error) {
        if (!cancelled) {
          setAuthError(errorMessage(error));
          setAuthState("error");
        }
      }
    }

    initialize();
    return () => {
      cancelled = true;
    };
  }, [authRetry]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const resolved = themeChoice === "system" ? (media.matches ? "dark" : "light") : themeChoice;
      document.documentElement.dataset.theme = resolved;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "dark" ? "#11151c" : "#f7f8fa");
      localStorage.setItem("mellow-theme", themeChoice);
    };
    applyTheme();
    media.addEventListener?.("change", applyTheme);
    return () => media.removeEventListener?.("change", applyTheme);
  }, [themeChoice]);

  useEffect(() => {
    const webApp = globalThis.Telegram?.WebApp;
    const backButton = webApp?.BackButton;
    if (!backButton) return undefined;

    const handleBack = () => {
      if (active === "post") setActive(postReturnPage);
      else if (["user", "admin", "notifications", "sections", "materials", "about", "faq"].includes(active)) setActive("feed");
      else if (active === "saved") setActive("feed");
      else setActive("feed");
    };

    if (active === "feed") backButton.hide();
    else {
      backButton.show();
      backButton.onClick(handleBack);
    }

    return () => backButton.offClick?.(handleBack);
  }, [active, postReturnPage]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (socialList) setSocialList(null);
      else if (reportTarget) setReportTarget(null);
      else if (materialComposerOpen && !materialSubmitting) setMaterialComposerOpen(false);
      else if (composerOpen && !publishing) setComposerOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [composerOpen, materialComposerOpen, materialSubmitting, publishing, reportTarget, socialList]);

  useEffect(() => {
    if (authState !== "ready" || !["feed", "saved"].includes(active)) return undefined;
    let cancelled = false;

    async function loadFeed() {
      setFeedState("loading");
      setFeedError("");
      try {
        const result = active === "saved"
          ? await callServerless("getBookmarks")
          : await callServerless("getFeed", selectedSection
            ? { scope: "section", section: selectedSection }
            : { scope: feedMode });
        if (cancelled) return;
        setFeedItems(result);
        setFeedState("loaded");
      } catch (error) {
        if (cancelled) return;
        setFeedError(errorMessage(error));
        setFeedState("error");
      }
    }

    loadFeed();
    return () => {
      cancelled = true;
    };
  }, [authState, active, selectedSection, feedMode, reloadFeed]);

  useEffect(() => {
    if (authState !== "ready" || active !== "sections") return undefined;
    let cancelled = false;
    setSectionsState("loading");
    setSectionsError("");
    callServerless("getSections")
      .then((result) => {
        if (cancelled) return;
        setSections(result);
        setSectionsState("loaded");
      })
      .catch((error) => {
        if (cancelled) return;
        setSectionsError(errorMessage(error));
        setSectionsState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [authState, active, reloadSections]);

  useEffect(() => {
    if (authState !== "ready" || active !== "post" || !postId) return undefined;
    let cancelled = false;
    setPostState("loading");
    setPostError("");
    callServerless("getPost", { postId })
      .then((result) => {
        if (cancelled) return;
        setSelectedPost(result);
        setPostState("loaded");
      })
      .catch((error) => {
        if (cancelled) return;
        setPostError(errorMessage(error));
        setPostState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [authState, active, postId, reloadPost]);

  useEffect(() => {
    if (authState !== "ready" || active !== "user" || !publicUserId) return undefined;
    let cancelled = false;
    setPublicProfileState("loading");
    setPublicProfileError("");
    setPublicProfilePosts([]);
    Promise.all([
      callServerless("getUserProfile", { userId: publicUserId }),
      callServerless("getFollowStatus", { userId: publicUserId }),
      callServerless("getFeed", { scope: "author", userId: publicUserId, limit: 20 }),
    ]).then(([profile, status, posts]) => {
      if (cancelled) return;
      setPublicProfile(profile);
      setFollowStatus(status.status);
      setPublicProfilePosts(posts);
      setPublicProfileState("loaded");
    }).catch((error) => {
      if (cancelled) return;
      setPublicProfileError(errorMessage(error));
      setPublicProfileState("error");
    });
    return () => {
      cancelled = true;
    };
  }, [authState, active, publicUserId, publicProfileReload]);

  useEffect(() => {
    if (authState !== "ready" || active !== "profile" || !profileData?.userId) return undefined;
    let cancelled = false;
    callServerless("getFeed", { scope: "author", userId: profileData.userId, limit: 20 })
      .then((posts) => {
        if (!cancelled) setProfilePosts(posts);
      })
      .catch(() => {
        if (!cancelled) setProfilePosts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authState, active, profileData?.userId, reloadFeed]);

  useEffect(() => {
    if (authState !== "ready" || active !== "admin") return undefined;
    let cancelled = false;
    setAdminState("loading");
    setAdminError("");
    Promise.all([
      callServerless("getReports", { status: "pending", limit: 50 }),
      permissions?.canModerate ? callServerless("getStudyMaterialQueue", {}) : Promise.resolve([]),
      permissions?.canViewAudit ? callServerless("getModerationLog", { limit: 50 }) : Promise.resolve([]),
      permissions?.canAdministrate ? callServerless("getSections", {}) : Promise.resolve([]),
      permissions?.canManagePrefixes ? callServerless("getPrefixes", {}) : Promise.resolve([]),
    ]).then(([reports, materialQueue, log, sections, prefixes]) => {
      if (cancelled) return;
      setAdminReports(reports);
      setAdminMaterialQueue(materialQueue);
      setModerationLog(log);
      setAdminSections(sections);
      setAdminPrefixes(prefixes);
      setAdminState("loaded");
    }).catch((error) => {
      if (cancelled) return;
      setAdminError(errorMessage(error));
      setAdminState("error");
    });
    return () => {
      cancelled = true;
    };
  }, [authState, active, permissions]);

  useEffect(() => {
    if (authState !== "ready" || active !== "notifications") return undefined;
    let cancelled = false;
    setNotificationsState("loading");
    setNotificationsError("");
    callServerless("getNotifications", { limit: 50 })
      .then((result) => {
        if (cancelled) return;
        setNotificationsData(result);
        setNotificationsState("loaded");
      })
      .catch((error) => {
        if (cancelled) return;
        setNotificationsError(errorMessage(error));
        setNotificationsState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [authState, active]);

  useEffect(() => {
    if (authState !== "ready" || active !== "profile") return undefined;
    let cancelled = false;
    setFollowRequestsError("");
    setCollegeGroupsState("loading");
    callServerless("getCollegeGroups")
      .then((groups) => {
        if (cancelled) return;
        setCollegeGroups(groups);
        setCollegeGroupsState("loaded");
      })
      .catch((error) => {
        if (cancelled) return;
        setCollegeGroupsState("error");
        setCollegeGroupError(errorMessage(error));
      });
    callServerless("getFollowRequests", {}).then((requests) => {
      if (!cancelled) setFollowRequests(requests);
    }).catch((error) => {
      if (!cancelled) setFollowRequestsError(errorMessage(error));
    });
    return () => {
      cancelled = true;
    };
  }, [authState, active]);

  useEffect(() => {
    if (authState !== "ready" || active !== "materials") return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setMaterialsState("loading");
      setMaterialsError("");
      callServerless("getStudyMaterials", {
        query: materialsQuery,
        category: materialsCategory || undefined,
        limit: 50,
        offset: materialsPage * 50,
      }).then((result) => {
        if (cancelled) return;
        setMaterialsData(result);
        setMaterialsState("loaded");
      }).catch((error) => {
        if (cancelled) return;
        setMaterialsError(errorMessage(error));
        setMaterialsState("error");
      });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authState, active, materialsQuery, materialsCategory, materialsPage, reloadMaterials]);

  const visiblePosts = useMemo(() => feedItems.filter((post) => (
    `${post.body} ${post.section || ""}`.toLowerCase().includes(query.toLowerCase())
  )), [feedItems, query]);

  function openPost(id) {
    setPostReturnPage(active === "saved" ? "saved" : "feed");
    setPostId(id);
    setSelectedPost(null);
    setEditingPost(false);
    setConfirmDeletePost(false);
    setCommentDraft("");
    setCommentRequestKey("");
    setReplyTo(null);
    setActive("post");
  }

  function openUser(userId) {
    if (!userId) return;
    setPublicUserId(userId);
    setPublicProfile(null);
    setActive("user");
  }

  async function openSocialList(kind, userId) {
    if (!userId) return;
    setSocialList(kind);
    setSocialListItems([]);
    setSocialListError("");
    setSocialListState("loading");
    try {
      const items = await callServerless(kind === "followers" ? "getFollowers" : "getFollowing", { userId });
      setSocialListItems(items);
      setSocialListState("loaded");
    } catch (error) {
      setSocialListError(errorMessage(error));
      setSocialListState("error");
    }
  }

  function openComposer() {
    setPublishError("");
    setComposerOpen(true);
  }

  function selectNavItem(id) {
    if (id === "create") {
      openComposer();
      return;
    }
    setActive(id);
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (profileSaving) return;
    setProfileSaving(true);
    setProfileError("");
    try {
      const updated = await callServerless("updateProfile", {
        ...profileDraft,
        profileVisibility: profileData.profileVisibility,
        followMode: profileData.followMode,
        followersVisibility: profileData.followersVisibility,
        followingVisibility: profileData.followingVisibility,
        theme: themeChoice,
        notificationsFollows: profileData.notificationsFollows,
        notificationsReplies: profileData.notificationsReplies,
        notificationsMentions: profileData.notificationsMentions,
        notificationsReactions: profileData.notificationsReactions,
      });
      setProfileData((current) => ({ ...current, ...updated }));
    } catch (error) {
      setProfileError(errorMessage(error));
    } finally {
      setProfileSaving(false);
    }
  }

  async function saveCollegeGroup() {
    if (collegeGroupSaving) return;
    setCollegeGroupSaving(true);
    setCollegeGroupError("");
    try {
      const result = await callServerless("setCollegeGroup", {
        groupId: collegeGroupDraft ? Number(collegeGroupDraft) : null,
      });
      setProfileData((current) => ({
        ...current,
        collegeGroupId: result.groupId,
        collegeGroupName: result.groupName,
      }));
    } catch (error) {
      setCollegeGroupError(errorMessage(error));
    } finally {
      setCollegeGroupSaving(false);
    }
  }

  async function submitStudyMaterial(event) {
    event.preventDefault();
    if (materialSubmitting) return;
    setMaterialSubmitting(true);
    setMaterialSubmitError("");
    try {
      await callServerless("submitStudyMaterial", materialDraft);
      setMaterialDraft({ title: "", category: "", keywords: "", content: "" });
      setMaterialSubmitted(true);
      setMaterialComposerOpen(false);
    } catch (error) {
      setMaterialSubmitError(errorMessage(error));
    } finally {
      setMaterialSubmitting(false);
    }
  }

  async function moderateStudyMaterial(materialId, status) {
    setAdminError("");
    try {
      await callServerless("moderateStudyMaterial", { materialId, status });
      setAdminMaterialQueue((current) => current.filter((item) => item.id !== materialId));
      if (status === "approved" && active === "materials") {
        setMaterialsState("idle");
      }
    } catch (error) {
      setAdminError(errorMessage(error));
    }
  }

  async function uploadAvatar(file) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProfileError("Допустимые форматы: JPEG, PNG или WebP.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setProfileError("Файл аватара не должен быть больше 8 МБ.");
      return;
    }
    setAvatarBusy(true);
    setProfileError("");
    try {
      const dataUrl = await resizeImageFile(file, 512, MAX_AVATAR_DATA_URL_LENGTH);
      const result = await callServerless("uploadAvatar", { dataUrl });
      setProfileData((current) => ({ ...current, avatarUrl: result.avatarUrl }));
    } catch (error) {
      setProfileError(errorMessage(error));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function deleteAvatar() {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setProfileError("");
    try {
      await callServerless("deleteAvatar", {});
      setProfileData((current) => ({ ...current, avatarUrl: null }));
    } catch (error) {
      setProfileError(errorMessage(error));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function resolveFollowRequest(userId, accept) {
    setFollowRequestsError("");
    try {
      await callServerless(accept ? "acceptFollowRequest" : "rejectFollowRequest", { userId });
      setFollowRequests((current) => current.filter((request) => request.userId !== userId));
    } catch (error) {
      setFollowRequestsError(errorMessage(error));
    }
  }

  async function createManagedSection(event) {
    event.preventDefault();
    if (!adminNewSection.trim()) return;
    try {
      await callServerless("createSection", { name: adminNewSection.trim(), description: "" });
      setAdminNewSection("");
      const sections = await callServerless("getSections", {});
      setAdminSections(sections);
    } catch (error) {
      setAdminError(errorMessage(error));
    }
  }

  async function createManagedPrefix(event) {
    event.preventDefault();
    if (!adminNewPrefix.trim()) return;
    setAdminPrefixBusy(true);
    setAdminError("");
    try {
      const created = await callServerless("createPrefix", {
        name: adminNewPrefix.trim(),
        color: adminNewPrefixColor,
        icon: adminNewPrefixIcon.trim() || null,
        sortOrder: Number(adminNewPrefixOrder),
      });
      setAdminNewPrefix("");
      setAdminNewPrefixColor("#5d7cf2");
      setAdminNewPrefixIcon("");
      setAdminNewPrefixOrder(adminPrefixes.length + 1);
      const prefixes = await callServerless("getPrefixes", {});
      setAdminPrefixes(prefixes);
      setAdminPrefixEdits((current) => {
        const next = { ...current };
        delete next[created.id];
        return next;
      });
    } catch (error) {
      setAdminError(errorMessage(error));
    } finally {
      setAdminPrefixBusy(false);
    }
  }

  function editManagedPrefix(prefixId, field, value) {
    setAdminPrefixEdits((current) => ({
      ...current,
      [prefixId]: { ...current[prefixId], [field]: value },
    }));
  }

  async function saveManagedPrefix(event, prefix) {
    event.preventDefault();
    const edited = { ...prefix, ...adminPrefixEdits[prefix.id] };
    setAdminPrefixBusy(true);
    setAdminError("");
    try {
      const updated = await callServerless("updatePrefix", {
        prefixId: prefix.id,
        name: edited.name,
        color: edited.color,
        icon: edited.icon || null,
        sortOrder: Number(edited.sortOrder),
        active: Boolean(edited.active),
        reason: adminActionReason.trim() || undefined,
      });
      setAdminPrefixes((current) => current.map((item) => item.id === prefix.id ? updated : item));
      setAdminPrefixEdits((current) => {
        const next = { ...current };
        delete next[prefix.id];
        return next;
      });
    } catch (error) {
      setAdminError(errorMessage(error));
    } finally {
      setAdminPrefixBusy(false);
    }
  }

  async function searchManagedUsers(event) {
    event.preventDefault();
    const query = adminUserQuery.trim().replace(/^@/, "");
    setAdminUserError("");
    if (query.length < 2) {
      setAdminUserError("Введите минимум 2 символа username или никнейма.");
      return;
    }
    setAdminUserSearchState("loading");
    setAdminSelectedUser(null);
    try {
      const users = await callServerless("searchUsers", { query });
      setAdminUserResults(users);
      setAdminUserSearchState("loaded");
      if (users.length === 0) setAdminUserError("Пользователи не найдены.");
    } catch (error) {
      setAdminUserSearchState("error");
      setAdminUserError(errorMessage(error));
    }
  }

  function updateManagedUser(userId, update) {
    setAdminSelectedUser((current) => current?.userId === userId ? { ...current, ...update } : current);
    setAdminUserResults((current) => current.map((user) => user.userId === userId
      ? { ...user, ...update }
      : user));
  }

  async function saveManagedRole() {
    if (!adminSelectedUser || !permissions?.canManageRoles) return;
    setAdminUserBusy(true);
    setAdminUserError("");
    try {
      const result = await callServerless("assignRole", {
        userId: adminSelectedUser.userId,
        role: adminSelectedRole,
        reason: adminActionReason.trim() || undefined,
      });
      updateManagedUser(result.userId, { role: result.role });
    } catch (error) {
      setAdminUserError(errorMessage(error));
    } finally {
      setAdminUserBusy(false);
    }
  }

  async function toggleManagedPrefix(prefix) {
    if (!adminSelectedUser || adminSelectedUser.userId === profileData?.userId) return;
    const assigned = adminSelectedUser.prefixes.some((item) => item.id === prefix.id);
    setAdminUserBusy(true);
    setAdminUserError("");
    try {
      await callServerless(assigned ? "removePrefix" : "assignPrefix", {
        userId: adminSelectedUser.userId,
        prefixId: prefix.id,
        expiresInDays: Number(adminPrefixDuration),
        reason: adminActionReason.trim() || undefined,
      });
      const nextPrefixes = assigned
        ? adminSelectedUser.prefixes.filter((item) => item.id !== prefix.id)
        : [...adminSelectedUser.prefixes, prefix];
      updateManagedUser(adminSelectedUser.userId, { prefixes: nextPrefixes });
    } catch (error) {
      setAdminUserError(errorMessage(error));
    } finally {
      setAdminUserBusy(false);
    }
  }

  async function resolveReport(reportId, resolution) {
    try {
      await callServerless("resolveReport", {
        reportId,
        resolution,
        reason: resolution === "closed" ? "Жалоба рассмотрена и закрыта." : "Контент или аккаунт рассмотрен модерацией.",
      });
      setAdminReports((current) => current.filter((report) => report.id !== reportId));
    } catch (error) {
      setAdminError(errorMessage(error));
    }
  }

  async function changeFollow() {
    if (!publicProfile || socialBusy) return;
    setSocialBusy(true);
    try {
      let result;
      if (followStatus === "following") {
        result = await callServerless("unfollowUser", { userId: publicProfile.userId });
      } else if (followStatus === "pending") {
        result = await callServerless("cancelFollowRequest", { userId: publicProfile.userId });
      } else {
        result = await callServerless("followUser", { userId: publicProfile.userId });
      }
      setFollowStatus(result.status);
    } catch (error) {
      setPublicProfileError(errorMessage(error));
    } finally {
      setSocialBusy(false);
    }
  }

  async function changeBlock() {
    if (!publicProfile || socialBusy) return;
    setSocialBusy(true);
    try {
      const result = followStatus === "blocked"
        ? await callServerless("unblockUser", { userId: publicProfile.userId })
        : await callServerless("blockUser", { userId: publicProfile.userId });
      setFollowStatus(result.status);
    } catch (error) {
      setPublicProfileError(errorMessage(error));
    } finally {
      setSocialBusy(false);
    }
  }

  async function markNotificationRead(notificationId = null) {
    try {
      await callServerless("markNotificationRead", notificationId
        ? { notificationId }
        : { all: true });
      setNotificationsData((current) => ({
        unreadCount: notificationId
          ? Math.max(0, current.unreadCount - (current.items.find((item) => item.id === notificationId)?.read ? 0 : 1))
          : 0,
        items: notificationId
          ? current.items.map((item) => item.id === notificationId ? { ...item, read: true } : item)
          : current.items.map((item) => ({ ...item, read: true })),
      }));
    } catch (error) {
      setNotificationsError(errorMessage(error));
    }
  }

  async function voteInPoll(postId, optionId) {
    if (pollVoting) return;
    setPollVoting(true);
    try {
      await callServerless("voteInPoll", { postId, optionId });
      setReloadPost((value) => value + 1);
    } catch (error) {
      setPostError(errorMessage(error));
    } finally {
      setPollVoting(false);
    }
  }

  async function sharePost(post) {
    const shareData = {
      title: "Mellow Forum",
      text: post.body.slice(0, 500),
      url: `${window.location.origin}${window.location.pathname}#post-${post.id}`,
    };
    try {
      if (navigator.share) await navigator.share(shareData);
      else if (navigator.clipboard) await navigator.clipboard.writeText(shareData.url);
    } catch (error) {
      if (error?.name !== "AbortError") setActionError(errorMessage(error));
    }
  }

  function openNotification(notification) {
    if (!notification.read) markNotificationRead(notification.id);
    if (notification.targetType === "post" && notification.targetId) {
      openPost(notification.targetId);
    }
  }

  async function publishPost(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || body.length > POST_LIMIT || publishing || !acquireActionLock("publish")) return;
    const section = draftSection.trim();
    setPublishing(true);
    setPublishError("");
    try {
      const requestKey = postRequestKey || createRequestKey();
      if (!postRequestKey) setPostRequestKey(requestKey);
      const created = await callServerless("createPost", {
        body,
        section: section || null,
        requestKey,
        postType: draftPostType,
        pollOptions: draftPostType === "poll" ? draftPollOptions : undefined,
        mediaUrl: draftMediaUrl,
      });
      setFeedItems((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setProfilePosts((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setReloadFeed((value) => value + 1);
      setDraft("");
      setDraftSection("");
      setDraftPostType("post");
      setDraftPollOptions(["", ""]);
      setDraftMediaUrl(null);
      setPostRequestKey("");
      setComposerOpen(false);
      setSelectedSection(section);
      setActive("feed");
      setFeedState("loaded");
      setReloadSections((value) => value + 1);
    } catch (error) {
      setPublishError(errorMessage(error));
    } finally {
      setPublishing(false);
      releaseActionLock("publish");
    }
  }

  async function updatePostAction(post, action) {
    const isReaction = action === "reaction";
    const currentState = isReaction ? post.likedByMe : post.bookmarkedByMe;
    const endpoint = isReaction
      ? (currentState ? "removeReaction" : "addReaction")
      : (currentState ? "removeBookmark" : "addBookmark");
    const key = `${post.id}:${action}`;
    if (!acquireActionLock(key)) return;
    setBusyActions((current) => ({ ...current, [key]: true }));
    setActionError("");
    try {
      const result = await callServerless(endpoint, { postId: post.id });
      const updatedItems = (items) => items.flatMap((item) => {
        if (item.id !== post.id) return [item];
        const nextState = isReaction ? result.reacted : result.bookmarked;
        if (!isReaction && active === "saved" && !nextState) return [];
        return [{
          ...item,
          ...(isReaction
            ? {
                likedByMe: nextState,
                likes: Math.max(0, (item.likes ?? 0) + (nextState === item.likedByMe ? 0 : nextState ? 1 : -1)),
              }
            : { bookmarkedByMe: nextState }),
        }];
      });
      setFeedItems(updatedItems);
      setSelectedPost((current) => current?.id === post.id
        ? updatedItems([current])[0] ?? current
        : current);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusyActions((current) => ({ ...current, [key]: false }));
      releaseActionLock(key);
    }
  }

  function beginEditing() {
    setEditDraft(selectedPost.body);
    setEditSection(selectedPost.section || "");
    setEditError("");
    setEditingPost(true);
  }

  async function savePostEdit(event) {
    event.preventDefault();
    const body = editDraft.trim();
    if (!body || body.length > POST_LIMIT || savingEdit || !acquireActionLock("postMutation")) return;
    setSavingEdit(true);
    setEditError("");
    try {
      const updated = await callServerless("updatePost", {
        postId: selectedPost.id,
        body,
        section: editSection.trim() || null,
      });
      setSelectedPost((current) => ({ ...current, ...updated }));
      setFeedItems((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      setProfilePosts((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      setEditingPost(false);
      setReloadSections((value) => value + 1);
    } catch (error) {
      setEditError(errorMessage(error));
    } finally {
      setSavingEdit(false);
      releaseActionLock("postMutation");
    }
  }

  async function deleteSelectedPost() {
    if (!selectedPost || deletingPost || !acquireActionLock("postMutation")) return;
    setDeletingPost(true);
    setActionError("");
    try {
      await callServerless("deletePost", { postId: selectedPost.id });
      setFeedItems((current) => current.filter((item) => item.id !== selectedPost.id));
      setProfilePosts((current) => current.filter((item) => item.id !== selectedPost.id));
      setSelectedPost(null);
      setConfirmDeletePost(false);
      setActive(postReturnPage);
      setReloadSections((value) => value + 1);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setDeletingPost(false);
      releaseActionLock("postMutation");
    }
  }

  async function submitComment(event) {
    event.preventDefault();
    const body = commentDraft.trim();
    if (!selectedPost || !body || body.length > COMMENT_LIMIT || postingComment || !acquireActionLock("createComment")) return;
    setPostingComment(true);
    setCommentError("");
    try {
      const requestKey = commentRequestKey || createRequestKey();
      if (!commentRequestKey) setCommentRequestKey(requestKey);
      const created = await callServerless("createComment", {
        postId: selectedPost.id,
        body,
        parentId: replyTo,
        requestKey,
      });
      const alreadyDisplayed = selectedPost.commentItems.some((comment) => comment.id === created.id);
      setSelectedPost((current) => {
        const alreadyPresent = current.commentItems.some((comment) => comment.id === created.id);
        return {
          ...current,
          comments: current.comments + (alreadyPresent ? 0 : 1),
          commentItems: alreadyPresent ? current.commentItems : [...current.commentItems, created],
        };
      });
      if (!alreadyDisplayed) {
        setFeedItems((current) => current.map((item) => item.id === selectedPost.id
          ? { ...item, comments: item.comments + 1 }
          : item));
      }
      setCommentDraft("");
      setReplyTo(null);
    } catch (error) {
      setCommentError(errorMessage(error));
    } finally {
      setPostingComment(false);
      releaseActionLock("createComment");
    }
  }

  async function deleteComment(commentId) {
    const lockKey = "deleteComment";
    if (!acquireActionLock(lockKey)) return;
    setBusyCommentId(commentId);
    setCommentError("");
    try {
      await callServerless("deleteComment", { commentId });
      setSelectedPost((current) => ({
        ...current,
        comments: Math.max(0, current.comments - 1),
        commentItems: current.commentItems
          .filter((item) => item.id !== commentId)
          .map((item) => item.parentId === commentId ? { ...item, parentId: null } : item),
      }));
      setFeedItems((current) => current.map((item) => item.id === selectedPost.id
        ? { ...item, comments: Math.max(0, item.comments - 1) }
        : item));
    } catch (error) {
      setCommentError(errorMessage(error));
    } finally {
      setBusyCommentId(null);
      releaseActionLock(lockKey);
    }
  }

  function openReport(target) {
    setReportTarget(target);
    setReportReason("spam");
    setReportStatus("idle");
    setReportError("");
  }

  async function submitReport(event) {
    event.preventDefault();
    if (!reportTarget || reporting || !acquireActionLock("report")) return;
    setReporting(true);
    setReportError("");
    try {
      const result = await callServerless("reportContent", { ...reportTarget, reason: reportReason });
      setReportStatus(result.reported ? "submitted" : "duplicate");
    } catch (error) {
      setReportError(errorMessage(error));
    } finally {
      setReporting(false);
      releaseActionLock("report");
    }
  }

  const pageTitle = {
    feed: "Новости",
    sections: "Разделы",
    materials: "Учебные материалы",
    saved: "Закладки",
    profile: "Анонимность",
    notifications: "Уведомления",
    about: "О Mellow",
    faq: "Частые вопросы",
    post: "Публикация",
    admin: "Администрирование",
    user: "Профиль",
  }[active] || "Форум";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">m</span><span>Mellow</span></div>
        {active !== "materials" && <div className="topbar-search"><Search size={17}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск по публикациям" aria-label="Поиск по публикациям"/></div>}
        <button className="icon-button notification-button" aria-label="Уведомления" title="Уведомления" onClick={() => setActive("notifications")}><Bell size={20}/>{notificationsData.unreadCount > 0 && <span className="notification-badge">{notificationsData.unreadCount > 99 ? "99+" : notificationsData.unreadCount}</span>}</button>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <button className="side-profile" onClick={() => setActive("profile")}>
            {profileData?.avatarUrl
              ? <img className="profile-avatar" src={profileData.avatarUrl} alt="" />
              : <span className="anonymous-avatar" aria-hidden="true">{(profileData?.displayName || "У").slice(0, 1).toUpperCase()}</span>}
            <div><b>{profileData?.displayName || "Участник"}</b><span>@{profileData?.username || "загрузка"}</span></div>
            <ChevronDown size={16}/>
          </button>
          <nav className="side-nav">
            {navItems.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${active === id ? "active" : ""} ${id === "create" ? "nav-create" : ""}`} onClick={() => selectNavItem(id)}><Icon size={19}/>{label}</button>)}
          </nav>
          <div className="sidebar-caption">ИНФОРМАЦИЯ</div>
          <button className="nav-item" onClick={() => setActive("about")}><Info size={19}/>О проекте</button>
          <button className="nav-item" onClick={() => setActive("faq")}><MessageCircle size={19}/>FAQ и правила</button>
          <div className="sidebar-note">Mellow Forum<br/><span>Новое независимое направление сети Mellow.</span></div>
        </aside>

        <main className="content">
          <div className="page-heading">
            <div>{active === "post" && <button className="back-button" onClick={() => setActive(postReturnPage)}><ArrowLeft size={17}/> Назад</button>}<h1>{pageTitle}</h1><p>Публично анонимное общение</p></div>
            {active === "feed" && <button className="primary-button" onClick={openComposer}><Plus size={18}/> Создать запись</button>}
          </div>

          {authState === "loading" ? (
            <section className="panel state-panel" role="status">Подключаем Mini App…</section>
          ) : authState === "error" ? (
            <section className="panel state-panel" role="alert"><p>{authError}</p><button className="primary-button" onClick={() => setAuthRetry((value) => value + 1)}>Повторить</button></section>
          ) : active === "about" ? (
            <section className="panel about-panel">
              <div className="about-mark">m</div>
              <h2>Mellow — сеть самостоятельных проектов</h2>
              <p>Mellow объединяет отдельные проекты с разными задачами. Каждый проект развивается в своём направлении и не обязан использовать общую базу или серверную логику другого проекта.</p>
              <h3>Независимые направления</h3>
              <p>Telegram-бот расписания — один из существующих проектов сети; он работает примерно год. Mellow Forum — новое направление, которое сейчас разрабатывается как самостоятельный анонимный форум.</p>
              <h3>Для чего нужен форум</h3>
              <p>Форум предназначен для публикаций, комментариев и обсуждений. Он использует собственную серверную часть Telegram Serverless и отдельную базу данных; с базой расписания он не связан.</p>
              <p>Мы не указываем неподтверждённую дату основания сети, количество пользователей или другие сведения, которых нет в материалах проекта.</p>
              <button className="secondary-button" onClick={() => setActive("faq")}>Частые вопросы и правила</button>
            </section>
          ) : active === "faq" ? (
            <section className="panel faq-panel">
              <h2>Частые вопросы</h2>
              <p className="muted">О проекте, приватности и использовании форума.</p>
              {faqItems.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
              <button className="text-button" onClick={() => setActive("about")}>О Mellow</button>
            </section>
          ) : active === "profile" ? (
            <section className="panel profile-panel">
              {profileData?.avatarUrl
                ? <img className="profile-avatar profile-avatar--large" src={profileData.avatarUrl} alt="" />
                : <span className="anonymous-avatar anonymous-avatar--large" aria-hidden="true">{(profileData?.displayName || "У").slice(0, 1).toUpperCase()}</span>}
              <h2>{profileData?.displayName || "Участник"}</h2>
              <PrefixBadges prefixes={profileData?.prefixes}/>
              <p className="profile-username">@{profileData?.username || "загрузка"}</p>
              {profileData?.bio && <p className="profile-bio">{profileData.bio}</p>}
              <div className="college-group-picker">
                <label htmlFor="college-group">Моя учебная группа</label>
                {collegeGroupsState === "loading" ? <p className="muted">Загружаем каталог групп…</p>
                  : collegeGroupsState === "error" ? <p className="error-message" role="alert">{collegeGroupError}</p>
                  : <>
                    <select id="college-group" value={collegeGroupDraft} onChange={(event) => setCollegeGroupDraft(event.target.value)}>
                      <option value="">Не выбрана</option>
                      {collegeGroups.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.course} курс</option>)}
                    </select>
                    <button type="button" className="secondary-button" disabled={collegeGroupSaving || collegeGroupDraft === String(profileData?.collegeGroupId || "")} onClick={saveCollegeGroup}>
                      {collegeGroupSaving ? "Сохраняем…" : "Сохранить группу"}
                    </button>
                    <a className="text-button college-bot-link" href={`https://t.me/mellowagent${profileData?.collegeGroupId ? `?start=group_${profileData.collegeGroupId}` : ""}`} target="_blank" rel="noreferrer">
                      Открыть расписание в основном боте
                    </a>
                  </>}
                {collegeGroupError && collegeGroupsState !== "error" && <p className="error-message" role="alert">{collegeGroupError}</p>}
              </div>
              <div className="profile-stats" aria-label="Статистика профиля">
                <button type="button" onClick={() => setProfilePosts((current) => current)}><b>{profileData?.stats?.posts ?? profilePosts.length}</b><span>публикаций</span></button>
                <button type="button" onClick={() => openSocialList("followers", profileData.userId)}><b>{profileData?.stats?.followers ?? 0}</b><span>подписчиков</span></button>
                <button type="button" onClick={() => openSocialList("following", profileData.userId)}><b>{profileData?.stats?.following ?? 0}</b><span>подписок</span></button>
              </div>
              {profilePosts.length > 0 && <div className="profile-post-preview">
                <h3>Недавние публикации</h3>
                {profilePosts.slice(0, 3).map((post) => <button type="button" key={post.id} onClick={() => openPost(post.id)}>
                  <span>{post.body.replace(/\s+/g, " ").slice(0, 110) || "Публикация"}</span>
                  <time>{formatDate(post.createdAt)}</time>
                </button>)}
              </div>}
              <div className="avatar-editor">
                <label className="secondary-button">{avatarBusy ? "Обрабатываем…" : "Загрузить аватар"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarBusy} onChange={(event) => uploadAvatar(event.target.files?.[0])}/>
                </label>
                {profileData?.avatarUrl && <button type="button" className="text-button" disabled={avatarBusy} onClick={deleteAvatar}>Удалить аватар</button>}
              </div>
              <form className="profile-form" onSubmit={saveProfile}>
                <label>Никнейм<input maxLength={40} value={profileDraft.displayName} onChange={(event) => setProfileDraft((current) => ({ ...current, displayName: event.target.value }))}/></label>
                <label>Username<input maxLength={24} value={profileDraft.username} onChange={(event) => setProfileDraft((current) => ({ ...current, username: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") }))}/></label>
                <label>Описание<textarea maxLength={300} value={profileDraft.bio} onChange={(event) => setProfileDraft((current) => ({ ...current, bio: event.target.value }))}/></label>
                {profileError && <p className="error-message" role="alert">{profileError}</p>}
                <button className="primary-button" disabled={profileSaving}>{profileSaving ? "Сохраняем…" : "Сохранить профиль"}</button>
              </form>
              <div className="theme-picker" aria-label="Оформление">
                {[["light", Sun, "Светлая"], ["dark", Moon, "Тёмная"], ["system", Monitor, "Системная"]].map(([id, Icon, label]) => (
                  <button type="button" key={id} className={themeChoice === id ? "theme-option active" : "theme-option"} onClick={() => setThemeChoice(id)}><Icon size={17}/>{label}</button>
                ))}
              </div>
              <div className="privacy-picker">
                <label>Приватность профиля
                  <select value={profileData?.profileVisibility || "public"} onChange={(event) => setProfileData((current) => ({ ...current, profileVisibility: event.target.value }))}>
                    <option value="public">Открытый</option>
                    <option value="followers">Только подписчики</option>
                    <option value="private">Закрытый</option>
                  </select>
                </label>
                <label>Подписки
                  <select value={profileData?.followMode || "open"} onChange={(event) => setProfileData((current) => ({ ...current, followMode: event.target.value }))}>
                    <option value="open">Открытые</option>
                    <option value="requested">По запросу</option>
                    <option value="closed">Закрытые</option>
                  </select>
                </label>
              </div>
              <div className="notification-settings">
                {[
                  ["notificationsFollows", "Подписки"],
                  ["notificationsReplies", "Комментарии и ответы"],
                  ["notificationsMentions", "Упоминания"],
                  ["notificationsReactions", "Реакции"],
                ].map(([field, label]) => <label key={field}>
                  <input type="checkbox" checked={profileData?.[field] !== false} onChange={(event) => setProfileData((current) => ({ ...current, [field]: event.target.checked }))}/>
                  {label}
                </label>)}
              </div>
              {followRequestsError && <p className="error-message" role="alert">{followRequestsError}</p>}
              {followRequests.length > 0 && <div className="follow-request-list">
                <h3>Запросы на подписку</h3>
                {followRequests.map((request) => <div className="follow-request-row" key={request.userId}>
                  <span>{request.displayName}</span>
                  <small>@{request.username}</small>
                  <button type="button" className="primary-button" onClick={() => resolveFollowRequest(request.userId, true)}>Принять</button>
                  <button type="button" className="secondary-button" onClick={() => resolveFollowRequest(request.userId, false)}>Отклонить</button>
                </div>)}
              </div>}
              <div className="profile-links"><button className="secondary-button" onClick={() => setActive("about")}>О Mellow</button><button className="secondary-button" onClick={() => setActive("faq")}>FAQ и правила</button></div>
              {(permissions?.canModerate || permissions?.canAdministrate) && <button className="admin-entry" onClick={() => setActive("admin")}><Shield size={18}/>Административная панель</button>}
            </section>
          ) : active === "user" ? (
            <section className="panel public-profile-panel">
              {publicProfileState === "loading" ? <p role="status" className="muted">Загружаем профиль…</p>
                : publicProfileState === "error" ? <div className="state-error" role="alert"><p>{publicProfileError}</p><button className="secondary-button" onClick={() => setPublicProfileReload((value) => value + 1)}>Повторить</button></div>
                : publicProfile && <>
                  {publicProfile.avatarUrl
                    ? <img className="profile-avatar profile-avatar--large" src={publicProfile.avatarUrl} alt="" />
                    : <span className="anonymous-avatar anonymous-avatar--large" aria-hidden="true">{publicProfile.displayName.slice(0, 1).toUpperCase()}</span>}
                  <h2>{publicProfile.displayName}</h2>
                  <PrefixBadges prefixes={publicProfile.prefixes}/>
                  <p className="profile-username">@{publicProfile.username}</p>
                  {publicProfile.bio && <p className="profile-bio">{publicProfile.bio}</p>}
                  {publicProfile.isPrivate && <p className="muted">Закрытый профиль</p>}
                  {!publicProfile.isPrivate && publicProfile.stats && <div className="profile-stats" aria-label="Статистика профиля">
                    <button type="button" onClick={() => setActive("user")}><b>{publicProfile.stats.posts}</b><span>публикаций</span></button>
                    <button type="button" onClick={() => openSocialList("followers", publicProfile.userId)}><b>{publicProfile.stats.followers}</b><span>подписчиков</span></button>
                    <button type="button" onClick={() => openSocialList("following", publicProfile.userId)}><b>{publicProfile.stats.following}</b><span>подписок</span></button>
                  </div>}
                  {publicProfileError && <p className="error-message" role="alert">{publicProfileError}</p>}
                  {publicProfile.userId !== profileData?.userId && <div className="public-profile-actions">
                    {followStatus !== "blocked" ? <>
                      <button className="primary-button" disabled={socialBusy} onClick={changeFollow}>
                        {followStatus === "following" ? "Отписаться" : followStatus === "pending" ? "Отменить запрос" : "Подписаться"}
                      </button>
                      <button className="secondary-button" disabled={socialBusy} onClick={changeBlock}>Заблокировать</button>
                    </> : <button className="secondary-button" disabled={socialBusy} onClick={changeBlock}>Разблокировать</button>}
                  </div>}
                  {!publicProfile.isPrivate && publicProfilePosts.length > 0 && <div className="profile-post-preview profile-post-preview--public">
                    <h3>Публикации</h3>
                    {publicProfilePosts.map((post) => <button type="button" key={post.id} onClick={() => openPost(post.id)}>
                      <span>{post.body.replace(/\s+/g, " ").slice(0, 140) || "Публикация"}</span>
                      <time>{formatDate(post.createdAt)}</time>
                    </button>)}
                  </div>}
                </>}
            </section>
          ) : active === "admin" ? (
            <section className="panel admin-panel">
              {!permissions?.canModerate ? <p className="muted">Недостаточно полномочий для просмотра панели.</p> :
                adminState === "loading" ? <p role="status">Загружаем очередь модерации…</p> :
                adminState === "error" ? <div className="state-error" role="alert"><p>{adminError}</p></div> : <>
                  {adminError && <p className="error-message" role="alert">{adminError}</p>}
                  <div className="admin-section-heading"><h2>Жалобы</h2><span>{adminReports.length}</span></div>
                  {adminReports.length === 0 ? <p className="muted">Новых жалоб нет.</p> : adminReports.map((report) => (
                    <article className="report-row" key={report.id}>
                      <div><b>{report.targetType === "post" ? "Публикация" : "Комментарий"} #{report.targetId}</b><span>{report.reason}</span></div>
                      <p>{report.targetText}</p>
                      <div className="report-row-actions">
                        <button className="secondary-button" onClick={() => resolveReport(report.id, "closed")}>Закрыть</button>
                        <button className="danger-button" onClick={() => resolveReport(report.id, "removed")}>Удалить контент</button>
                      </div>
                    </article>
                  ))}
                  {permissions.canModerate && <>
                    <div className="admin-section-heading audit-heading"><h2>Учебные материалы на проверке</h2><span>{adminMaterialQueue.length}</span></div>
                    {adminMaterialQueue.length === 0 ? <p className="muted">Новых материалов нет.</p> : adminMaterialQueue.map((material) => (
                      <article className="report-row material-review-row" key={material.id}>
                        <div><b>{material.title}</b><span>{material.category || "Без раздела"}</span></div>
                        {material.keywords && <small className="muted">{material.keywords}</small>}
                        <p>{material.content}</p>
                        <div className="report-row-actions">
                          <button className="secondary-button" onClick={() => moderateStudyMaterial(material.id, "rejected")}>Отклонить</button>
                          <button className="primary-button" onClick={() => moderateStudyMaterial(material.id, "approved")}>Одобрить</button>
                        </div>
                      </article>
                    ))}
                  </>}
                  {permissions.canAdministrate && <>
                    <div className="admin-section-heading audit-heading"><h2>Разделы</h2><span>{adminSections.length}</span></div>
                    {adminSections.map((section) => <article className="admin-list-row" key={section.id || section.name}><b>{section.name}</b><span>{section.postCount || 0} публикаций</span></article>)}
                    <form className="admin-inline-form" onSubmit={createManagedSection}>
                      <input value={adminNewSection} maxLength={40} onChange={(event) => setAdminNewSection(event.target.value)} placeholder="Название раздела"/>
                      <button className="primary-button">Добавить</button>
                    </form>
                  </>}
                  {permissions.canManagePrefixes && <>
                    <div className="admin-section-heading audit-heading"><h2>Пользователи и права</h2></div>
                    <form className="admin-user-search" onSubmit={searchManagedUsers}>
                      <input value={adminUserQuery} maxLength={40} onChange={(event) => setAdminUserQuery(event.target.value)} placeholder="@username или никнейм" aria-label="Поиск пользователя"/>
                      <button className="primary-button" disabled={adminUserSearchState === "loading"}>{adminUserSearchState === "loading" ? "Ищем…" : "Найти"}</button>
                    </form>
                    {adminUserError && <p className="error-message" role="alert">{adminUserError}</p>}
                    {adminUserResults.length > 0 && <div className="admin-user-results">
                      {adminUserResults.map((user) => <button type="button" className="admin-user-result" key={user.userId} aria-pressed={adminSelectedUser?.userId === user.userId} onClick={() => { setAdminSelectedUser(user); setAdminSelectedRole(user.role); setAdminUserError(""); }}>
                        <span><b>{user.displayName}</b><small>@{user.username}</small></span>
                        <span>{user.role === "owner" ? "Владелец" : user.role === "admin" ? "Администратор" : user.role === "moderator" ? "Модератор" : "Участник"}</span>
                      </button>)}
                    </div>}
                    {adminSelectedUser && <>
                      <div className="admin-selected-user">
                        <b>{adminSelectedUser.displayName}</b>
                        <span>@{adminSelectedUser.username}</span>
                      </div>
                      <label className="admin-reason">Причина действия
                        <input value={adminActionReason} maxLength={200} onChange={(event) => setAdminActionReason(event.target.value)} placeholder="Например: помощь с модерацией"/>
                      </label>
                      <label className="admin-reason">Срок нового префикса
                        <select value={adminPrefixDuration} onChange={(event) => setAdminPrefixDuration(event.target.value)}>
                          <option value="0">Без срока</option>
                          <option value="7">7 дней</option>
                          <option value="30">30 дней</option>
                          <option value="90">90 дней</option>
                          <option value="365">365 дней</option>
                        </select>
                      </label>
                      {permissions.canManageRoles && <div className="admin-user-role">
                        <label>Роль
                          <select value={adminSelectedRole} disabled={adminUserBusy || adminSelectedUser.userId === profileData?.userId || adminSelectedUser.role === "owner" || (permissions.role === "admin" && adminSelectedUser.role === "admin")} onChange={(event) => setAdminSelectedRole(event.target.value)}>
                            <option value="member">Участник</option>
                            <option value="moderator">Модератор</option>
                            {permissions.role === "owner" && <option value="admin">Администратор</option>}
                            {adminSelectedUser.role === "admin" && permissions.role === "admin" && <option value="admin">Администратор</option>}
                            {adminSelectedUser.role === "owner" && <option value="owner">Владелец</option>}
                          </select>
                        </label>
                        <button type="button" className="secondary-button" disabled={adminUserBusy || adminSelectedRole === adminSelectedUser.role || adminSelectedUser.userId === profileData?.userId || adminSelectedUser.role === "owner" || (permissions.role === "admin" && adminSelectedUser.role === "admin")} onClick={saveManagedRole}>
                          {adminUserBusy ? "Сохраняем…" : "Изменить роль"}
                        </button>
                      </div>}
                      <div className="admin-user-prefixes">
                        <b>Выданные префиксы</b>
                        {adminPrefixes.filter((prefix) => prefix.active).length === 0
                          ? <p className="muted">Сначала создайте активный префикс.</p>
                          : adminPrefixes.filter((prefix) => prefix.active).map((prefix) => {
                            const assigned = adminSelectedUser.prefixes.some((item) => item.id === prefix.id);
                            const canManageTarget = permissions.role === "owner"
                              ? adminSelectedUser.role !== "owner"
                              : permissions.role === "admin"
                                ? !["owner", "admin"].includes(adminSelectedUser.role)
                                : adminSelectedUser.role === "member";
                            return <button type="button" className={assigned ? "admin-prefix-assignment assigned" : "admin-prefix-assignment"} key={prefix.id} disabled={adminUserBusy || adminSelectedUser.userId === profileData?.userId || !canManageTarget} onClick={() => toggleManagedPrefix(prefix)}>
                              <span className="prefix-badge" style={{ color: prefix.color, borderColor: prefix.color }}>{prefix.icon && <span aria-hidden="true">{prefix.icon}</span>}{prefix.name}</span>
                              <span>{assigned && prefix.expiresAt ? `до ${formatDate(prefix.expiresAt)}` : assigned ? "Снять" : "Выдать"}</span>
                            </button>;
                          })}
                      </div>
                    </>}
                    {permissions.canAdministrate && <>
                      <div className="admin-section-heading audit-heading"><h2>Настройка префиксов</h2><span>{adminPrefixes.length}</span></div>
                      {adminPrefixes.map((prefix) => {
                        const edited = { ...prefix, ...adminPrefixEdits[prefix.id] };
                        return <form className="admin-prefix-editor" key={prefix.id} onSubmit={(event) => saveManagedPrefix(event, prefix)}>
                          <label>Название
                            <input value={edited.name} maxLength={24} onChange={(event) => editManagedPrefix(prefix.id, "name", event.target.value.toUpperCase())}/>
                          </label>
                          <label>Цвет
                            <input type="color" value={edited.color} onChange={(event) => editManagedPrefix(prefix.id, "color", event.target.value)} aria-label={`Цвет префикса ${prefix.name}`}/>
                          </label>
                          <label>Иконка
                            <input value={edited.icon || ""} maxLength={12} onChange={(event) => editManagedPrefix(prefix.id, "icon", event.target.value)} placeholder="необязательно"/>
                          </label>
                          <label>Порядок
                            <input type="number" min="0" max="9999" value={edited.sortOrder} onChange={(event) => editManagedPrefix(prefix.id, "sortOrder", event.target.value)}/>
                          </label>
                          <label className="admin-prefix-active"><input type="checkbox" checked={Boolean(edited.active)} onChange={(event) => editManagedPrefix(prefix.id, "active", event.target.checked)}/> Активен</label>
                          <button className="secondary-button" disabled={adminPrefixBusy || !adminPrefixEdits[prefix.id]}>{adminPrefixBusy ? "Сохраняем…" : "Сохранить"}</button>
                        </form>;
                      })}
                      <form className="admin-prefix-create" onSubmit={createManagedPrefix}>
                        <input value={adminNewPrefix} maxLength={24} onChange={(event) => setAdminNewPrefix(event.target.value.toUpperCase())} placeholder="Название префикса" aria-label="Название нового префикса"/>
                        <label>Цвет<input type="color" value={adminNewPrefixColor} onChange={(event) => setAdminNewPrefixColor(event.target.value)}/></label>
                        <input value={adminNewPrefixIcon} maxLength={12} onChange={(event) => setAdminNewPrefixIcon(event.target.value)} placeholder="Иконка (необязательно)" aria-label="Иконка префикса"/>
                        <label>Порядок<input type="number" min="0" max="9999" value={adminNewPrefixOrder} onChange={(event) => setAdminNewPrefixOrder(event.target.value)}/></label>
                        <button className="primary-button" disabled={adminPrefixBusy || !adminNewPrefix.trim()}>{adminPrefixBusy ? "Создаём…" : "Создать префикс"}</button>
                      </form>
                    </>}
                  </>}
                  {permissions.canViewAudit && <>
                    <div className="admin-section-heading audit-heading"><h2>Журнал действий</h2><span>{moderationLog.length}</span></div>
                    {moderationLog.length === 0 ? <p className="muted">Записей пока нет.</p> : moderationLog.map((entry) => (
                      <article className="audit-row" key={entry.id}>
                        <b>{entry.action}</b>
                        <span>{entry.reason || "Без комментария"}</span>
                        <time>{formatDate(entry.createdAt)}</time>
                      </article>
                    ))}
                  </>}
                </>}
            </section>
          ) : active === "notifications" ? (
            <section className="panel notifications-panel">
              <div className="notifications-heading">
                <div><h2>Уведомления</h2><p className="muted">Непрочитано: {notificationsData.unreadCount}</p></div>
                {notificationsData.unreadCount > 0 && <button className="text-button" onClick={() => markNotificationRead()}>Прочитать все</button>}
              </div>
              {notificationsState === "loading" ? <p role="status" className="muted">Загружаем события…</p>
                : notificationsState === "error" ? <p className="error-message" role="alert">{notificationsError}</p>
                : notificationsData.items.length === 0 ? <div className="notifications-empty"><span className="empty-icon"><Bell size={24}/></span><h3>Уведомлений пока нет</h3><p className="muted">Здесь появятся ответы, подписки и реакции.</p></div>
                : notificationsData.items.map((notification) => (
                  <button type="button" className={`notification-row ${notification.read ? "" : "unread"}`} key={notification.id} onClick={() => openNotification(notification)}>
                    <span className="notification-dot" aria-hidden="true"/>
                    <span className="notification-copy"><b>{notification.title}</b>{notification.body && <p>{notification.body}</p>}<time>{formatDate(notification.createdAt)}</time></span>
                  </button>
                ))}
            </section>
          ) : active === "materials" ? (
            <section className="materials-panel">
              <div className="materials-intro panel">
                <div><span className="section-icon"><BookOpen size={21}/></span></div>
                <div><h2>Учебные материалы</h2><p className="muted">Конспекты, шпаргалки и полезные ссылки от участников. Публикации проходят модерацию.</p></div>
                <button className="primary-button" onClick={() => { setMaterialSubmitError(""); setMaterialSubmitted(false); setMaterialComposerOpen(true); }}><Plus size={17}/> Предложить материал</button>
              </div>
              {materialSubmitted && <p className="success-message" role="status">Материал отправлен на проверку модераторам.</p>}
              <div className="materials-controls">
                <label className="materials-search"><Search size={17}/><input value={materialsQuery} onChange={(event) => { setMaterialsQuery(event.target.value); setMaterialsPage(0); }} placeholder="Поиск по названию, теме и содержимому" aria-label="Поиск учебных материалов"/></label>
                <select value={materialsCategory} onChange={(event) => { setMaterialsCategory(event.target.value); setMaterialsPage(0); }} aria-label="Фильтр по разделу">
                  <option value="">Все разделы</option>
                  {materialsData.categories.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </div>
              {materialsState === "loading" || materialsState === "idle" ? <section className="panel state-panel" role="status">Загружаем материалы…</section>
                : materialsState === "error" ? <section className="panel state-panel" role="alert"><p>{materialsError}</p><button className="primary-button" onClick={() => setReloadMaterials((value) => value + 1)}>Повторить</button></section>
                : materialsData.items.length === 0 ? <section className="panel empty-panel"><BookOpen size={30}/><h2>{materialsData.total ? "Ничего не найдено" : "Материалов пока нет"}</h2><p className="muted">{materialsData.total ? "Попробуйте изменить запрос или раздел." : "Предложите первый материал — он появится после проверки модератором."}</p><button className="primary-button" onClick={() => { setMaterialSubmitted(false); setMaterialComposerOpen(true); }}><Plus size={17}/> Предложить материал</button></section>
                : <div className="material-list">{materialsData.items.map((material) => <article className="material-card panel" key={material.id}>
                    <div className="material-card-heading"><div><h3>{material.title}</h3>{material.category && <span className="material-category">{material.category}</span>}</div><time>{formatDate(material.createdAt)}</time></div>
                    {material.keywords && <p className="material-keywords">{material.keywords}</p>}
                    <p className="material-content">{material.content}</p>
                  </article>)}
                  {materialsData.total > 50 && <div className="materials-pagination">
                    <button type="button" className="secondary-button" disabled={materialsPage === 0} onClick={() => setMaterialsPage((page) => Math.max(0, page - 1))}>Назад</button>
                    <span className="muted">Страница {materialsPage + 1} из {Math.ceil(materialsData.total / 50)}</span>
                    <button type="button" className="secondary-button" disabled={(materialsPage + 1) * 50 >= materialsData.total} onClick={() => setMaterialsPage((page) => page + 1)}>Дальше</button>
                  </div>}
                </div>}
              <div className="materials-bot-link panel"><span><b>Расписание и другие функции</b><small>Откройте основного Telegram-бота Mellow.</small></span><a className="secondary-button" href="https://t.me/mellowagent" target="_blank" rel="noreferrer">Открыть бота</a></div>
            </section>
          ) : active === "sections" ? (
            <section className="panel sections-panel">
              <h2>Тематические разделы</h2>
              <p className="muted">Названия создаются авторами публикаций. Список не содержит заранее придуманных учебных групп.</p>
              {sectionsState === "loading" || sectionsState === "idle" ? <p role="status">Загружаем разделы…</p>
                : sectionsState === "error" ? <div className="state-error" role="alert"><p>{sectionsError}</p><button className="primary-button" onClick={() => setReloadSections((value) => value + 1)}>Повторить</button></div>
                  : sections.length === 0 ? <div className="empty-inline"><h3>Разделов пока нет</h3><p>Добавьте название раздела при создании публикации.</p><button className="primary-button" onClick={openComposer}><Plus size={18}/> Создать запись</button></div>
                    : <div className="section-list">
                      <button className="section-row" onClick={() => { setSelectedSection(""); setActive("feed"); }}><span className="section-icon"><Home size={19}/></span><span><b>Все публикации</b><small>Общая лента</small></span><span className="section-count">›</span></button>
                      {sections.map((section) => <button className="section-row" key={section.name} onClick={() => { setSelectedSection(section.name); setActive("feed"); }}>
                        <span className="section-icon"><Users size={19}/></span><span><b>{section.name}</b><small>{section.postCount} публикаций</small></span><span className="section-count">›</span>
                      </button>)}
                    </div>}
            </section>
          ) : active === "post" ? (
            <section className="post-detail">
              {postState === "loading" || postState === "idle" ? <div className="panel state-panel" role="status">Загружаем публикацию…</div>
                : postState === "error" ? <div className="panel state-panel" role="alert"><p>{postError}</p><button className="primary-button" onClick={() => setReloadPost((value) => value + 1)}>Повторить</button></div>
                  : selectedPost && <>
                    <article className="post-card detail-card">
                      <div className="post-header">{selectedPost.avatarUrl ? <img className="profile-avatar" src={selectedPost.avatarUrl} alt="" /> : <span className="anonymous-avatar" aria-hidden="true">{(selectedPost.author || "У").slice(0, 1).toUpperCase()}</span>}<div className="post-author"><button type="button" className="author-link" onClick={() => openUser(selectedPost.authorId)}><b>{selectedPost.author || "Участник"}</b></button><PrefixBadges prefixes={selectedPost.prefixes}/><span>{selectedPost.username ? `@${selectedPost.username} · ` : ""}{selectedPost.section || "Общее"} · {formatDate(selectedPost.createdAt)}</span></div></div>
                      {editingPost ? <form className="edit-form" onSubmit={savePostEdit}>
                        <textarea value={editDraft} maxLength={POST_LIMIT} disabled={savingEdit} onChange={(event) => setEditDraft(event.target.value)} aria-label="Текст публикации"/>
                        <label>Тематический раздел (необязательно)<input maxLength={40} disabled={savingEdit} value={editSection} onChange={(event) => setEditSection(event.target.value)}/></label>
                        <span className="character-count">{editDraft.length}/{POST_LIMIT}</span>
                        {editError && <p className="error-message" role="alert">{editError}</p>}
                        <div className="form-actions"><button type="button" className="secondary-button" disabled={savingEdit} onClick={() => setEditingPost(false)}>Отмена</button><button className="primary-button" disabled={savingEdit || !editDraft.trim()}>{savingEdit ? "Сохраняем…" : "Сохранить"}</button></div>
                      </form> : <p className="post-text">{selectedPost.body}</p>}
                      {selectedPost.mediaUrl && <img className="post-media" src={selectedPost.mediaUrl} alt="" />}
                      {selectedPost.postType && selectedPost.postType !== "post" && <span className="post-type-badge">{({ question: "Вопрос", news: "Новость", announcement: "Объявление", poll: "Опрос" })[selectedPost.postType] || selectedPost.postType}</span>}
                      {selectedPost.poll && <div className="poll-block">
                        {selectedPost.poll.options.map((option) => {
                          const percent = selectedPost.poll.totalVotes ? Math.round(option.votes * 100 / selectedPost.poll.totalVotes) : 0;
                          return <button type="button" key={option.id} className={selectedPost.poll.ownOptionId === option.id ? "poll-option selected" : "poll-option"} disabled={pollVoting || selectedPost.poll.ownOptionId !== null} onClick={() => voteInPoll(selectedPost.id, option.id)}>
                            <span>{option.text}</span><strong>{percent}%</strong><i style={{ width: `${percent}%` }}/></button>;
                        })}
                        <small>{selectedPost.poll.totalVotes} голосов</small>
                      </div>}
                      {typeof selectedPost.views === "number" && <div className="view-count">Просмотров: {selectedPost.views}</div>}
                      {actionError && <p className="error-message" role="alert">{actionError}</p>}
                      {confirmDeletePost && <div className="confirm-box"><span>Удалить публикацию и её комментарии?</span><button className="danger-button" disabled={deletingPost} onClick={deleteSelectedPost}>{deletingPost ? "Удаляем…" : "Удалить"}</button><button className="text-button" disabled={deletingPost} onClick={() => setConfirmDeletePost(false)}>Отмена</button></div>}
                      <div className="post-actions">
                        <button className={selectedPost.likedByMe ? "action active-action" : "action"} disabled={busyActions[`${selectedPost.id}:reaction`]} aria-pressed={Boolean(selectedPost.likedByMe)} onClick={() => updatePostAction(selectedPost, "reaction")}><ThumbsUp size={18}/>{selectedPost.likes}</button>
                        <button className={selectedPost.bookmarkedByMe ? "action active-action" : "action"} disabled={busyActions[`${selectedPost.id}:bookmark`]} aria-pressed={Boolean(selectedPost.bookmarkedByMe)} onClick={() => updatePostAction(selectedPost, "bookmark")}><Bookmark size={18}/>{selectedPost.bookmarkedByMe ? "Сохранено" : "Сохранить"}</button>
                        <button className="action" onClick={() => sharePost(selectedPost)}><Share2 size={17}/>Поделиться</button>
                        {selectedPost.isMine ? <>
                          <button className="action" disabled={savingEdit || deletingPost} onClick={beginEditing}><Pencil size={17}/>Редактировать</button>
                          <button className="action danger-text" disabled={savingEdit || deletingPost} onClick={() => setConfirmDeletePost(true)}><Trash2 size={17}/>Удалить</button>
                        </> : <button className="action" onClick={() => openReport({ targetType: "post", targetId: selectedPost.id })}><Flag size={17}/>Пожаловаться</button>}
                      </div>
                    </article>

                    <section className="panel comments-panel">
                      <h2>Обсуждение <span>{selectedPost.comments}</span></h2>
                      {selectedPost.commentItems.length === 0
                        ? <p className="muted comments-empty">Комментариев пока нет. Начните обсуждение.</p>
                        : commentTree(selectedPost.commentItems).map((comment) => <CommentNode
                          key={comment.id}
                          comment={comment}
                          onReply={(id) => { setReplyTo(id); setCommentRequestKey(""); setCommentError(""); }}
                          onDelete={deleteComment}
                          onReport={openReport}
                          onOpenUser={openUser}
                          busyCommentId={busyCommentId}
                          postingComment={postingComment}
                        />)}
                      {commentError && <p className="error-message" role="alert">{commentError}</p>}
                      {replyTo && <div className="replying-to">Ответ на комментарий <button type="button" onClick={() => { setReplyTo(null); setCommentRequestKey(""); }}>Отменить</button></div>}
                      <form className="comment-form" onSubmit={submitComment}>
                        <textarea required maxLength={COMMENT_LIMIT} disabled={postingComment} value={commentDraft} onChange={(event) => { setCommentDraft(event.target.value); setCommentRequestKey(""); }} placeholder="Напишите комментарий…" aria-label="Текст комментария"/>
                        <div><span className="character-count">{commentDraft.length}/{COMMENT_LIMIT}</span><button className="primary-button" disabled={postingComment || !commentDraft.trim()}>{postingComment ? "Отправляем…" : "Ответить"}</button></div>
                      </form>
                    </section>
                  </>}
            </section>
          ) : (
            <>
              {active === "feed" && <div className="feed-filter">
                {selectedSection ? <><span>Раздел: <b>{selectedSection}</b></span><button onClick={() => setSelectedSection("")}>Все публикации</button></> :
                  <div className="feed-mode-tabs">
                    <button className={feedMode === "all" ? "selected" : ""} onClick={() => setFeedMode("all")}>Новое</button>
                    <button className={feedMode === "forYou" ? "selected" : ""} onClick={() => setFeedMode("forYou")}>Для вас</button>
                    <button className={feedMode === "popular" ? "selected" : ""} onClick={() => setFeedMode("popular")}>Популярное</button>
                  </div>}
              </div>}
              {active === "feed" && <button className="quick-composer" onClick={openComposer}><span className="anonymous-avatar" aria-hidden="true">А</span><span>Поделитесь мыслью анонимно</span><Plus size={20}/></button>}
              {actionError && <p className="error-message inline-error" role="alert">{actionError}</p>}
              {feedState === "loading" || feedState === "idle" ? <section className="panel state-panel" role="status">Загружаем публикации…</section>
                : feedState === "error" ? <section className="panel state-panel" role="alert"><p>{feedError}</p><button className="primary-button" onClick={() => setReloadFeed((value) => value + 1)}>Повторить загрузку</button></section>
                  : visiblePosts.length === 0 ? <div className="panel empty-panel"><Home size={30}/><h2>{feedItems.length ? "Ничего не найдено" : active === "saved" ? "Закладок пока нет" : "Пока нет публикаций"}</h2><p className="muted">{feedItems.length ? "Измените поисковый запрос." : active === "saved" ? "Сохранённые публикации появятся здесь." : "Создайте первую анонимную публикацию."}</p>{active === "feed" && <button className="primary-button" onClick={openComposer}><Plus size={18}/> Создать запись</button>}</div>
                    : visiblePosts.map((post) => <article className="post-card" key={post.id}>
                      <div className="post-header">{post.avatarUrl ? <img className="profile-avatar" src={post.avatarUrl} alt="" /> : <span className="anonymous-avatar" aria-hidden="true">{(post.author || "У").slice(0, 1).toUpperCase()}</span>}<div className="post-author"><button type="button" className="author-link" onClick={() => openUser(post.authorId)}><b>{post.author || "Участник"}</b></button><PrefixBadges prefixes={post.prefixes}/><span>{post.username ? `@${post.username} · ` : ""}{post.section || "Общее"} · {formatDate(post.createdAt)}</span></div></div>
                      {post.mediaUrl && <img className="post-media post-media--feed" src={post.mediaUrl} alt="" />}
                      <button className="post-open" onClick={() => openPost(post.id)} aria-label="Открыть публикацию">{post.body}</button>
                      <div className="post-actions">
                        <button className={post.likedByMe ? "action active-action" : "action"} disabled={busyActions[`${post.id}:reaction`]} aria-pressed={Boolean(post.likedByMe)} onClick={() => updatePostAction(post, "reaction")}><ThumbsUp size={18}/>{post.likes}</button>
                        <button className="action" onClick={() => openPost(post.id)}><MessageCircle size={18}/>{post.comments}</button>
                        <button className={post.bookmarkedByMe ? "action active-action" : "action"} disabled={busyActions[`${post.id}:bookmark`]} aria-pressed={Boolean(post.bookmarkedByMe)} onClick={() => updatePostAction(post, "bookmark")}><Bookmark size={18}/>{post.bookmarkedByMe ? "Сохранено" : "Сохранить"}</button>
                        <button className="action" onClick={() => sharePost(post)}><Share2 size={17}/>Поделиться</button>
                        <button className="action report-action" aria-label="Пожаловаться" onClick={() => openReport({ targetType: "post", targetId: post.id })}><Flag size={17}/></button>
                      </div>
                    </article>)}
            </>
          )}
        </main>

        <aside className="rightbar">
          <section className="panel mellow-card"><span className="about-mark">m</span><h3>Mellow Forum</h3><p className="muted">Новое анонимное направление сети Mellow.</p><button className="text-button" onClick={() => setActive("about")}>О проекте</button><button className="text-button" onClick={() => setActive("faq")}>FAQ и правила</button></section>
          <section className="panel"><h3>Публичная анонимность</h3><p className="muted">Имя и Telegram-профиль не показываются. Подробнее — в FAQ.</p><button className="text-button" onClick={() => setActive("faq")}>Как обрабатываются данные</button></section>
        </aside>
      </div>

      <nav className="mobile-nav">{navItems.map(({ id, label, icon: Icon }) => <button key={id} className={`${active === id ? "mobile-active" : ""} ${id === "create" ? "mobile-create" : ""}`} onClick={() => selectNavItem(id)}><Icon size={20}/><span>{label}</span></button>)}</nav>

      {composerOpen && <div className="modal-backdrop" onClick={() => { if (!publishing) setComposerOpen(false); }}><form className="composer-modal" role="dialog" aria-modal="true" aria-labelledby="composer-title" onSubmit={publishPost} onClick={(event) => event.stopPropagation()}>
        <div className="modal-heading"><h2 id="composer-title">Новая анонимная публикация</h2><button type="button" className="icon-button" disabled={publishing} onClick={() => setComposerOpen(false)} aria-label="Закрыть"><X size={20}/></button></div>
        <textarea autoFocus required maxLength={POST_LIMIT} disabled={publishing} value={draft} onChange={(event) => { setDraft(event.target.value); setPostRequestKey(""); }} placeholder="Что хотите обсудить?" aria-label="Текст публикации"/>
        <label className="section-input">Тематический раздел (необязательно)<input maxLength={40} disabled={publishing} value={draftSection} onChange={(event) => { setDraftSection(event.target.value); setPostRequestKey(""); }} placeholder="Например: Учёба, Идеи"/></label>
        <label className="media-input secondary-button">Прикрепить изображение
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={publishing} onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
              setPublishError("Допустимые форматы: JPEG, PNG или WebP, до 8 МБ.");
              return;
            }
            try {
              setDraftMediaUrl(await resizeImageFile(file, 1200, MAX_POST_IMAGE_DATA_URL_LENGTH));
            } catch (error) {
              setPublishError(errorMessage(error));
            }
          }}/>
        </label>
        {draftMediaUrl && <div className="media-preview"><img src={draftMediaUrl} alt="Предпросмотр"/><button type="button" className="text-button" onClick={() => setDraftMediaUrl(null)}>Удалить</button></div>}
        <div className="post-type-picker">
          <label>Тип публикации
            <select value={draftPostType} disabled={publishing} onChange={(event) => setDraftPostType(event.target.value)}>
              <option value="post">Обычная</option>
              <option value="question">Вопрос</option>
              <option value="news">Новость</option>
              <option value="announcement">Объявление</option>
              <option value="poll">Опрос</option>
            </select>
          </label>
        </div>
        {draftPostType === "poll" && <div className="poll-options-editor">
          {draftPollOptions.map((option, index) => <input key={index} maxLength={60} disabled={publishing} value={option} onChange={(event) => setDraftPollOptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={`Вариант ${index + 1}`}/>)}
          {draftPollOptions.length < 6 && <button type="button" className="text-button" onClick={() => setDraftPollOptions((current) => [...current, ""])}>Добавить вариант</button>}
        </div>}
        <div className="composer-meta"><span>{draft.length}/{POST_LIMIT}</span>{publishError && <span className="error-message" role="alert">{publishError}</span>}</div>
        <div className="composer-footer"><span className="muted">Ваше имя не будет показано</span><button className="primary-button" disabled={!draft.trim() || publishing}>{publishing ? "Публикуем…" : "Опубликовать"}</button></div>
      </form></div>}

      {materialComposerOpen && <div className="modal-backdrop" onClick={() => { if (!materialSubmitting) setMaterialComposerOpen(false); }}><form className="material-modal" role="dialog" aria-modal="true" aria-labelledby="material-title" onSubmit={submitStudyMaterial} onClick={(event) => event.stopPropagation()}>
        <div className="modal-heading"><h2 id="material-title">Предложить учебный материал</h2><button type="button" className="icon-button" disabled={materialSubmitting} onClick={() => setMaterialComposerOpen(false)} aria-label="Закрыть"><X size={20}/></button></div>
        <label>Название<input required maxLength={100} value={materialDraft.title} onChange={(event) => setMaterialDraft((current) => ({ ...current, title: event.target.value }))} placeholder="Например: Конспект по физике"/></label>
        <label>Раздел или преподаватель<input maxLength={40} value={materialDraft.category} onChange={(event) => setMaterialDraft((current) => ({ ...current, category: event.target.value }))} placeholder="Например: Физика или Иванов"/></label>
        <label>Ключевые слова<input maxLength={200} value={materialDraft.keywords} onChange={(event) => setMaterialDraft((current) => ({ ...current, keywords: event.target.value }))} placeholder="через запятую"/></label>
        <label>Содержание<textarea required maxLength={12000} value={materialDraft.content} onChange={(event) => setMaterialDraft((current) => ({ ...current, content: event.target.value }))} placeholder="Текст, ссылка или описание материала"/></label>
        <p className="muted">Материал будет виден в каталоге после проверки модератором.</p>
        {materialSubmitError && <p className="error-message" role="alert">{materialSubmitError}</p>}
        <div className="form-actions"><button type="button" className="secondary-button" disabled={materialSubmitting} onClick={() => setMaterialComposerOpen(false)}>Отмена</button><button className="primary-button" disabled={materialSubmitting || !materialDraft.title.trim() || !materialDraft.content.trim()}>{materialSubmitting ? "Отправляем…" : "Отправить на проверку"}</button></div>
      </form></div>}

      {socialList && <div className="modal-backdrop" onClick={() => setSocialList(null)}><section className="social-modal" role="dialog" aria-modal="true" aria-labelledby="social-title" onClick={(event) => event.stopPropagation()}>
        <div className="modal-heading"><h2 id="social-title">{socialList === "followers" ? "Подписчики" : "Подписки"}</h2><button type="button" className="icon-button" onClick={() => setSocialList(null)} aria-label="Закрыть"><X size={20}/></button></div>
        {socialListState === "loading" ? <p role="status" className="muted">Загружаем список…</p>
          : socialListState === "error" ? <p className="error-message" role="alert">{socialListError}</p>
          : socialListItems.length === 0 ? <p className="muted">Список пока пуст.</p>
          : <div className="social-list">{socialListItems.map((item) => <button type="button" className="social-list-row" key={item.userId} onClick={() => { setSocialList(null); openUser(item.userId); }}>
              {item.avatarUrl
                ? <img src={item.avatarUrl} alt="" />
                : <span className="anonymous-avatar" aria-hidden="true">{(item.displayName || "У").slice(0, 1).toUpperCase()}</span>}
              <span><b>{item.displayName || "Участник"}</b><small>@{item.username}</small></span>
              <ChevronDown size={16}/>
            </button>)}</div>}
      </section></div>}

      {reportTarget && <div className="modal-backdrop" onClick={() => { if (!reporting) setReportTarget(null); }}><section className="report-modal" role="dialog" aria-modal="true" aria-labelledby="report-title" onClick={(event) => event.stopPropagation()}>
        <div className="modal-heading"><h2 id="report-title">Пожаловаться</h2><button className="icon-button" disabled={reporting} onClick={() => setReportTarget(null)} aria-label="Закрыть"><X size={20}/></button></div>
        {reportStatus === "submitted" || reportStatus === "duplicate" ? <div className="report-result"><p>{reportStatus === "submitted" ? "Жалоба сохранена." : "Вы уже отправляли жалобу на этот материал."}</p><p className="muted">Автоматическая или оперативная модерация пока не подключена.</p><button className="primary-button" onClick={() => setReportTarget(null)}>Закрыть</button></div> : <form onSubmit={submitReport}>
          <label>Причина<select disabled={reporting} value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
            <option value="spam">Спам</option><option value="harassment">Травля или угрозы</option><option value="personal_data">Персональные данные</option><option value="other">Другое</option>
          </select></label>
          {reportError && <p className="error-message" role="alert">{reportError}</p>}
          <div className="form-actions"><button type="button" className="secondary-button" disabled={reporting} onClick={() => setReportTarget(null)}>Отмена</button><button className="primary-button" disabled={reporting}>{reporting ? "Отправляем…" : "Отправить жалобу"}</button></div>
        </form>}
      </section></div>}
    </div>
  );
}

export default App;

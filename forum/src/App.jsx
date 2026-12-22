import { useMemo, useState } from "react";
import {
  Bell, Bookmark, ChevronDown, Compass, Home, ImagePlus, MessageCircle,
  MoreHorizontal, Play, Plus, Search, Send, Settings, ThumbsUp, Users, X
} from "lucide-react";

const posts = [
  {
    id: 1, author: "Анастасия Иванова", group: "ИС-21", time: "12 минут назад",
    initials: "АИ", tone: "pink", text: "Ребята, кто-нибудь уже разобрался с практической по программированию? Могу поделиться конспектом и своими заметками.",
    likes: 18, comments: 6, type: "text",
  },
  {
    id: 2, author: "Дмитрий Соколов", group: "Дизайн-31", time: "38 минут назад",
    initials: "ДС", tone: "blue", text: "Небольшой фотоотчёт с сегодняшнего мероприятия колледжа. Было очень круто!",
    likes: 32, comments: 9, type: "photo",
  },
  {
    id: 3, author: "Мария Кузнецова", group: "Гость", time: "1 час назад",
    initials: "МК", tone: "violet", text: "Подскажите, где можно посмотреть расписание консультаций перед сессией?",
    likes: 7, comments: 3, type: "text",
  },
];

const navItems = [
  { id: "feed", label: "Новости", icon: Home },
  { id: "groups", label: "Группы", icon: Users },
  { id: "videos", label: "Видео", icon: Play },
  { id: "saved", label: "Закладки", icon: Bookmark },
  { id: "profile", label: "Профиль", icon: Settings },
];

function Avatar({ initials, tone = "blue", size = "normal" }) {
  return <div className={`avatar avatar--${tone} avatar--${size}`}>{initials}</div>;
}

function App() {
  const [active, setActive] = useState("feed");
  const [postItems, setPostItems] = useState(posts);
  const [feed, setFeed] = useState("all");
  const [query, setQuery] = useState("");
  const [liked, setLiked] = useState([]);
  const [saved, setSaved] = useState([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const visiblePosts = useMemo(() => postItems.filter((post) => {
    const matchesQuery = `${post.author} ${post.group} ${post.text}`.toLowerCase().includes(query.toLowerCase());
    const matchesFeed = feed === "all" || post.group !== "Гость";
    const matchesPage = active !== "saved" || saved.includes(post.id);
    return matchesQuery && matchesFeed && matchesPage;
  }), [postItems, query, feed, active, saved]);

  function publish() {
    if (!draft.trim()) return;
    setPostItems((current) => [{
      id: Date.now(), author: "Вы", group: "Новая публикация", time: "только что",
      initials: "ВЫ", tone: "blue", text: draft.trim(), likes: 0, comments: 0, type: "text",
    }, ...current]);
    setDraft("");
    setComposerOpen(false);
  }

  const pageTitle = active === "groups" ? "Сообщества" : active === "videos" ? "Видео" : active === "saved" ? "Закладки" : active === "profile" ? "Моя страница" : "Новости";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">к</span><span>колледж</span></div>
        <div className="topbar-search"><Search size={17}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по форуму"/></div>
        <button className="icon-button notification-button" aria-label="Уведомления"><Bell size={20}/><i/></button>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="side-profile"><Avatar initials="Г" size="large"/><div><b>Гость форума</b><span>Заполнить профиль</span></div><ChevronDown size={16}/></div>
          <nav className="side-nav">
            {navItems.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${active === id ? "active" : ""}`} onClick={() => setActive(id)}><Icon size={19}/>{label}</button>)}
          </nav>
          <div className="sidebar-caption">СООБЩЕСТВА</div>
          <button className="nav-item" onClick={() => setActive("groups")}><Users size={19}/>Мои группы</button>
          <button className="nav-item" onClick={() => setActive("groups")}><Compass size={19}/>Найти сообщество</button>
          <div className="sidebar-note">Форум колледжа<br/><span>Общайся, делись и учись вместе.</span></div>
        </aside>

        <main className="content">
          <div className="page-heading"><div><h1>{pageTitle}</h1><p>Новости и общение студентов колледжа</p></div><button className="primary-button" onClick={() => setComposerOpen(true)}><Plus size={18}/> Создать запись</button></div>

          {active === "groups" ? (
            <section className="panel groups-panel"><h2>Сообщества колледжа</h2><p className="muted">Выбирай группы и следи за обсуждениями.</p>{["Информационные системы","Дизайн и графика","Первокурсники","Объявления колледжа"].map((name, i) => <div className="group-row" key={name}><div className={`group-cover cover-${i}`}><Users size={23}/></div><div className="group-info"><b>{name}</b><span>{[86, 54, 142, 318][i]} участников</span></div><button className="secondary-button">Открыть</button></div>)}</section>
          ) : active === "profile" ? (
            <section className="panel profile-panel"><Avatar initials="Г" tone="blue" size="profile"/><h2>Профиль ещё не заполнен</h2><p className="muted">Зарегистрируйся, чтобы публиковать записи, вступать в группы и получать рейтинг.</p><button className="primary-button">Создать профиль</button></section>
          ) : active === "videos" ? (
            <section className="panel empty-panel"><Play size={34}/><h2>Короткие видео</h2><p className="muted">Здесь будут вертикальные видео участников форума.</p><button className="primary-button" onClick={() => setComposerOpen(true)}><Plus size={18}/> Добавить видео</button></section>
          ) : (
            <>
              {active !== "saved" && <div className="feed-tabs"><button className={feed === "all" ? "selected" : ""} onClick={() => setFeed("all")}>Все записи</button><button className={feed === "groups" ? "selected" : ""} onClick={() => setFeed("groups")}>Мои группы</button><button>Популярное</button></div>}
              <button className="quick-composer" onClick={() => setComposerOpen(true)}><Avatar initials="Г"/><span>Что у тебя нового?</span><ImagePlus size={20}/></button>
              {visiblePosts.map((post) => <article className="post-card" key={post.id}>
                <div className="post-header"><Avatar initials={post.initials} tone={post.tone}/><div className="post-author"><b>{post.author}</b><span>{post.group} · {post.time}</span></div><button className="icon-button"><MoreHorizontal size={20}/></button></div>
                <p className="post-text">{post.text}</p>
                {post.type === "photo" && <div className="photo-placeholder"><ImagePlus size={28}/><span>Фото публикации</span></div>}
                <div className="post-actions"><button className={liked.includes(post.id) ? "action active-action" : "action"} onClick={() => setLiked((old) => old.includes(post.id) ? old.filter((id) => id !== post.id) : [...old, post.id])}><ThumbsUp size={18}/>{post.likes + (liked.includes(post.id) ? 1 : 0)}</button><button className="action"><MessageCircle size={18}/>{post.comments}</button><button className={saved.includes(post.id) ? "action active-action" : "action"} onClick={() => setSaved((old) => old.includes(post.id) ? old.filter((id) => id !== post.id) : [...old, post.id])}><Bookmark size={18}/>{saved.includes(post.id) ? "Сохранено" : "Сохранить"}</button><button className="action share-action"><Send size={17}/></button></div>
              </article>)}
              {visiblePosts.length === 0 && <div className="panel empty-panel"><Bookmark size={30}/><h2>Пока здесь пусто</h2><p className="muted">Попробуй изменить запрос или сохрани публикацию в закладки.</p></div>}
            </>
          )}
        </main>

        <aside className="rightbar">
          <section className="panel rating-panel"><div className="panel-title"><h3>Рейтинг</h3><span>За неделю</span></div><div className="rating-user"><strong>1</strong><Avatar initials="АИ" tone="pink"/><div><b>Анастасия</b><span>ИС-21</span></div><em>128</em></div><div className="rating-user"><strong>2</strong><Avatar initials="ДС" tone="blue"/><div><b>Дмитрий</b><span>Дизайн-31</span></div><em>104</em></div><div className="rating-user"><strong>3</strong><Avatar initials="МК" tone="violet"/><div><b>Мария</b><span>Гость</span></div><em>86</em></div><button className="text-button">Весь рейтинг</button></section>
          <section className="panel groups-mini"><h3>Популярные группы</h3><div><span className="mini-dot dot-blue"/>Информационные системы</div><div><span className="mini-dot dot-pink"/>Дизайн и графика</div><div><span className="mini-dot dot-violet"/>Объявления колледжа</div><button className="text-button" onClick={() => setActive("groups")}>Все сообщества</button></section>
          <div className="footer-links">О проекте · Правила · Помощь<br/>© Форум колледжа</div>
        </aside>
      </div>

      <nav className="mobile-nav">{navItems.slice(0, 5).map(({ id, label, icon: Icon }) => <button key={id} className={active === id ? "mobile-active" : ""} onClick={() => setActive(id)}><Icon size={20}/><span>{label}</span></button>)}</nav>

      {composerOpen && <div className="modal-backdrop" onClick={() => setComposerOpen(false)}><div className="composer-modal" onClick={(e) => e.stopPropagation()}><div className="modal-heading"><h2>Новая запись</h2><button className="icon-button" onClick={() => setComposerOpen(false)}><X size={20}/></button></div><textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Что хотите рассказать?"/><div className="composer-footer"><button className="secondary-button"><ImagePlus size={17}/> Фото или видео</button><button className="primary-button" disabled={!draft.trim()} onClick={publish}>Опубликовать</button></div></div></div>}
    </div>
  );
}

export default App;

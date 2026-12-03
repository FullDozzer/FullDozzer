# -*- coding: utf-8 -*-
"""Читы: поиск, список, папки с подписками, предложка и панель управления.

Ключевые обещания, которые здесь закреплены тестами:

  * публично виден только статус approved — всё, что прислал пользователь,
    сначала получает pending и ждёт решения;
  * панель управления и решения по заявкам доступны только ID из ADMIN_IDS;
  * авторство не показывается в публичных карточках, а у материалов,
    добавленных через панель, автор не сохраняется вовсе;
  * подписчики папки получают новые читы, автор — уведомление о решении.
"""

import unittest
from types import SimpleNamespace
from unittest import mock

from test_group_selection import (
    RecordingCallback,
    RecordingMessage,
    _button_callbacks,
    _button_labels,
)
from test_schedule_bot import DBTestCase, bot, run

# ID проверяющего и обычного пользователя — только для тестов.
MODERATOR_ID = 900001
USER_ID = 500001
SUBSCRIBER_ID = 700001

CHEAT_TABLES = (
    "cheats", "cheat_folders", "cheat_folder_subscribers",
    "cheat_search_state", "cheat_drafts",
)


class CheatBot:
    """Bot для уведомлений: записывает всё, что отправлено."""

    def __init__(self):
        self.messages = []
        self.photos = []
        self.documents = []
        self.member_status = "member"

    async def get_chat_member(self, chat_id, user_id):
        return SimpleNamespace(status=self.member_status)

    async def send_message(self, chat_id, text, reply_markup=None, **kwargs):
        self.messages.append((chat_id, text, reply_markup))

    async def send_photo(self, chat_id, photo, caption=None, reply_markup=None,
                         **kwargs):
        self.photos.append((chat_id, photo, caption, reply_markup))

    async def send_document(self, chat_id, document, caption=None,
                            reply_markup=None, **kwargs):
        self.documents.append((chat_id, document, caption, reply_markup))

    def texts_for(self, chat_id):
        return [text for cid, text, _markup in self.messages if cid == chat_id]

    def markup_for(self, chat_id):
        for cid, _text, markup in reversed(self.messages):
            if cid == chat_id and markup is not None:
                return markup
        return None


class CheatMessage(RecordingMessage):
    """Сообщение с вложениями и ботом для уведомлений."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.caption = ""
        self.photo = None
        self.document = None
        self.bot = None
        self.documents = []
        self.markup_edits = []

    async def answer_document(self, document, caption=None, reply_markup=None,
                              **kwargs):
        self.documents.append((document, caption, reply_markup))
        return SimpleNamespace(message_id=2000 + len(self.documents))

    async def edit_reply_markup(self, reply_markup=None, **kwargs):
        self.markup_edits.append(reply_markup)


class CheatTestCase(DBTestCase):
    def setUp(self):
        super().setUp()
        with bot.db_connect() as conn:
            for table in CHEAT_TABLES:
                conn.execute(f"DELETE FROM {table}")
        patcher = mock.patch.object(bot, "ADMIN_IDS", {MODERATOR_ID})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.fake_bot = CheatBot()

    def message(self, chat_id=USER_ID, text="", **kwargs):
        kwargs.setdefault("user_id", chat_id)
        message = CheatMessage(chat_id=chat_id, text=text, **kwargs)
        message.bot = self.fake_bot
        return message

    def callback(self, data, chat_id=USER_ID, user_id=None):
        host = self.message(chat_id=chat_id, text=".",
                            user_id=user_id or chat_id)
        return RecordingCallback(data, host, bot_obj=self.fake_bot)

    def last_cheat(self):
        with bot.db_connect() as conn:
            row = conn.execute(
                "SELECT * FROM cheats ORDER BY id DESC LIMIT 1"
            ).fetchone()
        return dict(row) if row else None

    def last_folder(self):
        with bot.db_connect() as conn:
            row = conn.execute(
                "SELECT * FROM cheat_folders ORDER BY id DESC LIMIT 1"
            ).fetchone()
        return dict(row) if row else None

    def approved_folder(self, title="Математика", kind="topic", **kwargs):
        return bot.create_cheat_folder(
            title=title, kind=kind, status="approved", **kwargs
        )

    def approved_cheat(self, title="Ответы на билеты", content="Билет 1",
                       folder_id=None, keywords="", **kwargs):
        return bot.create_cheat(
            title=title, content=content, folder_id=folder_id,
            keywords=keywords, status="approved", **kwargs
        )


class TestCheatParsing(unittest.TestCase):
    def test_first_line_is_title_and_rest_is_content(self):
        submission = bot.parse_cheat_submission(
            "Ответы на билеты\nБилет 1 — определение\nБилет 2 — теорема"
        )
        self.assertEqual(submission.title, "Ответы на билеты")
        self.assertEqual(
            submission.content,
            "Билет 1 — определение\nБилет 2 — теорема",
        )
        self.assertEqual(submission.error, "")

    def test_keywords_line_and_hashtags_are_extracted(self):
        submission = bot.parse_cheat_submission(
            "Шпаргалка\nКлючевые слова: экзамен, зачёт\nФормулы #математика"
        )
        self.assertEqual(submission.title, "Шпаргалка")
        self.assertEqual(submission.content, "Формулы #математика")
        self.assertEqual(submission.keywords, ["экзамен", "зачёт", "математика"])

    def test_content_is_required_for_text(self):
        self.assertTrue(bot.parse_cheat_submission("Только название").error)
        self.assertTrue(bot.parse_cheat_submission("").error)
        self.assertTrue(bot.parse_cheat_submission("   \n  ").error)

    def test_file_without_caption_uses_fallback_title(self):
        submission = bot.parse_cheat_submission(
            "", has_media=True, fallback_title="Конспект лекций"
        )
        self.assertEqual(submission.title, "Конспект лекций")
        self.assertEqual(submission.content, "")

    def test_too_long_title_is_rejected(self):
        submission = bot.parse_cheat_submission("Я" * 200 + "\nтело")
        self.assertIn("Название", submission.error)

    def test_content_limit_depends_on_media(self):
        long_text = "а" * (bot.CHEAT_CONTENT_MAX + 1)
        self.assertTrue(
            bot.cheat_submission_error(bot.CheatSubmission(content=long_text))
        )
        # У подписи к файлу лимит меньше — длинный текст не проходит и туда.
        self.assertTrue(
            bot.cheat_submission_error(
                bot.CheatSubmission(content=long_text), has_media=True
            )
        )
        short_text = "а" * bot.CHEAT_CAPTION_MAX
        self.assertEqual(
            bot.cheat_submission_error(
                bot.CheatSubmission(content=short_text), has_media=True
            ),
            "",
        )
        self.assertTrue(
            bot.cheat_submission_error(
                bot.CheatSubmission(content=short_text + "а"), has_media=True
            )
        )

    def test_inline_format_for_quick_add(self):
        submission = bot.parse_cheat_inline("Шпаргалка | Формула Эйлера")
        self.assertEqual(submission.title, "Шпаргалка")
        self.assertEqual(submission.content, "Формула Эйлера")
        self.assertTrue(bot.parse_cheat_inline("Без разделителя").error)
        self.assertTrue(bot.parse_cheat_inline("").error)

    def test_keywords_are_built_from_explicit_and_frequent_words(self):
        keywords = bot.extract_cheat_keywords(
            "Производная",
            "Производная функции. Производная сложной функции. и в на",
            ["Экзамен"],
        )
        words = [word.strip() for word in keywords.split(",")]
        self.assertEqual(words[0], "Экзамен")
        self.assertIn("производная", words)
        self.assertIn("функции", words)
        for stopword in ("и", "в", "на"):
            self.assertNotIn(stopword, words)

    def test_keywords_do_not_repeat_word_forms(self):
        keywords = bot.extract_cheat_keywords(
            "Шпаргалка", "Таблица производных. Производным называется…"
        )
        words = [word.strip() for word in keywords.split(",")]
        stems = [bot.cheat_stem(word) for word in words]
        self.assertEqual(len(stems), len(set(stems)))
        self.assertIn("шпаргалка", words)
        self.assertIn("таблица", words)

    def test_card_escapes_html_and_respects_limit(self):
        cheat = {"title": "<b>Скрипт</b>", "keywords": "", "content": "a < b & c"}
        text = bot.cheat_card_text(cheat)
        self.assertIn("&lt;b&gt;Скрипт&lt;/b&gt;", text)
        self.assertIn("a &lt; b &amp; c", text)
        self.assertNotIn("<b>Скрипт</b>", text)

        heavy = {"title": "Т", "keywords": "", "content": "<" * 3000}
        limited = bot.cheat_card_text(heavy, max_length=1000)
        self.assertLessEqual(len(limited), 1000)

    def test_text_commands(self):
        self.assertEqual(bot.parse_cheats_text("читы"), (True, ""))
        self.assertEqual(bot.parse_cheats_text("ЧИТЫ"), (True, ""))
        self.assertEqual(bot.parse_cheats_text("читы билеты"), (True, "билеты"))
        self.assertEqual(bot.parse_cheats_text("читал книгу")[0], False)
        self.assertEqual(bot.parse_cheats_text("расписание")[0], False)


class TestCheatSearch(CheatTestCase):
    def test_search_ignores_case_and_yo(self):
        self.approved_cheat(title="Производная", content="Правила")
        self.assertEqual(len(bot.search_cheats("ПРОИЗВОДНАЯ")), 1)
        self.assertEqual(len(bot.search_cheats("производная")), 1)
        self.assertEqual(len(bot.search_cheats("правила")), 1)

        self.approved_cheat(title="Объём", content="Формула")
        self.assertEqual(len(bot.search_cheats("объем")), 1)
        self.assertEqual(len(bot.search_cheats("объём")), 1)

    def test_search_understands_word_endings(self):
        self.approved_cheat(title="Билеты", content="Ответы по математике")
        for query in ("билет", "билеты", "билетами", "БИЛЕТА",
                      "математика", "математике", "математики"):
            self.assertEqual(len(bot.search_cheats(query)), 1, query)
        # «экзамен» находит «экзамена» и наоборот.
        self.approved_cheat(title="Экзаменационные вопросы", content="Список")
        self.assertEqual(len(bot.search_cheats("экзамен")), 1)
        self.assertEqual(len(bot.search_cheats("экзамена")), 1)

    def test_short_words_do_not_match_longer_ones(self):
        self.approved_cheat(title="Который час", content="Задача")
        self.assertEqual(bot.search_cheats("кот"), [])

    def test_all_query_words_must_match(self):
        self.approved_cheat(title="Ответы", content="Билеты по математике")
        self.approved_cheat(title="Ответы", content="Билеты по физике")
        self.assertEqual(len(bot.search_cheats("билеты математика")), 1)
        self.assertEqual(len(bot.search_cheats("билеты")), 2)
        self.assertEqual(bot.search_cheats("билеты химия"), [])

    def test_search_covers_keywords_content_and_folder(self):
        folder_id = self.approved_folder(title="Карамов Ралиф Мударисович",
                                         kind="teacher")
        self.approved_cheat(title="Шпаргалка", content="Таблица",
                            folder_id=folder_id, keywords="экзамен, зачёт")
        self.assertEqual(len(bot.search_cheats("зачёт")), 1)
        self.assertEqual(len(bot.search_cheats("зачет")), 1)
        self.assertEqual(len(bot.search_cheats("таблица")), 1)
        self.assertEqual(len(bot.search_cheats("карамов")), 1)
        self.assertEqual(len(bot.search_cheats("карамова")), 1)
        self.assertEqual(len(bot.search_cheat_folders("карамов")), 1)

    def test_only_approved_is_public(self):
        self.approved_cheat(title="Опубликованный", content="видимый")
        bot.create_cheat(title="Ожидающий", content="скрытый", status="pending")
        bot.create_cheat(title="Отклонённый", content="скрытый",
                         status="rejected")
        bot.create_cheat(title="Удалённый", content="скрытый",
                         status="deleted")
        self.assertEqual(len(bot.search_cheats("скрытый")), 0)
        self.assertEqual(len(bot.search_cheats("видимый")), 1)
        self.assertEqual(bot.list_cheats()[1], 1)

    def test_empty_query_returns_nothing(self):
        self.approved_cheat()
        self.assertEqual(bot.search_cheats(""), [])
        self.assertEqual(bot.search_cheats("   "), [])
        self.assertEqual(bot.search_cheats("?"), [])
        self.assertEqual(bot.search_cheats("и в на"), [])

    def test_title_matches_are_ranked_first(self):
        self.approved_cheat(title="Конспект", content="Производная функции")
        self.approved_cheat(title="Производная", content="Конспект лекции")
        results = bot.search_cheats("производная")
        self.assertEqual(results[0]["title"], "Производная")


class TestCheatList(CheatTestCase):
    def test_list_is_paginated_newest_first(self):
        for index in range(10):
            self.approved_cheat(title=f"Чит {index}")
        first, total = bot.list_cheats(0)
        second, _ = bot.list_cheats(1)
        self.assertEqual(total, 10)
        self.assertEqual(len(first), bot.CHEAT_PAGE_SIZE)
        self.assertEqual(len(second), 2)
        self.assertEqual(first[0]["title"], "Чит 9")
        self.assertEqual(
            {cheat["id"] for cheat in first} & {cheat["id"] for cheat in second},
            set(),
        )
        # Выход за границы не ломает выдачу.
        self.assertEqual(len(bot.list_cheats(99)[0]), 2)
        self.assertEqual(len(bot.list_cheats(-5)[0]), bot.CHEAT_PAGE_SIZE)

    def test_list_screen_shows_titles_and_folder(self):
        folder_id = self.approved_folder(title="Математика")
        cheat_id = self.approved_cheat(title="Ответы на билеты",
                                       folder_id=folder_id)
        callback = self.callback("cheat:list:0")
        run(bot.cb_cheat_list(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Список читов", text)
        self.assertIn("Ответы на билеты · Математика", _button_labels(markup))
        self.assertIn(f"cheat:open:{cheat_id}:list:0", _button_callbacks(markup))

    def test_list_screen_for_empty_base(self):
        callback = self.callback("cheat:list:0")
        run(bot.cb_cheat_list(callback))
        text, _markup = callback.message.answers[-1]
        self.assertIn("Пока ничего не опубликовано", text)


class TestCheatSuggestions(CheatTestCase):
    def test_suggestion_waits_for_review_and_stays_hidden(self):
        run(bot.cb_cheat_new_pick(self.callback("cheat:newpick:0")))
        self.assertEqual(
            bot.get_user_settings(USER_ID)["pending_action"], "cheat_submit:0"
        )

        message = self.message(
            text="Ответы на билеты\nБилет 1 — определение\nБилет 2 — теорема"
        )
        run(bot.cmd_text_schedule(message))

        self.assertEqual(bot.get_user_settings(USER_ID)["pending_action"], "")
        cheat = self.last_cheat()
        self.assertEqual(cheat["status"], "pending")
        self.assertEqual(cheat["created_by"], USER_ID)
        self.assertEqual(bot.list_cheats()[1], 0)
        self.assertEqual(bot.search_cheats("билеты"), [])
        self.assertIn("Отправлено на проверку", message.answers[-1][0])

        # Заявка уходит проверяющему вместе с кнопками решения.
        self.assertIn("Новый чит на проверке",
                      " ".join(self.fake_bot.texts_for(MODERATOR_ID)))
        markup = self.fake_bot.markup_for(MODERATOR_ID)
        self.assertIn(f"cheat:mod:c:{cheat['id']}:ok", _button_callbacks(markup))
        self.assertIn(f"cheat:mod:c:{cheat['id']}:no", _button_callbacks(markup))

    def test_invalid_submission_keeps_the_mode_and_explains(self):
        run(bot.cb_cheat_new_pick(self.callback("cheat:newpick:0")))
        message = self.message(text="Только название")
        run(bot.cmd_text_schedule(message))
        self.assertIn("содержимое", message.answers[-1][0])
        self.assertEqual(
            bot.get_user_settings(USER_ID)["pending_action"], "cheat_submit:0"
        )
        self.assertEqual(bot.cheat_stats()["pending_cheats"], 0)

        message = self.message(text="Название\n" + "а" * (bot.CHEAT_CONTENT_MAX + 1))
        run(bot.cmd_text_schedule(message))
        self.assertIn("длиннее", message.answers[-1][0])
        self.assertEqual(bot.cheat_stats()["pending_cheats"], 0)

    def test_approval_publishes_and_notifies_author(self):
        cheat_id = bot.create_cheat(
            title="Шпаргалка", content="Формулы", status="pending",
            created_by=USER_ID, author_name="Иван Петров (@ivan)",
        )
        run(bot.cb_cheat_moderation(
            self.callback(f"cheat:mod:c:{cheat_id}:ok", chat_id=MODERATOR_ID)
        ))
        self.assertEqual(bot.get_cheat(cheat_id)["status"], "approved")
        self.assertEqual(len(bot.search_cheats("шпаргалка")), 1)
        self.assertIn("опубликован", " ".join(self.fake_bot.texts_for(USER_ID)))

    def test_rejection_hides_and_notifies_author(self):
        cheat_id = bot.create_cheat(
            title="Шпаргалка", content="Формулы", status="pending",
            created_by=USER_ID,
        )
        run(bot.cb_cheat_moderation(
            self.callback(f"cheat:mod:c:{cheat_id}:no", chat_id=MODERATOR_ID)
        ))
        self.assertEqual(bot.get_cheat(cheat_id)["status"], "rejected")
        self.assertEqual(bot.search_cheats("шпаргалка"), [])
        self.assertIn("не опубликован", " ".join(self.fake_bot.texts_for(USER_ID)))

    def test_decision_cannot_be_repeated(self):
        cheat_id = bot.create_cheat(title="Шпаргалка", content="Формулы",
                                    status="pending", created_by=USER_ID)
        run(bot.cb_cheat_moderation(
            self.callback(f"cheat:mod:c:{cheat_id}:ok", chat_id=MODERATOR_ID)
        ))
        callback = self.callback(f"cheat:mod:c:{cheat_id}:no",
                                 chat_id=MODERATOR_ID)
        run(bot.cb_cheat_moderation(callback))
        self.assertEqual(bot.get_cheat(cheat_id)["status"], "approved")
        self.assertEqual(callback.callback_answers[-1],
                         ("Заявка уже обработана", True))

    def test_queue_shows_pending_items_and_opens_them(self):
        folder_id = bot.create_cheat_folder(title="Физика", status="pending",
                                            created_by=USER_ID)
        cheat_id = bot.create_cheat(title="Шпаргалка", content="Формулы",
                                    status="pending", created_by=USER_ID)
        callback = self.callback("cheat:panel:queue", chat_id=MODERATOR_ID)
        run(bot.cb_cheat_panel(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("На проверке", text)
        callbacks = _button_callbacks(markup)
        self.assertIn(f"cheat:mod:f:{folder_id}", callbacks)
        self.assertIn(f"cheat:mod:c:{cheat_id}", callbacks)

        callback = self.callback(f"cheat:mod:c:{cheat_id}",
                                 chat_id=MODERATOR_ID)
        run(bot.cb_cheat_moderation(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Чит на проверке", text)
        self.assertIn("Шпаргалка", text)
        self.assertIn("Формулы", text)
        self.assertIn(f"cheat:mod:c:{cheat_id}:ok", _button_callbacks(markup))

        # После решения кнопки снимаются, а заявка уходит из очереди.
        callback = self.callback(f"cheat:mod:c:{cheat_id}:ok",
                                 chat_id=MODERATOR_ID)
        run(bot.cb_cheat_moderation(callback))
        self.assertEqual(callback.message.markup_edits, [None])
        self.assertEqual(bot.pending_cheats(), [])

    def test_suggestion_into_folder(self):
        folder_id = self.approved_folder(title="Математика")
        run(bot.cb_cheat_new_pick(self.callback(f"cheat:newpick:{folder_id}")))
        self.assertEqual(
            bot.get_user_settings(USER_ID)["pending_action"],
            f"cheat_submit:{folder_id}",
        )
        run(bot.cmd_text_schedule(self.message(text="Производная\nПравила")))
        cheat = self.last_cheat()
        self.assertEqual(cheat["folder_id"], folder_id)
        self.assertEqual(cheat["status"], "pending")

    def test_group_chat_cannot_submit(self):
        callback = self.callback("cheat:newpick:0")
        callback.message.chat.type = "group"
        run(bot.cb_cheat_new_pick(callback))
        self.assertEqual(callback.callback_answers[-1][1], True)
        self.assertEqual(bot.get_user_settings(USER_ID)["pending_action"], "")

    def test_photo_cheat_keeps_file_and_caption(self):
        run(bot.cb_cheat_new_pick(self.callback("cheat:newpick:0")))
        message = self.message(text="")
        message.photo = [SimpleNamespace(file_id="small"),
                         SimpleNamespace(file_id="big")]
        message.caption = "Конспект\nСтраница 1"
        run(bot.on_broadcast_media(message))

        cheat = self.last_cheat()
        self.assertEqual(cheat["media_type"], "photo")
        self.assertEqual(cheat["media_file_id"], "big")
        self.assertEqual(cheat["title"], "Конспект")
        self.assertEqual(cheat["content"], "Страница 1")
        self.assertEqual(cheat["status"], "pending")

        # Проверяющему уходит само фото, а не только текст.
        self.assertEqual(self.fake_bot.photos[0][0], MODERATOR_ID)
        self.assertEqual(self.fake_bot.photos[0][1], "big")
        self.assertIn("Конспект", self.fake_bot.photos[0][2])

    def test_document_without_caption_uses_file_name(self):
        run(bot.cb_cheat_new_pick(self.callback("cheat:newpick:0")))
        message = self.message(text="")
        message.document = SimpleNamespace(file_id="doc-1",
                                           file_name="Лекция_1.pdf")
        run(bot.on_broadcast_media(message))
        cheat = self.last_cheat()
        self.assertEqual(cheat["media_type"], "document")
        self.assertEqual(cheat["title"], "Лекция_1")


class TestCheatAccess(CheatTestCase):
    def test_regular_user_cannot_moderate_or_open_panel(self):
        cheat_id = bot.create_cheat(title="Шпаргалка", content="Формулы",
                                    status="pending", created_by=USER_ID)
        callback = self.callback(f"cheat:mod:c:{cheat_id}:ok")
        run(bot.cb_cheat_moderation(callback))
        self.assertEqual(bot.get_cheat(cheat_id)["status"], "pending")
        self.assertEqual(callback.callback_answers[-1], ("Недоступно", True))

        callback = self.callback("cheat:panel")
        run(bot.cb_cheat_panel(callback))
        self.assertEqual(callback.callback_answers[-1], ("Недоступно", True))

        callback = self.callback(f"cheat:del:c:{cheat_id}")
        run(bot.cb_cheat_delete(callback))
        self.assertNotEqual(bot.get_cheat(cheat_id)["status"], "deleted")
        self.assertEqual(self.fake_bot.messages, [])

    def test_panel_button_is_only_shown_to_moderator(self):
        callback = self.callback("cheats", chat_id=USER_ID)
        run(bot.cb_cheats(callback))
        self.assertNotIn("Управление",
                         _button_labels(callback.message.answers[-1][1]))

        callback = self.callback("cheats", chat_id=MODERATOR_ID)
        run(bot.cb_cheats(callback))
        self.assertIn("Управление",
                      _button_labels(callback.message.answers[-1][1]))

    def test_panel_screen_shows_counts(self):
        self.approved_cheat(title="Производная")
        bot.create_cheat(title="Шпаргалка", content="Формулы", status="pending")
        callback = self.callback("cheat:panel", chat_id=MODERATOR_ID)
        run(bot.cb_cheat_panel(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Управление читами", text)
        self.assertIn("Опубликовано: 1 чит · 0 папок", text)
        self.assertIn("На проверке: 1 чит · 0 папок", text)
        for expected in ("Добавить чит", "Создать папку", "На проверке · 1"):
            self.assertIn(expected, _button_labels(markup))

    def test_addcheat_command_is_moderator_only(self):
        message = self.message(text="/addcheat Шпаргалка | Формула Эйлера")
        run(bot.cmd_add_cheat(message))
        self.assertEqual(bot.cheat_stats()["cheats"], 0)
        self.assertEqual(message.answers, [("Команда недоступна", None)])

        message = self.message(chat_id=MODERATOR_ID,
                               text="/addcheat Шпаргалка | Формула Эйлера")
        run(bot.cmd_add_cheat(message))
        self.assertEqual(bot.cheat_stats()["cheats"], 1)
        cheat = self.last_cheat()
        self.assertEqual(cheat["status"], "approved")
        self.assertEqual(cheat["title"], "Шпаргалка")
        self.assertEqual(cheat["content"], "Формула Эйлера")
        self.assertIsNone(cheat["created_by"])
        self.assertEqual(cheat["author_name"], "")

    def test_addcheat_command_explains_format(self):
        message = self.message(chat_id=MODERATOR_ID, text="/addcheat без палочки")
        run(bot.cmd_add_cheat(message))
        self.assertIn("Формат", message.answers[-1][0])
        self.assertEqual(bot.cheat_stats()["cheats"], 0)

    def test_panel_quick_add_publishes_immediately_without_author(self):
        folder_id = self.approved_folder(title="Математика")
        run(bot.cb_cheat_add_pick(
            self.callback(f"cheat:addpick:{folder_id}", chat_id=MODERATOR_ID)
        ))
        self.assertEqual(
            bot.get_user_settings(MODERATOR_ID)["pending_action"],
            f"cheat_submit:{folder_id}",
        )
        message = self.message(chat_id=MODERATOR_ID,
                               text="Производная\nПравила дифференцирования")
        run(bot.cmd_text_schedule(message))

        cheat = self.last_cheat()
        self.assertEqual(cheat["status"], "approved")
        self.assertEqual(cheat["folder_id"], folder_id)
        self.assertIsNone(cheat["created_by"])
        self.assertEqual(cheat["author_name"], "")
        self.assertEqual(len(bot.search_cheats("производная")), 1)
        # Заявка на проверку не создаётся — публикация сразу.
        self.assertEqual(bot.cheat_stats()["pending_cheats"], 0)
        self.assertEqual(self.fake_bot.texts_for(MODERATOR_ID), [])
        self.assertIn("Чит опубликован", message.answers[-1][0])


class TestCheatFolders(CheatTestCase):
    def test_folder_suggestion_is_moderated(self):
        run(bot.cb_cheat_folder_kind(self.callback("cheat:folder_kind:topic")))
        self.assertEqual(
            bot.get_user_settings(USER_ID)["pending_action"],
            "folder_submit:topic",
        )
        message = self.message(text="Теория вероятностей\nФормулы и задачи")
        run(bot.cmd_text_schedule(message))

        folder = self.last_folder()
        self.assertEqual(folder["status"], "pending")
        self.assertEqual(folder["kind"], "topic")
        self.assertEqual(folder["description"], "Формулы и задачи")
        self.assertEqual(folder["created_by"], USER_ID)
        self.assertEqual(bot.list_cheat_folders()[1], 0)
        self.assertIn("Отправлено на проверку", message.answers[-1][0])
        markup = self.fake_bot.markup_for(MODERATOR_ID)
        self.assertIn(f"cheat:mod:f:{folder['id']}:ok", _button_callbacks(markup))

        # На папку без публикации подписаться нельзя.
        run(bot.cb_cheat_subscribe(self.callback(f"cheat:sub:{folder['id']}:1")))
        self.assertFalse(bot.cheat_folder_subscription(USER_ID, folder["id"]))

        run(bot.cb_cheat_moderation(
            self.callback(f"cheat:mod:f:{folder['id']}:ok", chat_id=MODERATOR_ID)
        ))
        self.assertEqual(bot.get_cheat_folder(folder["id"])["status"], "approved")
        self.assertEqual(bot.list_cheat_folders()[1], 1)
        self.assertIn("опубликована", " ".join(self.fake_bot.texts_for(USER_ID)))

    def test_subscription_toggles_and_lists_my_folders(self):
        folder_id = self.approved_folder(title="Математика")
        other_id = self.approved_folder(title="Физика")
        run(bot.cb_cheat_subscribe(self.callback(f"cheat:sub:{folder_id}:1")))
        self.assertTrue(bot.cheat_folder_subscription(USER_ID, folder_id))
        self.assertEqual(bot.subscribed_cheat_folders(USER_ID)[0]["id"],
                         folder_id)

        callback = self.callback("cheat:my")
        run(bot.cb_cheat_my_folders(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Мои папки", text)
        labels = _button_labels(markup)
        self.assertIn(f"cheat:folder:{folder_id}:0", _button_callbacks(markup))
        self.assertNotIn(f"cheat:folder:{other_id}:0", _button_callbacks(markup))
        self.assertTrue(any(label.startswith("✓ ") for label in labels))

        run(bot.cb_cheat_subscribe(self.callback(f"cheat:sub:{folder_id}:0")))
        self.assertFalse(bot.cheat_folder_subscription(USER_ID, folder_id))
        self.assertEqual(bot.subscribed_cheat_folders(USER_ID), [])

    def test_subscribers_receive_new_cheats(self):
        folder_id = self.approved_folder(title="Математика")
        bot.subscribe_cheat_folder(SUBSCRIBER_ID, folder_id)
        bot.subscribe_cheat_folder(USER_ID, folder_id)  # автор тоже подписан
        cheat_id = bot.create_cheat(
            title="Шпаргалка", content="Формулы", folder_id=folder_id,
            status="pending", created_by=USER_ID,
        )
        run(bot.cb_cheat_moderation(
            self.callback(f"cheat:mod:c:{cheat_id}:ok", chat_id=MODERATOR_ID)
        ))

        subscriber_texts = self.fake_bot.texts_for(SUBSCRIBER_ID)
        self.assertTrue(any("Новый чит в папке" in text
                            for text in subscriber_texts))
        # Автор получает одно уведомление о решении и без копии карточки.
        author_texts = self.fake_bot.texts_for(USER_ID)
        self.assertEqual(len(author_texts), 1)
        self.assertIn("опубликован", author_texts[0])

        # Отписка от папки отключает уведомления.
        bot.subscribe_cheat_folder(SUBSCRIBER_ID, folder_id, enabled=False)
        second_id = bot.create_cheat(
            title="Вторая", content="Ещё", folder_id=folder_id, status="pending",
        )
        self.fake_bot.messages.clear()
        run(bot.cb_cheat_moderation(
            self.callback(f"cheat:mod:c:{second_id}:ok", chat_id=MODERATOR_ID)
        ))
        self.assertEqual(self.fake_bot.texts_for(SUBSCRIBER_ID), [])

    def test_single_teacher_match_is_linked_to_directory(self):
        member = bot.STAFF_BY_ID[69]  # Аглиуллина Фирдаус Хуснулловна
        run(bot.cb_cheat_folder_kind(self.callback("cheat:folder_kind:teacher")))
        run(bot.cmd_text_schedule(self.message(text="Аглиуллина")))
        folder = self.last_folder()
        self.assertEqual(folder["staff_id"], member.staff_id)
        self.assertEqual(folder["title"], member.full_name)
        self.assertEqual(folder["kind"], "teacher")
        self.assertEqual(folder["status"], "pending")

    def test_ambiguous_teacher_is_clarified_before_creation(self):
        run(bot.cb_cheat_folder_kind(self.callback("cheat:folder_kind:teacher")))
        message = self.message(text="Карамов\nЛекции и практика")
        run(bot.cmd_text_schedule(message))

        # Папка ещё не создана: ждём выбора.
        self.assertIsNone(self.last_folder())
        self.assertEqual(bot.get_user_settings(USER_ID)["pending_action"], "")
        markup = message.answers[-1][1]
        callbacks = _button_callbacks(markup)
        self.assertIn("cheat:staff:0", callbacks)
        staff_ids = [int(value.split(":")[2]) for value in callbacks
                     if value.startswith("cheat:staff:") and value != "cheat:staff:0"]
        self.assertGreaterEqual(len(staff_ids), 2)

        run(bot.cb_cheat_staff_pick(self.callback(f"cheat:staff:{staff_ids[0]}")))
        folder = self.last_folder()
        self.assertEqual(folder["staff_id"], staff_ids[0])
        self.assertEqual(folder["title"],
                         bot.STAFF_BY_ID[staff_ids[0]].full_name)
        self.assertEqual(folder["description"], "Лекции и практика")
        self.assertEqual(folder["status"], "pending")

    def test_ambiguous_teacher_can_keep_typed_title(self):
        run(bot.cb_cheat_folder_kind(self.callback("cheat:folder_kind:teacher")))
        run(bot.cmd_text_schedule(self.message(text="Карамов")))
        run(bot.cb_cheat_staff_pick(self.callback("cheat:staff:0")))
        folder = self.last_folder()
        self.assertEqual(folder["title"], "Карамов")
        self.assertIsNone(folder["staff_id"])
        self.assertEqual(folder["status"], "pending")

    def test_duplicate_folder_is_not_created(self):
        self.approved_folder(title="Математика")
        run(bot.cb_cheat_folder_kind(self.callback("cheat:folder_kind:topic")))
        message = self.message(text="математика")
        run(bot.cmd_text_schedule(message))
        self.assertEqual(bot.list_cheat_folders()[1], 1)
        self.assertEqual(bot.cheat_stats()["pending_folders"], 0)
        self.assertIn("Такая папка уже есть", message.answers[-1][0])

    def test_folder_screen_lists_its_cheats(self):
        folder_id = self.approved_folder(title="Математика")
        self.approved_cheat(title="Производная", folder_id=folder_id)
        self.approved_cheat(title="Интеграл", folder_id=folder_id)
        self.approved_cheat(title="Чужой", folder_id=None)
        callback = self.callback(f"cheat:folder:{folder_id}:0")
        run(bot.cb_cheat_folder(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Математика", text)
        labels = _button_labels(markup)
        self.assertIn("Производная", labels)
        self.assertIn("Интеграл", labels)
        self.assertNotIn("Чужой", labels)
        self.assertIn("Подписаться", labels)

    def test_folder_without_teacher_in_directory_keeps_title(self):
        run(bot.cb_cheat_folder_kind(self.callback("cheat:folder_kind:teacher")))
        run(bot.cmd_text_schedule(self.message(text="Новый Преподаватель")))
        folder = self.last_folder()
        self.assertEqual(folder["title"], "Новый Преподаватель")
        self.assertIsNone(folder["staff_id"])
        self.assertEqual(folder["status"], "pending")

    def test_moderator_creates_folder_immediately(self):
        run(bot.cb_cheat_panel(self.callback("cheat:panel:kind:topic",
                                             chat_id=MODERATOR_ID)))
        self.assertEqual(
            bot.get_user_settings(MODERATOR_ID)["pending_action"],
            "folder_submit:topic",
        )
        run(bot.cmd_text_schedule(
            self.message(chat_id=MODERATOR_ID, text="Сопромат")
        ))
        folder = self.last_folder()
        self.assertEqual(folder["status"], "approved")
        self.assertIsNone(folder["created_by"])
        self.assertEqual(folder["author_name"], "")
        self.assertEqual(bot.cheat_stats()["pending_folders"], 0)


class TestCheatDeletion(CheatTestCase):
    def test_cheat_deletion_needs_confirmation_and_hides_it(self):
        cheat_id = self.approved_cheat(title="Шпаргалка")
        callback = self.callback(f"cheat:del:c:{cheat_id}", chat_id=MODERATOR_ID)
        run(bot.cb_cheat_delete(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Удалить чит?", text)
        self.assertIn(f"cheat:del:c:{cheat_id}:yes", _button_callbacks(markup))
        self.assertEqual(bot.get_cheat(cheat_id)["status"], "approved")

        run(bot.cb_cheat_delete(
            self.callback(f"cheat:del:c:{cheat_id}:yes", chat_id=MODERATOR_ID)
        ))
        self.assertEqual(bot.get_cheat(cheat_id)["status"], "deleted")
        self.assertEqual(bot.list_cheats()[1], 0)
        self.assertEqual(bot.search_cheats("шпаргалка"), [])

    def test_folder_deletion_keeps_its_cheats_public(self):
        folder_id = self.approved_folder(title="Математика")
        cheat_id = self.approved_cheat(title="Производная", folder_id=folder_id)
        bot.subscribe_cheat_folder(SUBSCRIBER_ID, folder_id)
        run(bot.cb_cheat_delete(
            self.callback(f"cheat:del:f:{folder_id}:yes", chat_id=MODERATOR_ID)
        ))
        self.assertEqual(bot.get_cheat_folder(folder_id)["status"], "deleted")
        self.assertEqual(bot.list_cheat_folders()[1], 0)
        self.assertEqual(bot.cheat_folder_subscribers(folder_id), [])
        cheat = bot.get_cheat(cheat_id)
        self.assertEqual(cheat["status"], "approved")
        self.assertIsNone(cheat["folder_id"])
        # После удаления папки её название больше не участвует в поиске.
        self.assertEqual(bot.search_cheats("математика"), [])
        self.assertEqual(len(bot.search_cheats("производная")), 1)


class TestCheatScreens(CheatTestCase):
    def test_home_screen_counts_and_buttons(self):
        folder_id = self.approved_folder(title="Математика")
        self.approved_cheat(title="Производная", folder_id=folder_id)
        bot.subscribe_cheat_folder(USER_ID, folder_id)
        callback = self.callback("cheats")
        run(bot.cb_cheats(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Читы", text)
        self.assertIn("облегчает учёбу", text)
        self.assertIn("1 чит", text)
        self.assertIn("1 папка", text)
        self.assertIn("Моих подписок: 1", text)
        labels = _button_labels(markup)
        for expected in ("Поиск по ключевым словам", "Список читов", "Папки",
                         "Мои папки", "Предложить чит", "Предложить папку"):
            self.assertIn(expected, labels)

    def test_search_button_waits_for_query_and_paginates(self):
        for index in range(10):
            self.approved_cheat(title=f"Билет {index}", content="математика")
        run(bot.cb_cheat_search(self.callback("cheat:search")))
        self.assertEqual(bot.get_user_settings(USER_ID)["pending_action"],
                         "cheat_search")

        message = self.message(text="Билет")
        run(bot.cmd_text_schedule(message))
        self.assertEqual(bot.get_user_settings(USER_ID)["pending_action"], "")
        text, markup = message.answers[-1]
        self.assertIn("Поиск: «Билет»", text)
        self.assertIn("Найдено читов: 10", text)
        self.assertIn("cheat:srch:1", _button_callbacks(markup))

        # Страница результатов берёт сохранённый запрос.
        callback = self.callback("cheat:srch:1")
        run(bot.cb_cheat_search_results(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Поиск: «Билет»", text)
        self.assertIn("cheat:srch:0", _button_callbacks(markup))

    def test_search_without_results(self):
        message = self.message(text="читы квантовая телепортация")
        run(bot.cmd_text_schedule(message))
        text, _markup = message.answers[-1]
        self.assertIn("Ничего не найдено", text)

    def test_text_command_opens_section(self):
        message = self.message(text="читы")
        run(bot.cmd_text_schedule(message))
        self.assertIn("Читы", message.answers[-1][0])
        self.assertIn("Поиск по ключевым словам",
                      _button_labels(message.answers[-1][1]))

    def test_cheats_command_searches_with_argument(self):
        self.approved_cheat(title="Производная", content="Правила")
        message = self.message(text="/cheats производная")
        run(bot.cmd_cheats(message))
        text, _markup = message.answers[-1]
        self.assertIn("Поиск: «производная»", text)

    def test_cheat_card_is_public_and_has_no_author(self):
        folder_id = self.approved_folder(title="Математика")
        cheat_id = bot.create_cheat(
            title="Производная", content="Правила", folder_id=folder_id,
            keywords="экзамен", status="approved",
            created_by=USER_ID, author_name="Иван Петров (@ivan)",
        )
        callback = self.callback(f"cheat:open:{cheat_id}:list:0")
        run(bot.cb_cheat_open(callback))
        text, markup = callback.message.answers[-1]
        self.assertIn("Производная", text)
        self.assertIn("Папка: Математика", text)
        self.assertIn("Ключевые слова: экзамен", text)
        self.assertIn("Правила", text)
        self.assertNotIn("Иван Петров", text)
        self.assertNotIn("@ivan", text)
        self.assertNotIn("админ", text.lower())
        self.assertNotIn("модератор", text.lower())
        callbacks = _button_callbacks(markup)
        self.assertIn("cheat:list:0", callbacks)
        self.assertIn(f"cheat:folder:{folder_id}:0", callbacks)
        # Удаление доступно только проверяющему.
        self.assertNotIn(f"cheat:del:c:{cheat_id}", callbacks)

    def test_pending_cheat_cannot_be_opened(self):
        cheat_id = bot.create_cheat(title="Шпаргалка", content="Формулы",
                                    status="pending")
        callback = self.callback(f"cheat:open:{cheat_id}:list:0")
        run(bot.cb_cheat_open(callback))
        self.assertEqual(callback.callback_answers[-1], ("Чит не найден", True))
        self.assertEqual(callback.message.answers, [])

    def test_photo_cheat_is_sent_as_photo(self):
        cheat_id = self.approved_cheat(title="Конспект", content="Страница 1",
                                       media_type="photo",
                                       media_file_id="file-1")
        callback = self.callback(f"cheat:open:{cheat_id}:list:0")
        run(bot.cb_cheat_open(callback))
        self.assertEqual(len(callback.message.photos), 1)
        photo, caption, markup = callback.message.photos[0]
        self.assertEqual(photo, "file-1")
        self.assertIn("Конспект", caption)
        self.assertLessEqual(len(caption), 1000)
        self.assertIn("cheat:list:0", _button_callbacks(markup))

    def test_cancel_clears_pending_mode(self):
        run(bot.cb_cheat_new_pick(self.callback("cheat:newpick:0")))
        run(bot.cb_cheat_cancel(self.callback("cheat:cancel")))
        self.assertEqual(bot.get_user_settings(USER_ID)["pending_action"], "")
        message = self.message(text="Просто текст")
        run(bot.cmd_text_schedule(message))
        self.assertEqual(bot.cheat_stats()["pending_cheats"], 0)

    def test_main_menu_has_cheats_button(self):
        markup = bot.main_keyboard(False, has_group=True)
        self.assertIn("cheats", _button_callbacks(markup))

    def test_group_chat_sees_no_submit_buttons(self):
        callback = self.callback("cheats")
        callback.message.chat.type = "group"
        run(bot.cb_cheats(callback))
        labels = _button_labels(callback.message.answers[-1][1])
        self.assertIn("Список читов", labels)
        self.assertNotIn("Предложить чит", labels)
        self.assertNotIn("Предложить папку", labels)

    def test_group_subscription_requires_chat_admin(self):
        folder_id = self.approved_folder(title="Математика")
        self.fake_bot.member_status = "member"
        callback = self.callback(f"cheat:sub:{folder_id}:1")
        callback.message.chat.type = "group"
        run(bot.cb_cheat_subscribe(callback))
        self.assertFalse(bot.cheat_folder_subscription(USER_ID, folder_id))
        self.assertEqual(callback.callback_answers[-1][1], True)

        self.fake_bot.member_status = "administrator"
        callback = self.callback(f"cheat:sub:{folder_id}:1")
        callback.message.chat.type = "group"
        run(bot.cb_cheat_subscribe(callback))
        self.assertTrue(bot.cheat_folder_subscription(USER_ID, folder_id))

    def test_cheat_mode_does_not_swallow_later_commands(self):
        """Режим ожидания читов снимается после первого же сообщения."""
        bot.set_user_group(USER_ID, 508)
        bot.set_pending_action(USER_ID, "cheat_search")
        message = self.message(text="расписание")
        with mock.patch.object(bot, "_handle_date",
                               mock.AsyncMock()) as handle_date:
            run(bot.cmd_text_schedule(message))
        self.assertFalse(handle_date.called)
        self.assertEqual(bot.get_user_settings(USER_ID)["pending_action"], "")

        message = self.message(text="расписание")
        with mock.patch.object(bot, "_handle_date",
                               mock.AsyncMock()) as handle_date:
            run(bot.cmd_text_schedule(message))
        self.assertTrue(handle_date.called)


if __name__ == "__main__":
    unittest.main()

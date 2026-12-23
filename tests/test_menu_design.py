# -*- coding: utf-8 -*-
"""Дизайн: новогодняя палитра, логотип в шапке, картинки меню.

Ключевые обещания, которые здесь закреплены тестами:

  * палитра новогодняя — кремовый холст, фирменный красный, ёлочный
    зелёный и золотой; посторонних оттенков в константах рендера нет;
  * в шапке карточки расписания стоит логотип, а не иконка календаря;
  * экраны меню (главное меню, выбор группы, преподаватели, читы,
    уведомления, помощь, рассылка) уходят картинкой с подписью и
    кнопками; шаги выбора группы правят ту же картинку на месте;
  * подпись длиннее лимита Telegram уходит обычным текстом;
  * повторная отправка той же картинки идёт по file_id, а не файлом;
  * в текстах бота нет цветных эмодзи.
"""

import re
import unittest
from pathlib import Path
from types import SimpleNamespace

from PIL import Image

import menu_art
from test_group_selection import (
    RecordingCallback,
    RecordingMessage,
    _button_labels,
)
from test_schedule_bot import DBTestCase, bot, lesson, run

ROOT = Path(__file__).resolve().parent.parent
HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")
# Цветные эмодзи (включая значки-эмодзи и селектор эмодзи-стиля).
COLOR_EMOJI = re.compile(
    "[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]"
)
# Монохромные значки текстового начертания — их оставляем.
TEXT_SYMBOLS = {"\u2713"}  # ✓


class TestBrandAssets(unittest.TestCase):
    def test_every_scene_file_exists_and_is_cover_cropped(self):
        self.assertTrue(menu_art.SCENES)
        for name, filename in menu_art.SCENES.items():
            path = menu_art.MENU_DIR / filename
            self.assertTrue(path.is_file(), f"нет сцены {name}: {path}")
            self.assertEqual(menu_art.scene(name).size,
                             (menu_art.CARD_WIDTH, menu_art.CARD_HEIGHT))

    def test_unknown_scene_is_rejected(self):
        with self.assertRaises(KeyError):
            menu_art.scene("нет-такой")

    def test_logo_keeps_aspect_and_takes_any_color(self):
        aspect = menu_art.logo_aspect()
        self.assertGreater(aspect, 1.3)
        self.assertLess(aspect, 1.8)
        logo = menu_art.logo_image(60, "#FFFFFF")
        self.assertEqual(logo.mode, "RGBA")
        self.assertEqual(logo.height, 60)
        self.assertEqual(logo.width, round(60 * aspect))
        self.assertEqual(logo.getpixel((0, 0)), (255, 255, 255, 0))
        # центр логотипа — плотный цвет
        center = logo.getpixel((logo.width // 2, logo.height // 3))
        self.assertEqual(center[:3], (255, 255, 255))
        self.assertGreater(center[3], 240)

    def test_menu_card_has_logo_chip_with_title(self):
        card = menu_art.menu_card("menu", "Меню")
        self.assertEqual(card.size, (menu_art.CARD_WIDTH, menu_art.CARD_HEIGHT))
        # плашка в левом нижнем углу: красная, с белым логотипом
        self.assertEqual(card.getpixel((60, menu_art.CARD_HEIGHT - 60)), menu_art.BRAND)
        self.assertEqual(card.getpixel((menu_art.CARD_WIDTH - 10, 10)),
                         menu_art.scene("menu").getpixel(
                             (menu_art.CARD_WIDTH - 10, 10)))
        data = menu_art.menu_card_bytes("menu", "Меню")
        self.assertTrue(data.startswith(b"\xff\xd8"), "это не JPEG")

    def test_bot_knows_every_scene(self):
        self.assertEqual(set(bot.MENU_TITLES), set(menu_art.SCENES))

    def test_dockerfile_copies_menu_art(self):
        dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
        self.assertIn("COPY menu_art.py .", dockerfile)
        self.assertIn("COPY assets ./assets", dockerfile)


class TestNewYearPalette(unittest.TestCase):
    def test_render_palette_is_new_year(self):
        names = [name for name in dir(bot)
                 if (name.startswith("S_") or name.startswith("COL_"))
                 and isinstance(getattr(bot, name), str)
                 and HEX.match(getattr(bot, name))]
        self.assertGreater(len(names), 25)
        # фирменный красный и кремовый фон — как на новогоднем референсе
        self.assertEqual(bot.S_PURPLE, "#B43325")
        self.assertEqual(bot.COL_ACCENT, "#B43325")
        self.assertEqual(bot.S_BG, "#FEF1D7")
        self.assertEqual(bot.COL_BG, "#FEF1D7")
        # все цвета палитры — из новогодней гаммы: холодных серых
        # (r == g == b, кроме белого) в палитре нет
        for name in names:
            value = getattr(bot, name)
            red, green, blue = (int(value[i:i + 2], 16) for i in (1, 3, 5))
            self.assertFalse(red == green == blue and value != "#FFFFFF",
                             f"{name}={value} — холодный серый вне новогодней палитры")

    def test_statuses_differ_by_hue(self):
        # «добавлено» — ёлочный зелёный, «изменено» — золотой,
        # «отменено» — красный шар; все три различимы между собой.
        self.assertNotEqual(bot.S_GREEN, bot.S_PURPLE)
        self.assertNotEqual(bot.S_AMBER, bot.S_PURPLE)
        self.assertNotEqual(bot.S_GREEN, bot.S_AMBER)
        self.assertNotEqual(bot.S_GREEN, bot.S_GREEN_L)
        self.assertNotEqual(bot.S_RED_PILL, bot.S_CARD)
        self.assertNotEqual(bot.S_AMBER_L, bot.S_RED_L)

    def test_no_color_emoji_in_bot_texts(self):
        source = (ROOT / "bot.py").read_text(encoding="utf-8")
        found = sorted(set(COLOR_EMOJI.findall(source)) - TEXT_SYMBOLS)
        self.assertEqual(found, [], f"цветные эмодзи в bot.py: {found}")


class TestScheduleHeaderLogo(DBTestCase):
    def schedule(self):
        return bot.Schedule(
            date=bot.date(2026, 9, 7), group=bot.GROUP_NAME,
            lessons=[lesson("I", None, "Математика", "УК307",
                            "Арнаутова А.В.", "08:30", "09:50")],
        )

    def test_header_shows_logo_instead_of_calendar(self):
        bot.render_schedule_image(self.schedule())
        plan = bot._LAST_RENDER["plan"]
        self.assertEqual(bot._LAST_RENDER["problems"], [])
        logos = [op for op in plan["ops"] if op["op"] == "logo"]
        self.assertEqual(len(logos), 1)
        logo = logos[0]
        self.assertEqual(logo["id"], "header:logo")
        self.assertEqual(logo["color"], "#FFFFFF")
        # плашка под логотипом — красная
        badge = next(op for op in plan["ops"] if op.get("id") == "header:icon:bg")
        self.assertEqual(badge["fill"], bot.S_PURPLE)
        self.assertLess(logo["box"][0], badge["box"][2])
        self.assertGreater(logo["box"][2], badge["box"][0])
        header = plan["owners"]["header"]
        self.assertGreaterEqual(logo["box"][1], header[1])
        self.assertLessEqual(logo["box"][3], header[3])
        # иконки календаря в шапке больше нет
        self.assertFalse([op for op in plan["ops"]
                          if op["op"] == "icon" and op.get("owner") == "header"
                          and op.get("name") == "calendar"])

    def test_logo_is_actually_drawn_on_png(self):
        path = bot.render_schedule_image(self.schedule())
        plan = bot._LAST_RENDER["plan"]
        logo = next(op for op in plan["ops"] if op["op"] == "logo")
        x0, y0, x1, y1 = (int(round(v)) for v in logo["box"])
        with Image.open(path) as image:
            crop = image.convert("L").crop((x0, y0, x1, y1))
        # белый штрих на красной плашке: есть и светлые, и тёмные пиксели
        self.assertGreater(crop.getextrema()[1], 235)
        self.assertLess(crop.getextrema()[0], 80)


class FileIdMessage(RecordingMessage):
    """Ответ на фото содержит file_id — как настоящий Telegram."""

    async def answer_photo(self, photo, caption=None, reply_markup=None,
                           **kwargs):
        await super().answer_photo(photo, caption, reply_markup, **kwargs)
        return SimpleNamespace(
            message_id=900 + len(self.photos),
            photo=[SimpleNamespace(file_id="cached-file-id")],
        )


class TestMenuScreens(DBTestCase):
    def setUp(self):
        super().setUp()
        bot._CHAT_SESSIONS.clear()
        bot._PHOTO_FILE_IDS.clear()
        self.addCleanup(bot._CHAT_SESSIONS.clear)
        self.addCleanup(bot._PHOTO_FILE_IDS.clear)

    def test_start_without_group_sends_groups_picture(self):
        message = RecordingMessage(chat_id=610001, text="/start")
        run(bot.cmd_start(message))
        self.assertEqual(len(message.photos), 1)
        photo, caption, markup = message.photos[0]
        self.assertIn("Выберите курс", caption)
        self.assertIn("1 курс", _button_labels(markup))
        self.assertTrue(Path(str(photo.path)).is_file())
        self.assertIn("groups", Path(str(photo.path)).name)

    def test_main_menu_is_a_picture_with_group_name(self):
        bot.set_user_group(610002, 508)
        message = RecordingMessage(chat_id=610002, text="/start")
        run(bot.cmd_start(message))
        self.assertEqual(len(message.photos), 1)
        photo, caption, markup = message.photos[0]
        self.assertIn("ЭС7-24", caption)
        self.assertNotIn("Читы", _button_labels(markup))
        self.assertIn("menu", Path(str(photo.path)).name)

    def test_menu_callback_switches_picture(self):
        bot.set_user_group(610003, 508)
        host = RecordingMessage(chat_id=610003, text=".")
        run(bot.cb_menu(RecordingCallback("menu", host)))
        self.assertEqual(len(host.photos), 1)
        self.assertIn("ЭС7-24", host.photos[0][1])
        run(bot.cb_teacher(RecordingCallback("teacher", host)))
        self.assertEqual(len(host.photos), 2)
        self.assertIn("teachers", Path(str(host.photos[1][0].path)).name)

    def test_group_steps_edit_the_same_picture(self):
        host = RecordingMessage(chat_id=610004, text="/groups")
        run(bot.cmd_groups(host))
        self.assertEqual(len(host.photos), 1)
        run(bot.cb_groups_course(RecordingCallback("groups:course:3", host)))
        # шаг 2 не плодит сообщения: та же картинка, новая подпись и кнопки
        self.assertEqual(len(host.photos), 1)
        self.assertEqual(len(host.media_edits), 1)
        caption, markup = host.edits[-1]
        self.assertIn("3 курс", caption)
        self.assertIn("ЭС", _button_labels(markup))
        run(bot.cb_groups_courses(RecordingCallback("groups:courses", host)))
        self.assertEqual(len(host.photos), 1)
        self.assertEqual(len(host.media_edits), 2)
        self.assertIn("1 курс", _button_labels(host.edits[-1][1]))

    def test_cheats_command_redirects_to_forum(self):
        message = RecordingMessage(chat_id=610005, text="/cheats")
        run(bot.cmd_cheats(message))
        self.assertEqual(len(message.photos), 0)
        self.assertIn("перенесены", message.answers[-1][0])
        button = message.answers[-1][1].inline_keyboard[0][0]
        self.assertEqual(button.url, bot.FORUM_URL)

        host = RecordingMessage(chat_id=610005, text=".")
        run(bot.cb_help(RecordingCallback("help", host)))
        self.assertEqual(len(host.photos), 1)
        self.assertIn("help", Path(str(host.photos[0][0].path)).name)

    def test_start_group_deep_link_saves_selected_group(self):
        message = RecordingMessage(chat_id=610006, text="/start group_508")
        run(bot.cmd_start(message))
        self.assertEqual(bot.get_user_settings(610006)["group_id"], 508)
        self.assertIn("ЭС7-24", message.photos[0][1])

    def test_too_long_caption_falls_back_to_text(self):
        message = RecordingMessage(chat_id=610006, text=".")
        long_text = "а" * (bot.CAPTION_MAX + 1)
        run(bot._send_menu(message, "menu", long_text))
        self.assertEqual(message.photos, [])
        self.assertEqual(message.answers[-1][0], long_text)

    def test_repeated_picture_is_sent_by_file_id(self):
        path = bot.menu_card_path("menu", "Меню")
        message = FileIdMessage(chat_id=610007, text=".")
        run(bot.deliver(message, photo=path, caption="Раз"))
        self.assertNotIsInstance(message.photos[-1][0], str)
        run(bot.deliver(message, photo=path, caption="Два"))
        self.assertEqual(message.photos[-1][0], "cached-file-id")

    def test_missing_scene_falls_back_to_text(self):
        message = RecordingMessage(chat_id=610008, text=".")
        with unittest.mock.patch.dict(menu_art.SCENES, {"menu": "нет.jpg"}), \
                unittest.mock.patch.object(bot.logger, "exception"):
            run(bot._send_menu(message, "menu", "<b>Меню</b>"))
        self.assertEqual(message.photos, [])
        self.assertEqual(message.answers[-1][0], "<b>Меню</b>")


if __name__ == "__main__":
    unittest.main()

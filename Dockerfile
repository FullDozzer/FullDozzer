FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY bot.py .
COPY staff_directory.py .
COPY schedule_icons.py .
COPY menu_art.py .
COPY fonts ./fonts
COPY assets ./assets

RUN mkdir -p /app/data
RUN mkdir -p /app/data/images
# Кэш аналитики (топ преподавателей, график нагрузки) — часть того же volume.
RUN mkdir -p /app/data/analytics

# Проверяем наличие шрифтов во время сборки
RUN test -f /app/fonts/DejaVuSans.ttf
RUN test -f /app/fonts/DejaVuSans-Bold.ttf
RUN test -f /app/assets/icons/calendar.svg
RUN test -f /app/assets/icons/clock.svg
RUN test -f /app/assets/icons/user.svg
RUN test -f /app/assets/icons/graduation-cap.svg
# Фирменная графика: логотип и сцены меню
RUN test -f /app/assets/logo/logo.png
RUN test -f /app/assets/menu/menu.jpg
RUN test -f /app/assets/menu/groups.jpg

CMD ["python", "-u", "bot.py"]

# Зимний шар для Tavo

*A draggable snow globe plugin for Tavo with swappable figures. Russian and English.*

## Управление

| Жест | Действие |
|---|---|
| Нажатие | шар качается, взлетает снег |
| Перетаскивание | перемещение по экрану, место запоминается |
| Долгое нажатие | меню: фигурки, булавка, возврат в правый верхний угол |

Фигурки: ёлка, белая ёлка, олень, Стрения.

**Булавка** закрепляет шар на месте: он тянется за пальцем или мышью по кругу, вверх и вниз и пружинит обратно. Повторное нажатие булавки открепляет.

![Шар и меню](docs/menu.png)

## Установка

1. Скачать [winter-snow-globe.tpg](https://github.com/mercazazel-sudo/Tavo-SnowGlobe/raw/main/dist/winter-snow-globe.tpg).
2. В Tavo: **Settings → Plugins**, кнопка импорта справа сверху.
3. Включить **Settings → Advanced Rendering** и открыть чат.

## Настройки

В настройках плагина: тумблер показа, масштаб 60–200 %, фигурка.

## Сборка

```
python tools/build.py
```

Версия для SillyTavern: [SillyTavern-SnowGlobe](https://github.com/mercazazel-sudo/SillyTavern-SnowGlobe).

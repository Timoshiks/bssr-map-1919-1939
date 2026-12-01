# -*- coding: utf-8 -*-
"""
Загрузка полных исторических сводок (ru/be Wikipedia API) и уникальных
архивных/исторических фотографий (Wikimedia Commons API) для всех 127 событий 1919–1939 гг.

Для каждого события создаётся:
  events/<EV-ID>/article.md
  events/<EV-ID>/summary.json
  events/<EV-ID>/images/01.jpg (и до 03.jpg)
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import html
import json
import os
import re
import time
import urllib.parse
import urllib.request
from typing import Any

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DOCS_DIR = os.path.join(BASE_DIR, "docs")
EVENTS_DIR = os.path.join(BASE_DIR, "events")

EVENTS_JSON_PATH = os.path.join(DATA_DIR, "events_1919_1939.json")
EVENTS_GEOJSON_PATH = os.path.join(DATA_DIR, "events_1919_1939.geojson")
EVENTS_CSV_PATH = os.path.join(DATA_DIR, "events_1919_1939.csv")
EVENTS_MD_PATH = os.path.join(DOCS_DIR, "events_1919_1939.md")

USER_AGENT = "MapProjBelarusHistory/1.0 (https://localhost; belarus-1919-1939-archive)"

# Фильтр служебных и нежелательных имён файлов на Wikimedia Commons
SKIP_FILENAME_PATTERNS = re.compile(
    r"(?:commons-logo|wiki|ambox|padlock|disambig|stub|red_pog|locator|dot\.svg|"
    r"question_book|crystal_|nuvola_|edit-|folder|magnifying|icon|arrow|symbol|"
    r"flag_of_|coat_of_arms|emblem_of|herb_|gerb_|blank_map|map_of_world|"
    r"signature|autograph|qr_code|barcode|placeholder|"
    r"cemetery|tombstone|grave|cenotaph|кладбищ|могил|надгроб)",
    re.IGNORECASE,
)

# Строгий фильтр нежелательной символики, экстремистских ресурсов и запрещённых тем РБ в фото/описаниях
BANNED_MEDIA_PATTERNS = re.compile(
    r"(?:swastika|hakenkreuz|nazi|wehrmacht|waffen|ss_|hitler|reichskriegsflagge|"
    r"свастик|вермахт|нацист|гитлер|третий\s*рейх|"
    r"pahonia|pogon|pogonia|пагоня|погоня|white-red-white|white_red_white|"
    r"бело-красно-бел|бел-чырвона-бел|\bбчб\b|\bbnr\b|\bбнр\b|radabnr|"
    r"слуцк[іи]\s+збройн|булак-балахов|балахович|куропат|курапат|хайсы|"
    r"лінія\s+сталіна|линия\s+сталина|"
    r"belsat|svaboda|svoboda|nashaniva|nasha_niva|euroradio|zerkalo|tut\.by|"
    r"charter97|nexta|spring96|viasna|reform\.by|reform\.news|flagstok|hrodna\.life|"
    r"kurjer\.info|malanka|tribuna\.com)",
    re.IGNORECASE,
)

TAIL_SECTIONS_RE = re.compile(
    r"\n==+\s*(?:Примечания|Литература|Ссылки|См\.\s*также|Источники|Библиография|"
    r"Комментарии|Заўвагі|Літаратура|Спасылкі|Гл\.\s*таксама|Крыніцы)\s*==+.*",
    re.DOTALL | re.IGNORECASE,
)

RELEVANT_SECTION_RE = re.compile(
    r"(?:истор|совет|межвоен|белорус|бсср|ссрб|литбел|польск|революц|войн|191\d|192\d|193\d|"
    r"образован|создан|строительств|индустр|реформ|перепис|деятел|биограф|жизнь|"
    r"учрежден|открыт|эконом|развит|архитектур|администрат|границ|территор|населен)",
    re.IGNORECASE,
)

# Индивидуальный маппинг (wiki_titles, commons_queries, optional be_titles) для всех 127 событий
EVENT_SOURCES: dict[str, dict[str, Any]] = {
    "EV-1919-01": {
        "wiki": ["Социалистическая Советская Республика Белоруссия", "Белорусская Советская Социалистическая Республика"],
        "commons": ["Смоленск 1918", "Smolensk 1919", "Жилунович Дмитрий", "ССРБ 1919"],
    },
    "EV-1919-02": {
        "wiki": ["Минск", "Социалистическая Советская Республика Белоруссия"],
        "commons": ["Minsk 1919", "Miensk 1919", "Минск 1919", "Губернаторский дом Минск"],
    },
    "EV-1919-03": {
        "wiki": ["Социалистическая Советская Республика Белоруссия", "История Белоруссии"],
        "commons": ["Витебск 1919", "Могилёв 1919", "Vitebsk 1918 1920", "Mogilev 1919"],
    },
    "EV-1919-04": {
        "wiki": ["be:I Усебеларускі з’езд Саветаў", "Конституция Беларуси"],
        "commons": ["Минский городской театр", "Minsk theatre 1918", "Конституция БССР 1919", "Мясников Александр"],
    },
    "EV-1919-05": {
        "wiki": ["Литовско-Белорусская Советская Социалистическая Республика"],
        "commons": ["Litbel", "Vilnius 1919", "Mickiewicz street Vilnius 1919", "Капсукас Винцас"],
    },
    "EV-1919-06": {
        "wiki": ["Советско-польская война", "Слоним"],
        "commons": ["Slonim 1919", "Слоним 1920", "Slonim old photo", "Antoni Listowski"],
    },
    "EV-1919-07": {
        "wiki": ["Стрекопытовский мятеж"],
        "commons": ["Гомель 1919", "Homiel 1919", "Gomel 1918", "Дворец Румянцевых Паскевичей 1919"],
    },
    "EV-1919-08": {
        "wiki": ["Виленская операция (1919)", "Литовско-Белорусская Советская Социалистическая Республика"],
        "commons": ["Wilno 1919", "Vilnius 1919 Polish", "Ostra Brama 1919", "Edward Rydz-Smigly 1919"],
    },
    "EV-1919-09": {
        "wiki": ["Гражданское управление восточных земель", "Гродно"],
        "commons": ["Grodno 1919", "Hrodna 1919", "Гродно 1919", "Grodno bridge 1920"],
    },
    "EV-1919-13": {
        "wiki": ["Гомельская губерния", "Гомель"],
        "commons": ["Gomel 1920", "Гомель старое фото", "Homiel Savieckaja", "Румянцевская улица Гомель"],
    },
    "EV-1919-10": {
        "wiki": ["Минская операция (1919)", "Советско-польская война"],
        "commons": ["Mińsk 1919", "Minsk August 1919", "Pilsudski Minsk 1919", "Berezina river 1919"],
    },
    "EV-1920-01": {
        "wiki": ["Майская операция (1920)", "Березинская операция (1920)"],
        "commons": ["Borisov 1920", "Barysau 1920", "Tukhachevsky 1920", "Борисов старое фото"],
    },
    "EV-1920-02": {
        "wiki": ["Июльская операция (1920)", "Советско-польская война"],
        "commons": ["Minsk 1920", "Miensk 1920", "Минск 1920", "Red Army 1920"],
    },
    "EV-1920-03": {
        "wiki": ["Гай, Гая Дмитриевич", "Июльская операция (1920)"],
        "commons": ["Гай Гая Дмитриевич", "Grodno 1920", "Hrodna 1920", "Конный корпус 1920"],
    },
    "EV-1920-04": {
        "wiki": ["Декларация о провозглашении независимости Советской Социалистической Республики Белоруссии", "Социалистическая Советская Республика Белоруссия"],
        "commons": ["Минск площадь Свободы 1920", "Minsk 1920 parade", "Червяков Александр", "Кнорин Вильгельм"],
    },
    "EV-1920-05": {
        "wiki": ["Брест", "Варшавская операция (1920)"],
        "commons": ["Brest 1920", "Brzesc 1920", "Брест-Литовск 1920", "Брестская крепость 1920"],
    },
    "EV-1920-11": {
        "wiki": ["Мозырь", "Мозырский уезд"],
        "commons": ["Mozyr old photo", "Mazyr 1920", "Мозырь старое фото", "Припять Мозырь"],
    },
    "EV-1920-06": {
        "wiki": ["Неманское сражение"],
        "commons": ["Bitwa nad Niemnem 1920", "Battle of the Niemen", "Grodno September 1920", "Lida 1920"],
    },
    "EV-1920-07": {
        "wiki": ["Срединная Литва", "Мятеж Желиговского"],
        "commons": ["Litwa Srodkowa", "Lucjan Zeligowski", "Wilno 1920", "Vilnius 1920"],
    },
    "EV-1920-10": {
        "wiki": ["Червяков, Александр Григорьевич", "Второй Всебелорусский съезд Советов"],
        "commons": ["Chervyakov Alexander", "Червяков Александр Григорьевич", "Минск 1920-е", "Дом Советов Минск"],
    },
    "EV-1921-01": {
        "wiki": ["Полесское воеводство", "Новогрудское воеводство", "Белостокское воеводство"],
        "commons": ["Pinsk 1920", "Poleskie 1920", "Пинск 1920", "Пинск улица Ленина старое фото"],
    },
    "EV-1921-02": {
        "wiki": ["Рижский мирный договор (1921)"],
        "commons": ["Treaty of Riga 1921", "Рижский мир 1921", "House of the Blackheads Riga 1921", "Adolf Joffe"],
    },
    "EV-1921-03": {
        "wiki": ["Новая экономическая политика", "Белорусская Советская Социалистическая Республика"],
        "commons": ["Минск рынок 1920", "Minsk market 1920s", "NEP 1921", "Minsk Zacharjeuskaja 1920"],
    },
    "EV-1921-04": {
        "wiki": ["Белорусский государственный университет"],
        "commons": ["Belarusian State University 1920s", "БГУ Минск", "Пичета Владимир Иванович", "BSU Minsk building"],
    },
    "EV-1921-05": {
        "wiki": ["Национальная библиотека Беларуси"],
        "commons": ["Государственная библиотека БССР", "Лавров Георгий Минск", "Библиотека Ленина Минск", "Симановский Иосиф"],
    },
    "EV-1921-06": {
        "wiki": ["Перепись населения Польши (1921)"],
        "commons": ["Brzesc nad Bugiem 1920s", "Brest 1921", "Polesie 1920s", "Брест старое фото"],
    },
    "EV-1921-07": {
        "wiki": ["Пичета, Владимир Иванович", "Белорусский государственный университет"],
        "commons": ["Picheta Vladimir", "Минск женская гимназия", "БГУ старое здание", "Minsk 1921"],
    },
    "EV-1922-01": {
        "wiki": ["Институт белорусской культуры"],
        "commons": ["Инбелкульт", "Некрашевич Степан", "Inbelkult", "Minsk 1922"],
    },
    "EV-1922-02": {
        "wiki": ["Срединная Литва", "Виленское воеводство"],
        "commons": ["Wilno 1922", "Sejm Wilenski 1922", "Vilnius 1922", "Вильно 1920-е"],
    },
    "EV-1922-03": {
        "wiki": ["Белорусский посольский клуб", "Западная Белоруссия"],
        "commons": ["Branislau Tarashkievich", "Wilno 1920s", "Замковая улица Вильно", "Vilnius 1920s"],
    },
    "EV-1922-06": {
        "wiki": ["Орловский, Кирилл Прокофьевич", "Корж, Василий Захарович"],
        "commons": ["Орловский Кирилл", "Корж Василий Захарович", "Grodno 1920s", "Беловежская пуща 1920"],
    },
    "EV-1922-04": {
        "wiki": ["Белорусский посольский клуб"],
        "commons": ["Baranavichy 1920s", "Барановичи 1920", "Baranowicze 1920", "Тарашкевич Бронислав"],
    },
    "EV-1922-05": {
        "wiki": ["Договор об образовании СССР", "Белорусская Советская Социалистическая Республика"],
        "commons": ["Minsk 1922", "Образование СССР 1922", "Большой театр Москва 1922", "Минск 1922"],
    },
    "EV-1923-01": {
        "wiki": ["Белорусизация"],
        "commons": ["Беларусізацыя", "Минск 1923", "Колас Якуб 1920", "Купала Янка 1920"],
    },
    "EV-1923-05": {
        "wiki": ["Калинковичи", "Белорусское Полесье"],
        "commons": ["Kalinkavichy", "Polesie marshes 1920s", "Торфоразработки БССР", "Полесье старое фото"],
    },
    "EV-1923-02": {
        "wiki": ["Коммунистическая партия Западной Белоруссии"],
        "commons": ["КПЗБ", "Хоружий Вера", "Białystok 1920s", "Vilnius 1923"],
    },
    "EV-1923-03": {
        "wiki": ["Молодняк (белорусская организация)", "be:Маладняк (літаратурнае аб’яднанне)"],
        "commons": ["Маладняк", "Чарот Міхась", "Дудар Алесь", "Трус Паўлюк"],
    },
    "EV-1923-04": {
        "wiki": ["Беловежская пуща", "Пружаны"],
        "commons": ["Bialowieza 1920s", "Pruzany 1920s", "Пружаны старое фото", "Беловежская пуща 1920-е"],
    },
    "EV-1924-01": {
        "wiki": ["Первое укрупнение Белорусской ССР"],
        "commons": ["Vitebsk 1924", "Витебск 1920-е", "Укрупнение БССР", "Витебск старое фото"],
    },
    "EV-1924-02": {
        "wiki": ["Первое укрупнение Белорусской ССР", "Могилёв"],
        "commons": ["Mogilev 1920s", "Могилёв 1920", "Могилёв Днепр старое фото", "Ратуша Могилёв старое фото"],
    },
    "EV-1924-05": {
        "wiki": ["Белорусизация"],
        "commons": ["Минск 1924", "Minsk 1924", "Белорусский язык 1920", "Савецкая Беларусь газета"],
    },
    "EV-1924-03": {
        "wiki": ["История административно-территориального деления Беларуси"],
        "commons": ["Minsk 1920s street", "Карта БССР 1924", "BSSR map", "Минск улица Советская 1920"],
    },
    "EV-1924-07": {
        "wiki": ["Витебская государственная академия ветеринарной медицины"],
        "commons": ["Витебск ветеринарная академия", "Vitebsk 1920", "Витебск Замковая старое фото", "Vitebsk tram 1920"],
    },
    "EV-1924-06": {
        "wiki": ["Беларусьфильм"],
        "commons": ["Беларусьфильм", "Тарич Юрий", "Корш-Саблин Владимир", "Кинематограф БССР"],
    },
    "EV-1925-01": {
        "wiki": ["Белорусская крестьянско-рабочая громада"],
        "commons": ["БСРГ", "Рак-Михайловский Симон", "Волошин Павел", "Метла Пётр"],
    },
    "EV-1925-05": {
        "wiki": ["Речица", "Второе укрупнение Белорусской ССР"],
        "commons": ["Rechytsa old photo", "Речица старое фото", "Rechitsa 1920", "Речица Днепр"],
    },
    "EV-1925-02": {
        "wiki": ["Белорусская государственная сельскохозяйственная академия"],
        "commons": ["Горки академия старое фото", "Horki academy", "BGSHA Gorki", "Горки БСХА"],
    },
    "EV-1925-04": {
        "wiki": ["Радио в Белоруссии", "Белтелерадиокомпания"],
        "commons": ["Радиостанция Минск", "Minsk 1925", "Минск радио башня", "Radio station 1920s USSR"],
    },
    "EV-1926-01": {
        "wiki": ["Возвышение (литературное объединение)"],
        "commons": ["Узвышша", "Чорный Кузьма", "Крапива Кондрат", "Бядуля Змитрок"],
    },
    "EV-1926-06": {
        "wiki": ["Национальный академический драматический театр имени Якуба Коласа"],
        "commons": ["Театр Якуба Коласа Витебск", "Vitebsk drama theatre", "Витебск площадь Тысячелетия", "Витебск театр"],
    },
    "EV-1926-02": {
        "wiki": ["Академическая конференция по реформе белорусского правописания и азбуки"],
        "commons": ["Акадэмічная канферэнцыя 1926", "Карский Евфимий", "Лёсик Язэп", "Жилунович Дмитрий"],
    },
    "EV-1926-03": {
        "wiki": ["Второе укрупнение Белорусской ССР"],
        "commons": ["Гомель 1926", "Gomel 1920s", "Гомель Советская старое фото", "Гомель вокзал старое фото"],
    },
    "EV-1926-04": {
        "wiki": ["Всесоюзная перепись населения 1926 года"],
        "commons": ["Перепись 1926", "Минск 1926", "Minsk 1926", "Белорусы 1920-е"],
    },
    "EV-1926-05": {
        "wiki": ["Лесная быль (фильм, 1926)"],
        "commons": ["Лесная быль фильм", "Lesnaya byl", "Белгоскино", "Минск кинотеатр 1920"],
    },
    "EV-1927-01": {
        "wiki": ["Белорусская крестьянско-рабочая громада"],
        "commons": ["Вильно тюрьма Лукишки", "Lukiskes prison", "Wilno 1927", "Западная Беларусь 1927"],
    },
    "EV-1927-02": {
        "wiki": ["be:Косаўскі расстрэл", "Коссово"],
        "commons": ["Kossovo Belarus", "Коссово старое фото", "Kosów Poleski", "Kossava Belarus"],
    },
    "EV-1927-03": {
        "wiki": ["Конституция Белорусской ССР (1927)", "Белорусская Советская Социалистическая Республика"],
        "commons": ["Герб БССР 1927", "Конституция БССР 1927", "Minsk 1927", "Минск 1927"],
    },
    "EV-1927-04": {
        "wiki": ["Борисовский округ", "Слуцкий округ"],
        "commons": ["Борисов 1920-е", "Barysaw old photo", "Слуцк 1920-е", "Sluck old photo"],
    },
    "EV-1927-05": {
        "wiki": ["be:Беларуская ДРЭС", "Ореховск"],
        "commons": ["БелГРЭС", "Ореховск БелГРЭС", "Orekhovsk Belarus", "Осинторф"],
    },
    "EV-1927-06": {
        "wiki": ["Добрушская бумажная фабрика"],
        "commons": ["Добруш бумажная фабрика", "Dobrush paper mill", "Добруш старое фото", "Dobrush Belarus"],
    },
    "EV-1928-01": {
        "wiki": ["Процесс 56-ти", "Белорусская крестьянско-рабочая громада"],
        "commons": ["Wilno 1928", "Суд Вильно", "Vilnius old court", "Западная Беларусь 1928"],
    },
    "EV-1928-05": {
        "wiki": ["Могилёв", "Индустриализация в СССР"],
        "commons": ["Mogilev 1928", "Могилёв Первомайская старое фото", "Могилёв 1930-е", "Могилёв завод"],
    },
    "EV-1928-02": {
        "wiki": ["Гомсельмаш"],
        "commons": ["Гомсельмаш", "Gomselmash", "Гомель завод 1930", "Гомель индустриализация"],
    },
    "EV-1928-03": {
        "wiki": ["ФанДОК"],
        "commons": ["Бобруйск старое фото", "Bobruisk 1920s", "Babrujsk 1920", "ФанДОК Бобруйск"],
    },
    "EV-1928-04": {
        "wiki": ["Национальная академия наук Беларуси"],
        "commons": ["Академия наук Минск 1930", "Лангбард Академия наук", "NAN Belarus building", "Minsk 1928"],
    },
    "EV-1929-01": {
        "wiki": ["Национальная академия наук Беларуси"],
        "commons": ["Национальная академия наук Беларуси", "Minsk Academy of Sciences 1930s", "БелАН", "Minsk 1929"],
    },
    "EV-1929-02": {
        "wiki": ["Первая пятилетка", "Белорусская Советская Социалистическая Республика"],
        "commons": ["Minsk 1929", "Первая пятилетка БССР", "Минск стройка 1930", "Индустриализация БССР"],
    },
    "EV-1929-03": {
        "wiki": ["Минский трамвай"],
        "commons": ["Минский трамвай 1929", "Minsk tram 1930", "Трамвай Минск старое фото", "Minsk tramway"],
    },
    "EV-1929-05": {
        "wiki": ["Оршанский льнокомбинат", "Обольский керамический завод"],
        "commons": ["Орша льнокомбинат", "Orsha 1930", "Орша старое фото", "Оболь завод"],
    },
    "EV-1929-04": {
        "wiki": ["Коллективизация в СССР", "Коллективизация в Белорусской ССР"],
        "commons": ["Колхоз БССР 1930", "Коллективизация 1930", "Трактор колхоз 1930", "Белоруссия крестьяне 1930"],
    },
    "EV-1930-02": {
        "wiki": ["Административно-территориальное деление Белорусской ССР"],
        "commons": ["Минск 1930", "Minsk 1930", "Miensk 1930", "Голадзед Мікалай"],
    },
    "EV-1930-03": {
        "wiki": ["Гомсельмаш"],
        "commons": ["Гомсельмаш 1930", "Гомель 1930", "Gomel 1930s", "Гомель промышленность"],
    },
    "EV-1930-05": {
        "wiki": ["Белорусский национальный технический университет", "Белорусский государственный медицинский университет"],
        "commons": ["БНТУ Минск старое", "БПИ Минск", "Minsk Polytechnic", "БГМУ Минск"],
    },
    "EV-1930-04": {
        "wiki": ["БелГРЭС"],
        "commons": ["БелГРЭС 1930", "BelGRES", "Ореховск электростанция", "Электростанция 1930 СССР"],
    },
    "EV-1930-06": {
        "wiki": ["Оршанский льнокомбинат"],
        "commons": ["Orsha linen mill", "Орша вокзал старое фото", "Орша 1930-е", "Обувная фабрика Минск"],
    },
    "EV-1931-01": {
        "wiki": ["Игнатовский, Всеволод Макарович"],
        "commons": ["Всеволод Игнатовский", "Ihnatouski Usievalad", "Ignatovsky Vsevolod"],
    },
    "EV-1931-05": {
        "wiki": ["Волковыск", "Западная Белоруссия"],
        "commons": ["Волковыск старое фото", "Wołkowysk 1930", "Vaukavysk old", "Слоним 1930"],
    },
    "EV-1931-02": {
        "wiki": ["История административно-территориального деления Беларуси"],
        "commons": ["Minsk 1931", "Минск 1931", "Minsk Lenin street 1930", "Минск проспект 1930"],
    },
    "EV-1931-03": {
        "wiki": ["КИМ (фабрика, Витебск)", "Витебск"],
        "commons": ["Витебск КИМ", "Витебск 1930-е", "Vitebsk 1930s", "Витебск фабрика"],
    },
    "EV-1931-04": {
        "wiki": ["Могилёвхимволокно", "Могилёв"],
        "commons": ["Могилёв фабрика искусственного волокна", "Mogilev 1930s", "Могилёв 1930", "Могилёв Шёлкстрой"],
    },
    "EV-1932-01": {
        "wiki": ["be:Асташынскае ўзброенае паўстанне", "Асташин"],
        "commons": ["Nowogrodek 1930s", "Новогрудок 1930", "Navahrudak old photo", "Любча замок старое фото"],
    },
    "EV-1932-02": {
        "wiki": ["Дом Правительства (Минск)", "Лангбард, Иосиф Григорьевич"],
        "commons": ["Лангбард Иосиф", "Дом Правительства Минск строительство", "Langbard Minsk", "Конструктивизм Минск"],
    },
    "EV-1932-03": {
        "wiki": ["Кобрин", "Западная Белоруссия"],
        "commons": ["Кобрин старое фото", "Kobryn 1930s", "Kobryń", "Полесье 1930"],
    },
    "EV-1932-04": {
        "wiki": ["Договор о ненападении между Польшей и Советским Союзом", "Негорелое"],
        "commons": ["Негорелое станция", "Niegoreloje", "Негорелое 1930", "Stołpce Негорелое"],
    },
    "EV-1932-05": {
        "wiki": ["Осиповичи"],
        "commons": ["Осиповичи старое фото", "Asipovichy old", "Бобруйск 1930-е", "Bobruisk 1930"],
    },
    "EV-1933-05": {
        "wiki": ["Белорусский национальный технический университет"],
        "commons": ["Политехнический институт Минск", "БПИ главный корпус", "Максимов Минск архитектура", "Minsk 1933"],
    },
    "EV-1933-01": {
        "wiki": ["Большой театр Беларуси"],
        "commons": ["Большой театр Минск", "Minsk Opera Theatre 1930", "Оперный театр Минск", "Лариса Александровская"],
    },
    "EV-1933-02": {
        "wiki": ["Реформа белорусского правописания 1933 года"],
        "commons": ["Реформа белорусского правописания 1933", "Белорусская грамматика", "Звязда газета", "Савецкая Беларусь"],
    },
    "EV-1933-03": {
        "wiki": ["Кричевцементношифер", "Кричев"],
        "commons": ["Кричев цементный завод", "Krychau", "Кричев старое фото", "Сож Кричев"],
    },
    "EV-1933-04": {
        "wiki": ["Лепель", "Железная дорога Орша — Лепель"],
        "commons": ["Лепель старое фото", "Lepel old photo", "Лепель вокзал", "Железная дорога БССР"],
    },
    "EV-1934-02": {
        "wiki": ["Союз писателей Белоруссии"],
        "commons": ["Янка Купала 1930", "Якуб Колас 1930", "Михась Лыньков", "Змитрок Бядуля"],
    },
    "EV-1934-01": {
        "wiki": ["Берёза-Картузская (концлагерь)"],
        "commons": ["Bereza Kartuska", "Бяроза-Картузская", "Bereza camp", "Берёза старое фото"],
    },
    "EV-1934-05": {
        "wiki": ["Лунинец", "Столин"],
        "commons": ["Лунинец старое фото", "Łuniniec 1930s", "Столин старое фото", "Stolin 1930s"],
    },
    "EV-1934-03": {
        "wiki": ["Дом правительства Республики Беларусь"],
        "commons": ["Дом Правительства Минск 1934", "Government House Minsk 1930s", "Площадь Ленина Минск 1930", "Дом Урада Мінск 1930"],
    },
    "EV-1934-04": {
        "wiki": ["Гомельстекло", "Костюковка (Гомель)"],
        "commons": ["Костюковка стеклозавод", "Гомельстекло", "Kasciukouka", "Гомель 1934"],
    },
    "EV-1935-01": {
        "wiki": ["Административно-территориальное деление Белорусской ССР"],
        "commons": ["Minsk 1935", "Минск 1935", "Довнар-Запольский", "Голодед Николай"],
    },
    "EV-1935-02": {
        "wiki": ["Нарочанская забастовка рыбаков"],
        "commons": ["Озеро Нарочь 1930", "Naracz 1930s", "Нарочь старое фото", "Naroch lake old"],
    },
    "EV-1935-03": {
        "wiki": ["Полоцкий округ", "Мозырский округ"],
        "commons": ["Полоцк 1930-е", "Polotsk 1930s", "Полоцк Двина старое фото", "Полоцк вокзал старое фото"],
    },
    "EV-1935-05": {
        "wiki": ["Товарищество белорусской школы"],
        "commons": ["Лида 1930-е", "Lida 1930s", "Лида старое фото", "Таварыства беларускай школы"],
    },
    "EV-1935-04": {
        "wiki": ["be:Навагрудская беларуская гімназія"],
        "commons": ["Навагрудак гімназія", "Новогрудок 1930-е", "Віленская беларуская гімназія", "Радошковичи старое фото"],
    },
    "EV-1936-01": {
        "wiki": ["Притыцкий, Сергей Осипович"],
        "commons": ["Притыцкий Сергей", "Prytycki Siarhiej", "Вильно суд 1936", "Сергей Притыцкий"],
    },
    "EV-1936-05": {
        "wiki": ["Барановичи", "Западная Белоруссия"],
        "commons": ["Baranowicze 1930s", "Барановичи 1930-е", "Baranavichy 1936", "Барановичи старое фото"],
    },
    "EV-1936-02": {
        "wiki": ["Стахановское движение", "Витебск"],
        "commons": ["Витебск 1936", "Vitebsk 1936", "Знамя индустриализации Витебск", "Обувная фабрика Витебск"],
    },
    "EV-1936-03": {
        "wiki": ["Белорусизация", "Белорусская Советская Социалистическая Республика"],
        "commons": ["Minsk 1936", "Минск 1936", "Школа БССР 1930", "Минск школа 1930"],
    },
    "EV-1936-04": {
        "wiki": ["Конституция СССР 1936 года"],
        "commons": ["Конституция СССР 1936", "1936 Soviet Constitution", "Минск 1936 демонстрация", "БССР 1936"],
    },
    "EV-1937-01": {
        "wiki": ["Конституция Белорусской ССР (1937)"],
        "commons": ["Герб БССР 1937", "Конституция БССР 1937", "Minsk 1937", "Флаг БССР 1937"],
    },
    "EV-1937-02": {
        "wiki": ["Червяков, Александр Григорьевич"],
        "commons": ["Александр Червяков", "Chervyakov Alexander", "Минск 1937"],
    },
    "EV-1937-07": {
        "wiki": ["Белорусский государственный университет"],
        "commons": ["Университетский городок БГУ Минск", "Главный корпус БГУ старое", "Запорожец архитектор Минск", "БГУ 1937"],
    },
    "EV-1937-06": {
        "wiki": ["Выборы в Верховный Совет СССР (1937)"],
        "commons": ["Выборы 1937 СССР", "Минск Дом Красной Армии", "Окружной Дом офицеров Минск", "Минск 1937"],
    },
    "EV-1938-01": {
        "wiki": ["Административно-территориальное деление Белорусской ССР"],
        "commons": ["Minsk 1938", "Минск 1938", "Полесская область Мозырь", "БССР 1938"],
    },
    "EV-1938-02": {
        "wiki": ["Верховный Совет Белорусской ССР", "Наталевич, Никифор Яковлевич"],
        "commons": ["Наталевич Никифор", "Киселёв Кузьма Венедиктович", "Дом Правительства Минск 1938", "Minsk 1938"],
    },
    "EV-1938-03": {
        "wiki": ["Коммунистическая партия Польши", "Коммунистическая партия Западной Белоруссии"],
        "commons": ["Białystok 1938", "Белосток 1930-е", "Bialystok 1930s", "Коминтерн 1938"],
    },
    "EV-1938-05": {
        "wiki": ["Большой театр Беларуси", "Лангбард, Иосиф Григорьевич"],
        "commons": ["Оперный театр Минск 1939", "Троицкая гора Минск 1930", "Театр оперы и балета Минск", "Минск 1938"],
    },
    "EV-1938-06": {
        "wiki": ["Белорусская государственная филармония"],
        "commons": ["Белорусская филармония Минск", "Шырма Рыгор", "Тикоцкий Евгений", "Филармония Минск"],
    },
    "EV-1939-01": {
        "wiki": ["Всесоюзная перепись населения 1939 года"],
        "commons": ["Minsk 1939", "Минск 1939", "Перепись 1939", "Минск улица Советская 1939"],
    },
    "EV-1939-02": {
        "wiki": ["Большой театр Беларуси", "Тикоцкий, Евгений Карлович"],
        "commons": ["Большой театр БССР", "Тикоцкий Евгений Карлович", "Опера Минск 1939", "Лангбард оперный театр"],
    },
    "EV-1939-03": {
        "wiki": ["Оборона Бреста (1939)"],
        "commons": ["Brześć 1939", "Brest Fortress 1939", "Брестская крепость 1939", "Brest September 1939"],
    },
    "EV-1939-04": {
        "wiki": ["Присоединение Западной Украины и Западной Белоруссии к СССР"],
        "commons": ["1939 Red Army Western Belarus", "Ковалёв Михаил Прокофьевич", "Освободительный поход 1939", "Негорелое 1939"],
    },
    "EV-1939-05": {
        "wiki": ["Скидельское восстание"],
        "commons": ["Skidel 1939", "Скидель старое фото", "Скідзель", "Skidel Belarus"],
    },
    "EV-1939-06": {
        "wiki": ["Оборона Гродно (1939)"],
        "commons": ["Grodno 1939", "Гродно сентябрь 1939", "Hrodna 1939", "Мост Неман Гродно 1939"],
    },
    "EV-1939-08": {
        "wiki": ["Договор о дружбе и границе между СССР и Германией"],
        "commons": ["Западный Буг Брест 1939", "Граница 1939 СССР", "Molotov 1939", "Brest 1939"],
    },
    "EV-1939-09": {
        "wiki": ["Виленский край"],
        "commons": ["Vilnius October 1939", "Вильно 1939", "Wilno 1939", "Вильнюс 1939"],
    },
    "EV-1939-10": {
        "wiki": ["be:Народны Сход Заходняй Беларусі"],
        "commons": ["Bialystok 1939", "Белосток 1939", "Народное собрание Западной Белоруссии", "Białystok 1939"],
    },
    "EV-1939-11": {
        "wiki": ["Воссоединение Западной Белоруссии с БССР"],
        "commons": ["Пономаренко Пантелеймон", "Воссоединение Западной Беларуси 1939", "Митинг Минск 1939", "Западная Белоруссия 1939"],
    },
    "EV-1939-13": {
        "wiki": ["Пинск", "Брест"],
        "commons": ["Pinsk 1939", "Пинск 1930-е", "Пинск кинотеатр старое фото", "Брест 1939"],
    },
    "EV-1939-12": {
        "wiki": ["Барановичская область", "Вилейская область", "Пинская область"],
        "commons": ["Вилейка 1939", "Vileyka old photo", "Барановичи 1939", "Вилейка старое фото"],
    },
    "EV-1939-14": {
        "wiki": ["Белорусская железная дорога", "Молодечно"],
        "commons": ["Молодечно вокзал старое фото", "Maladzyechna 1930s", "Железная дорога 1939", "Станция Барановичи старое фото"],
    },
}


def api_get_json(url: str, retries: int = 5) -> dict[str, Any]:
    delay = 1.0
    for attempt in range(retries):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 500, 502, 503, 504) and attempt < retries - 1:
                time.sleep(delay)
                delay *= 2
                continue
            raise
        except Exception:
            if attempt < retries - 1:
                time.sleep(delay)
                delay *= 2
                continue
            raise
    return {}


def download_binary(url: str, retries: int = 4) -> bytes:
    delay = 1.0
    for attempt in range(retries):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 500, 502, 503, 504) and attempt < retries - 1:
                time.sleep(delay)
                delay *= 2
                continue
            raise
        except Exception:
            if attempt < retries - 1:
                time.sleep(delay)
                delay *= 2
                continue
            raise
    return b""


def clean_html_text(val: str) -> str:
    if not val:
        return ""
    txt = re.sub(r"<[^>]+>", " ", val)
    txt = html.unescape(txt)
    return " ".join(txt.split())


def fetch_wiki_article(lang: str, title: str) -> dict[str, Any] | None:
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "titles": title,
            "prop": "extracts|info|images",
            "explaintext": "1",
            "inprop": "url",
            "imlimit": "40",
            "redirects": "1",
            "format": "json",
        }
    )
    url = f"https://{lang}.wikipedia.org/w/api.php?{params}"
    data = api_get_json(url)
    pages = data.get("query", {}).get("pages", {})
    for pid, page in pages.items():
        if str(pid) == "-1" or "missing" in page:
            return None
        extract = (page.get("extract") or "").strip()
        if len(extract) < 120:
            return None
        imgs = [im["title"] for im in page.get("images", []) if "title" in im]
        return {
            "lang": lang,
            "title": page.get("title", title),
            "url": page.get("fullurl", ""),
            "extract": extract,
            "images": imgs,
        }
    return None


def search_wiki_titles(lang: str, query: str, limit: int = 4) -> list[str]:
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "list": "search",
            "srsearch": query,
            "srlimit": str(limit),
            "format": "json",
        }
    )
    url = f"https://{lang}.wikipedia.org/w/api.php?{params}"
    data = api_get_json(url)
    return [x["title"] for x in data.get("query", {}).get("search", [])]


def curate_extract_text(raw_extract: str, max_chars: int = 16000) -> tuple[str, bool]:
    # Удаляем библиографические хвосты («Литература», «Ссылки», «Примечания»),
    # чтобы не тянуть внешние ссылки и запрещённые библиографические списки
    cleaned = TAIL_SECTIONS_RE.sub("", raw_extract).strip()
    if len(cleaned) <= max_chars:
        return cleaned, False

    # Для обзорных статей (города, страны) сохраняем вводную часть и релевантные разделы XX века / истории
    parts = re.split(r"\n(==\s*[^=]+?\s*==)\n", cleaned)
    lead = parts[0].strip()
    kept_sections = [lead]
    total_len = len(lead)

    i = 1
    while i < len(parts) - 1:
        heading = parts[i].strip()
        body = parts[i + 1].strip()
        if RELEVANT_SECTION_RE.search(heading) or RELEVANT_SECTION_RE.search(body[:300]):
            block = f"\n\n{heading}\n{body}"
            if total_len + len(block) <= max_chars:
                kept_sections.append(block)
                total_len += len(block)
        i += 2

    if len(kept_sections) == 1:
        # Если по заголовкам не нашлось, берём начало текста с аккуратным обрезом по абзацу
        truncated = cleaned[:max_chars].rsplit("\n", 1)[0].strip()
        return truncated, True

    return "\n".join(kept_sections).strip(), True


def fetch_commons_imageinfo_by_titles(titles: list[str]) -> list[dict[str, Any]]:
    if not titles:
        return []
    out: list[dict[str, Any]] = []
    # Пакеты по 15
    for start in range(0, len(titles), 15):
        batch = titles[start : start + 15]
        # Нормализуем префикс Файл:/File:
        norm = []
        for t in batch:
            name = t.split(":", 1)[1] if ":" in t else t
            norm.append("File:" + name)
        params = urllib.parse.urlencode(
            {
                "action": "query",
                "titles": "|".join(norm),
                "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": "1200",
                "format": "json",
            }
        )
        url = f"https://commons.wikimedia.org/w/api.php?{params}"
        data = api_get_json(url)
        for p in data.get("query", {}).get("pages", {}).values():
            if "imageinfo" in p:
                out.append({"title": p.get("title", ""), "ii": p["imageinfo"][0]})
        time.sleep(0.08)
    return out


def search_commons_images(query: str, limit: int = 12) -> list[dict[str, Any]]:
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "generator": "search",
            "gsrnamespace": "6",
            "gsrsearch": f"{query} filetype:bitmap",
            "gsrlimit": str(limit),
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "1200",
            "format": "json",
        }
    )
    url = f"https://commons.wikimedia.org/w/api.php?{params}"
    data = api_get_json(url)
    pages = list(data.get("query", {}).get("pages", {}).values())
    # Сортируем по индексу поиска, если есть
    pages.sort(key=lambda p: p.get("index", 999))
    return [{"title": p.get("title", ""), "ii": p["imageinfo"][0]} for p in pages if "imageinfo" in p]


def is_safe_and_valid_candidate(cand: dict[str, Any]) -> tuple[bool, dict[str, str]]:
    title = cand.get("title", "")
    ii = cand.get("ii", {})
    mime = ii.get("mime", "")
    width = ii.get("width", 0) or 0
    height = ii.get("height", 0) or 0

    if mime not in ("image/jpeg", "image/png", "image/webp"):
        return False, {}
    if width < 320 or height < 200:
        return False, {}
    if SKIP_FILENAME_PATTERNS.search(title):
        return False, {}

    meta = ii.get("extmetadata", {}) or {}
    desc = clean_html_text(meta.get("ImageDescription", {}).get("value", ""))
    obj_name = clean_html_text(meta.get("ObjectName", {}).get("value", ""))
    cats = clean_html_text(meta.get("Categories", {}).get("value", ""))
    artist = clean_html_text(meta.get("Artist", {}).get("value", ""))
    credit = clean_html_text(meta.get("Credit", {}).get("value", ""))
    lic = clean_html_text(meta.get("LicenseShortName", {}).get("value", "")) or "Wikimedia Commons"

    combined = " ".join([title, desc, obj_name, cats, artist, credit])
    if BANNED_MEDIA_PATTERNS.search(combined):
        return False, {}

    # Отсеиваем современные туристические/случайные фото XXI века, если нет привязки к историческому объекту,
    # только слегка отдавая приоритет историческим (сортировка делается выше, а тут отсеиваем очевидный мусор)
    return True, {
        "commons_title": title,
        "download_url": ii.get("thumburl") or ii.get("url", ""),
        "source_url": ii.get("descriptionurl") or ii.get("url", ""),
        "mime": mime,
        "width": ii.get("thumbwidth") or width,
        "height": ii.get("thumbheight") or height,
        "description": desc[:400] if desc else obj_name[:400],
        "artist": artist[:200],
        "license": lic[:120],
        "categories": cats[:300],
    }


def image_ext_from_bytes(data: bytes, mime: str) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if data.startswith(b"RIFF") and b"WEBP" in data[:16]:
        return ".webp"
    if mime == "image/jpeg":
        return ".jpg"
    if mime == "image/png":
        return ".png"
    return None


def build_fallback_queries(ev: dict[str, Any]) -> list[str]:
    loc = ev["location_name"].split("(")[0].strip()
    year = ev["year"]
    return [
        f"{loc} {year}",
        f"{loc} 1920s",
        f"{loc} 1930s",
        f"{loc} old photo",
        f"{loc} Belarus history",
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="Выкачка текстов и архивных фото для всех 127 событий")
    parser.add_argument("--limit", type=int, default=0, help="Ограничить количество событий (для теста)")
    parser.add_argument("--max-images", type=int, default=3, help="Максимум фото на событие")
    args = parser.parse_args()

    with open(EVENTS_JSON_PATH, "r", encoding="utf-8") as f:
        root_data = json.load(f)
    events: list[dict[str, Any]] = root_data["events"]
    if args.limit > 0:
        events = events[: args.limit]

    os.makedirs(EVENTS_DIR, exist_ok=True)

    # Кэш уже скачанных Вики-статей, чтобы не дёргать одну статью дважды
    wiki_cache: dict[str, dict[str, Any] | None] = {}
    commons_search_cache: dict[str, list[dict[str, Any]]] = {}

    used_commons_titles: set[str] = set()
    used_sha256: set[str] = set()

    total_images = 0
    missing_photos: list[str] = []
    missing_texts: list[str] = []

    for idx, ev in enumerate(events, 1):
        eid = ev["id"]
        spec = EVENT_SOURCES.get(eid, {})
        wiki_candidates = list(spec.get("wiki", []))
        commons_queries = list(spec.get("commons", []))

        # 1. Получаем историческую сводку (текст)
        article = None
        for wt in wiki_candidates:
            if wt.startswith(("be:", "ru:")):
                wlang, wtitle = wt.split(":", 1)
            else:
                wlang, wtitle = "ru", wt
            key = f"{wlang}:{wtitle}"
            if key not in wiki_cache:
                wiki_cache[key] = fetch_wiki_article(wlang, wtitle)
                time.sleep(0.08)
            if wiki_cache[key] is not None:
                article = wiki_cache[key]
                break

        if article is None:
            # Фоллбэк: поиск по русскоязычной Википедии
            found_titles = search_wiki_titles("ru", f"{ev['title']} {ev['year']}")
            for ft in found_titles:
                key = f"ru:{ft}"
                if key not in wiki_cache:
                    wiki_cache[key] = fetch_wiki_article("ru", ft)
                    time.sleep(0.08)
                if wiki_cache[key] is not None:
                    article = wiki_cache[key]
                    break

        if article is None:
            missing_texts.append(eid)
            full_text = ev["description"]
            is_excerpt = False
            source_title = ev["title"]
            source_url = ""
            article_imgs: list[str] = []
        else:
            full_text, is_excerpt = curate_extract_text(article["extract"])
            source_title = article["title"]
            source_url = article["url"]
            article_imgs = article.get("images", [])

        # 2. Собираем кандидатов фотографий:
        #    (a) сначала фото со страницы статьи, (b) целевые поисковые запросы на Wikimedia Commons,
        #    (c) географические запасные запросы по городу/году
        raw_candidates: list[tuple[str, dict[str, Any]]] = []

        if article_imgs:
            art_filtered = [t for t in article_imgs if not SKIP_FILENAME_PATTERNS.search(t)]
            for c in fetch_commons_imageinfo_by_titles(art_filtered[:15]):
                raw_candidates.append(("article_image", c))

        for q in commons_queries + build_fallback_queries(ev):
            if q not in commons_search_cache:
                commons_search_cache[q] = search_commons_images(q, limit=12)
                time.sleep(0.08)
            for c in commons_search_cache[q]:
                raw_candidates.append(("commons_search", c))

        # Дополнительно, если вдруг всё пусто, ищем просто по городу на русском
        if not raw_candidates:
            loc_ru = ev["location_name"].split("(")[0].strip()
            for q in [f"{loc_ru} Беларусь", f"{loc_ru} 1930", f"{loc_ru}"]:
                if q not in commons_search_cache:
                    commons_search_cache[q] = search_commons_images(q, limit=12)
                    time.sleep(0.08)
                for c in commons_search_cache[q]:
                    raw_candidates.append(("commons_fallback", c))

        ev_dir = os.path.join(EVENTS_DIR, eid)
        img_dir = os.path.join(ev_dir, "images")
        os.makedirs(img_dir, exist_ok=True)
        # Очистим старые файлы картинок в папке события перед записью
        for old_fn in os.listdir(img_dir):
            os.remove(os.path.join(img_dir, old_fn))

        saved_images: list[dict[str, Any]] = []
        seen_local_titles: set[str] = set()

        # Отсортируем кандидатов так, чтобы исторические фото с годом/архивом шли впереди современных,
        # но при сохранении приоритета article_image и прямых запросов
        def score_cand(item: tuple[str, dict[str, Any]]) -> tuple[int, int]:
            mtype, c = item
            title_l = c.get("title", "").lower()
            has_year = 1 if re.search(r"19[123]\d", title_l) else 0
            src_prio = 2 if mtype == "article_image" else (1 if mtype == "commons_search" else 0)
            return (-has_year, -src_prio)

        raw_candidates.sort(key=score_cand)

        for match_type, cand in raw_candidates:
            if len(saved_images) >= args.max_images:
                break
            ctitle = cand.get("title", "")
            if not ctitle or ctitle in seen_local_titles or ctitle in used_commons_titles:
                continue
            seen_local_titles.add(ctitle)

            ok, info = is_safe_and_valid_candidate(cand)
            if not ok or not info.get("download_url"):
                continue

            try:
                raw_bytes = download_binary(info["download_url"])
            except Exception:
                continue

            if len(raw_bytes) < 8192:
                continue
            ext = image_ext_from_bytes(raw_bytes, info["mime"])
            if not ext:
                continue

            digest = hashlib.sha256(raw_bytes).hexdigest()
            if digest in used_sha256:
                continue

            img_num = len(saved_images) + 1
            rel_img_path = f"images/{img_num:02d}{ext}"
            abs_img_path = os.path.join(ev_dir, rel_img_path)
            with open(abs_img_path, "wb") as f:
                f.write(raw_bytes)

            used_commons_titles.add(ctitle)
            used_sha256.add(digest)

            caption = info["description"] or ctitle.replace("File:", "").rsplit(".", 1)[0].replace("_", " ")
            saved_images.append(
                {
                    "file": rel_img_path,
                    "repo_path": f"events/{eid}/{rel_img_path}",
                    "caption": caption,
                    "commons_title": ctitle,
                    "source_url": info["source_url"],
                    "license": info["license"],
                    "artist": info["artist"],
                    "width": info["width"],
                    "height": info["height"],
                    "bytes": len(raw_bytes),
                    "sha256": digest,
                    "match_type": match_type,
                }
            )
            total_images += 1
            time.sleep(0.05)

        if not saved_images:
            missing_photos.append(eid)

        # 3. Сохраняем events/<EV-ID>/summary.json
        ev_summary = {
            **ev,
            "source_article_title": source_title,
            "source_article_url": source_url,
            "is_excerpt": is_excerpt,
            "full_text": full_text,
            "full_text_chars": len(full_text),
            "images_count": len(saved_images),
            "primary_image": saved_images[0]["repo_path"] if saved_images else None,
            "images": saved_images,
        }
        with open(os.path.join(ev_dir, "summary.json"), "w", encoding="utf-8") as f:
            json.dump(ev_summary, f, ensure_ascii=False, indent=2)

        # 4. Сохраняем events/<EV-ID>/article.md
        md_lines = [
            f"# {ev['title']}",
            "",
            f"- **ID события:** `{eid}`",
            f"- **Дата:** `{ev['date']}` ({ev['year']} г.)",
            f"- **Место:** {ev['location_name']} *(истор. регион: {ev['region_historical']})*",
            f"- **Координаты (WGS84):** `{ev['lat']:.5f}, {ev['lon']:.5f}` *(точность: `{ev['coord_precision']}`)*",
            f"- **Категория:** {ev['category']}",
            f"- **На территории современной РБ:** {'да' if ev['on_modern_belarus_territory'] else 'нет (исторический центр эпохи)'}",
        ]
        if source_url:
            md_lines.append(f"- **Источник энциклопедической сводки:** [{source_title}]({source_url})" + (" *(сокращённая выборка релевантных разделов)*" if is_excerpt else " *(полный нарративный текст)*"))
        md_lines.extend([
            "",
            "## Краткая карточка события",
            "",
            ev["description"],
            "",
            "## Фотоматериалы",
            "",
        ])
        if saved_images:
            for im in saved_images:
                md_lines.append(f"![{im['caption']}]({im['file']})")
                md_lines.append("")
                meta_bits = [f"Файл: `{im['commons_title']}`", f"Лицензия: `{im['license']}`"]
                if im["artist"]:
                    meta_bits.append(f"Автор/источник: {im['artist']}")
                if im["source_url"]:
                    meta_bits.append(f"[страница на Wikimedia Commons]({im['source_url']})")
                md_lines.append(f"*{im['caption']}* — " + " | ".join(meta_bits))
                md_lines.append("")
        else:
            md_lines.append("*Подходящие проверенные фотоматериалы не найдены.*")
            md_lines.append("")

        md_lines.extend([
            "## Историческая сводка",
            "",
            full_text,
            "",
        ])
        with open(os.path.join(ev_dir, "article.md"), "w", encoding="utf-8") as f:
            f.write("\n".join(md_lines))

        # Обогащаем объект в общем списке
        ev["article_md_path"] = f"events/{eid}/article.md"
        ev["summary_json_path"] = f"events/{eid}/summary.json"
        ev["source_article_title"] = source_title
        ev["source_article_url"] = source_url
        ev["full_text_chars"] = len(full_text)
        ev["images_count"] = len(saved_images)
        ev["primary_image"] = saved_images[0]["repo_path"] if saved_images else None
        ev["images"] = [
            {
                "repo_path": im["repo_path"],
                "caption": im["caption"],
                "commons_title": im["commons_title"],
                "source_url": im["source_url"],
                "license": im["license"],
                "sha256": im["sha256"],
            }
            for im in saved_images
        ]

        if idx % 15 == 0 or idx == len(events):
            print(
                f"[{idx}/{len(events)}] processed; total_images={total_images}, missing_photos={len(missing_photos)}, missing_texts={len(missing_texts)}",
                flush=True,
            )

    if args.limit == 0:
        write_enriched_aggregates(root_data, events)

    print("DONE!")
    print(f"Events processed: {len(events)}")
    print(f"Total unique images downloaded: {total_images}")
    print(f"Missing photos ({len(missing_photos)}): {missing_photos}")
    print(f"Missing wiki texts ({len(missing_texts)}): {missing_texts}")


def write_enriched_aggregates(root_data: dict[str, Any], events: list[dict[str, Any]]) -> None:
    root_data["metadata"]["total_events"] = len(events)
    root_data["metadata"]["total_images"] = sum(e.get("images_count", 0) for e in events)
    root_data["metadata"]["events_with_images"] = sum(1 for e in events if e.get("images_count", 0) > 0)
    root_data["metadata"]["media_updated_at"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    root_data["events"] = events

    with open(EVENTS_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(root_data, f, ensure_ascii=False, indent=2)

    geojson_payload = {
        "type": "FeatureCollection",
        "name": "belarus_historical_events_1919_1939",
        "features": [
            {
                "type": "Feature",
                "id": e["id"],
                "geometry": {"type": "Point", "coordinates": [e["lon"], e["lat"]]},
                "properties": {
                    "id": e["id"],
                    "date": e["date"],
                    "year": e["year"],
                    "title": e["title"],
                    "category": e["category"],
                    "location_name": e["location_name"],
                    "region_historical": e["region_historical"],
                    "on_modern_belarus_territory": e["on_modern_belarus_territory"],
                    "event_scope": e["event_scope"],
                    "coord_precision": e["coord_precision"],
                    "description": e["description"],
                    "primary_image": e.get("primary_image"),
                    "images_count": e.get("images_count", 0),
                    "article_md_path": e.get("article_md_path"),
                    "source_article_url": e.get("source_article_url"),
                    "full_text_chars": e.get("full_text_chars", 0),
                },
            }
            for e in events
        ],
    }
    with open(EVENTS_GEOJSON_PATH, "w", encoding="utf-8") as f:
        json.dump(geojson_payload, f, ensure_ascii=False, indent=2)

    csv_fields = [
        "id", "date", "year", "title", "category", "location_name",
        "region_historical", "on_modern_belarus_territory", "event_scope",
        "lat", "lon", "coord_precision", "description",
        "primary_image", "images_count", "article_md_path", "source_article_url", "full_text_chars",
    ]
    with open(EVENTS_CSV_PATH, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=csv_fields)
        writer.writeheader()
        for e in events:
            writer.writerow({k: e.get(k, "") for k in csv_fields})

    lines_ev = [
        "# Исторические события Беларуси (1919–1939)",
        "",
        f"> Проверенный и геокодированный каталог: **{len(events)} событий** за 1919–1939 годы (охвачены все 21 год).",
        f"> К каждому событию прикреплены историческая сводка (`article.md`) и проверенные архивные фото (`events/<ID>/images/`).",
        "",
        "## Сводка по годам",
        "",
    ]
    for y in sorted({e["year"] for e in events}):
        y_events = [e for e in events if e["year"] == y]
        lines_ev.append(f"### {y} год ({len(y_events)} событий)")
        lines_ev.append("")
        lines_ev.append("| Дата | Событие | Место | Координаты | Фото и сводка |")
        lines_ev.append("| :--- | :--- | :--- | :--- | :--- |")
        for e in y_events:
            mod_note = "" if e["on_modern_belarus_territory"] else " *(истор. центр)*"
            art_link = f"[сводка](file:///c:/Users/negui/mapproj/{e['article_md_path']})"
            img_link = (
                f"[фото ({e.get('images_count', 0)})](file:///c:/Users/negui/mapproj/{e['primary_image']})"
                if e.get("primary_image")
                else "нет"
            )
            lines_ev.append(
                f"| `{e['date']}` | **{e['title']}** — {e['description']} | {e['location_name']}{mod_note} | `{e['lat']:.4f}, {e['lon']:.4f}` | {art_link} / {img_link} |"
            )
        lines_ev.append("")

    with open(EVENTS_MD_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines_ev))


if __name__ == "__main__":
    main()

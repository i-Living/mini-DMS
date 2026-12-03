# Протокол приёмочных испытаний

Дата прогона: 2026-12-03T14:38:45.686Z
Среда: http://localhost:3100

| № | Сценарий | Шаги | Ожидание | Результат |
|---|---|---|---|---|
| 1 | Создание документа | POST /api/documents (ожидали: 201, статус draft, номер СЭД-ГГГГ-NNNNNN; получили: 201 СЭД-2026-000042 draft) | 201, статус draft, номер СЭД-ГГГГ-NNNNNN | пройдено |
| 2 | Новая версия | POST /api/documents/:id/versions (ожидали: version = 2, currentVersion = 2, в ленте version.added; получили: version=2, currentVersion=2) | version = 2, currentVersion = 2, в ленте version.added | пройдено |
| 3 | Отправка на согласование | POST /api/documents/:id/submit (ожидали: on_approval, два согласования pending; получили: on_approval, согласований: 2, pending: 2) | on_approval, два согласования pending | пройдено |
| 4 | Одна согласование из двух | POST .../approvals/lawyer/decision approved (ожидали: статус on_approval, ждёт экономиста; получили: on_approval, waitingFor=economist) | статус on_approval, ждёт экономиста | пройдено |
| 5 | Оба согласования | POST .../approvals/economist/decision approved (ожидали: статус approved; получили: approved) | статус approved | пройдено |
| 6 | Подпись и запрет изменений | POST /sign дважды и POST /versions (ожидали: signed, затем 409 с {code, message}; получили: signed, 409 INVALID_TRANSITION, 409 INVALID_TRANSITION) | signed, затем 409 с {code, message} | пройдено |
| 7 | Отклонение и повторная отправка | reject с комментарием → submit (ожидали: rejected, затем on_approval с чистыми согласованиями; получили: rejected → on_approval, pending=2) | rejected, затем on_approval с чистыми согласованиями | пройдено |

Итог: 7 из 7 сценариев пройдено.
